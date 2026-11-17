-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0020 - AREA PILOTI
-- * Nuovo ruolo "driver" (pilota), separato dallo staff: ogni pilota è
--   collegato alla propria scheda e vede SOLO la propria area.
-- * Il pilota si registra (email + password + nickname); entra solo dopo
--   l'approvazione dello staff, che abbina l'account alla scheda giusta.
-- * Il pilota può: consultare calendario, risultati UFFICIALI, classifiche,
--   Hall of Fame, le proprie statistiche, patente e decisioni (con motivazione,
--   solo le sue); segnalare l'indisponibilità; segnare le presenze LMU;
--   inviare segnalazioni e difese.
-- * Le pagine dello staff non cambiano: il pilota legge i dati attraverso
--   funzioni dedicate che restituiscono solo quello che può vedere.
-- Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------- ruolo e collegamento
alter table dsp.profiles drop constraint if exists profiles_role_check;
alter table dsp.profiles add constraint profiles_role_check check (role in ('admin', 'guest', 'driver'));
alter table dsp.profiles add column if not exists driver_id uuid references dsp.drivers(id) on delete set null;
create unique index if not exists profiles_driver_uq on dsp.profiles (driver_id) where driver_id is not null;

alter table dsp.incident_reports drop constraint if exists incident_reports_source_check;
alter table dsp.incident_reports add constraint incident_reports_source_check check (source in ('manual', 'import', 'driver'));
alter table dsp.report_defenses drop constraint if exists report_defenses_source_check;
alter table dsp.report_defenses add constraint report_defenses_source_check check (source in ('manual', 'import', 'driver'));

-- Pilota approvato e attivo: la sua scheda
create or replace function dsp.my_driver_id() returns uuid
language sql stable security definer set search_path = dsp, public as $$
  select p.driver_id from dsp.profiles p
  where p.id = auth.uid() and p.active and p.role = 'driver' and p.driver_id is not null
$$;
create or replace function dsp.is_driver() returns boolean
language sql stable security definer set search_path = dsp, public as $$ select dsp.my_driver_id() is not null $$;
grant execute on function dsp.my_driver_id(), dsp.is_driver() to authenticated;

-- Permessi: i piloti NON hanno permessi di gestione. Possono solo "vedere"
-- classifiche e calendario; il resto lo leggono dalle funzioni pilota_* qui sotto
-- (che per il tempo della chiamata aprono solo il modulo che serve, "dsp.driver_scope").
create or replace function dsp.has_permission(p_module text, p_action text) returns boolean
language sql stable security definer set search_path = dsp, public as $$
  select exists (
    select 1 from dsp.profiles p
    where p.id = auth.uid() and p.active
      and (p.role = 'admin'
           or (p.role = 'guest' and exists (select 1 from dsp.permissions x
                                            where x.user_id = p.id and x.module = p_module and x.action = p_action))
           or (p.role = 'driver' and p.driver_id is not null and p_action = 'view'
               and (p_module in ('standings', 'calendar')
                    or p_module = any (string_to_array(coalesce(current_setting('dsp.driver_scope', true), ''), ','))))));
$$;

-- ---------------------------------------------------------------- richieste di registrazione
create table if not exists dsp.driver_requests (
  id                  uuid primary key default gen_random_uuid(),
  profile_id          uuid not null references dsp.profiles(id) on delete cascade,
  requested_nickname  text not null,
  platform            text,
  message             text,
  status              text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  driver_id           uuid references dsp.drivers(id) on delete set null,
  decided_by          uuid,
  decided_at          timestamptz,
  decision_note       text,
  created_at          timestamptz not null default now()
);
create unique index if not exists driver_requests_pending_uq on dsp.driver_requests (profile_id) where status = 'pending';
alter table dsp.driver_requests enable row level security;
drop policy if exists driver_requests_select on dsp.driver_requests;
create policy driver_requests_select on dsp.driver_requests for select to authenticated
  using (profile_id = auth.uid() or dsp.has_permission('drivers', 'update'));
revoke all on dsp.driver_requests from public, anon, authenticated;
grant select on dsp.driver_requests to authenticated;
grant all on dsp.driver_requests to service_role;
drop trigger if exists driver_requests_audit on dsp.driver_requests;
create trigger driver_requests_audit after insert or update or delete on dsp.driver_requests for each row execute function dsp.audit_row('drivers');

-- Elenco richieste per lo staff (con email dell'account)
create or replace function dsp.driver_request_list()
returns table (id uuid, profile_id uuid, email text, display_name text, requested_nickname text, platform text,
               message text, status text, driver_id uuid, created_at timestamptz, decided_at timestamptz, decision_note text)
language sql stable security definer set search_path = dsp, public as $$
  select r.id, r.profile_id, p.email, p.display_name, r.requested_nickname, r.platform, r.message, r.status, r.driver_id,
         r.created_at, r.decided_at, r.decision_note
  from dsp.driver_requests r join dsp.profiles p on p.id = r.profile_id
  where dsp.has_permission('drivers', 'update')
  order by (r.status = 'pending') desc, r.created_at desc
$$;
grant execute on function dsp.driver_request_list() to authenticated;

-- Approvazione: abbina l'account a una scheda esistente (p_driver) oppure ne crea una nuova (p_new_nickname)
create or replace function dsp.driver_request_decide(p_request uuid, p_approve boolean, p_driver uuid default null,
                                                     p_new_nickname text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = dsp, public as $$
declare r dsp.driver_requests; d uuid;
begin
  if not dsp.has_permission('drivers', 'update') then raise exception 'Serve il permesso Piloti → Modifica'; end if;
  select * into r from dsp.driver_requests where id = p_request for update;
  if r.id is null then raise exception 'Richiesta non trovata'; end if;
  if r.status <> 'pending' then raise exception 'Richiesta già decisa'; end if;
  if not p_approve then
    update dsp.driver_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = r.id;
    return null;
  end if;
  d := p_driver;
  if d is null then
    if coalesce(trim(p_new_nickname), '') = '' then raise exception 'Scegli la scheda del pilota oppure scrivi il nickname per crearla'; end if;
    insert into dsp.drivers (nickname, platform, notes)
    values (trim(p_new_nickname), case when r.platform in ('PC', 'PlayStation', 'Xbox') then r.platform end, 'Creato dalla registrazione nell''app')
    returning id into d;
  end if;
  if exists (select 1 from dsp.profiles where driver_id = d and id <> r.profile_id) then
    raise exception 'Questa scheda è già collegata a un altro account';
  end if;
  update dsp.profiles set role = 'driver', active = true, driver_id = d where id = r.profile_id and role <> 'admin';
  if not found then raise exception 'Account non valido per un pilota'; end if;
  update dsp.driver_requests set status = 'approved', driver_id = d, decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = r.id;
  return d;
end $$;
grant execute on function dsp.driver_request_decide(uuid, boolean, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- funzioni dell'area pilota
-- Ogni funzione controlla che chi chiama sia un pilota approvato e restituisce solo i suoi dati
-- (o dati già pubblici: calendario, classifiche, risultati ufficiali).
create or replace function dsp.pilota_require() returns uuid
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.my_driver_id();
begin
  if d is null then raise exception 'Area riservata ai piloti approvati'; end if;
  return d;
end $$;

-- Io: scheda, iscrizioni, patente
create or replace function dsp.pilota_me() returns jsonb
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); v_out jsonb; lic jsonb := '[]'::jsonb; s record;
begin
  perform set_config('dsp.driver_scope', 'licenses', true);
  for s in select distinct e.season_id, se.name from dsp.entries e join dsp.seasons se on se.id = e.season_id
           where e.driver_id = d and se.status = 'active' loop
    lic := lic || coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object('season_id', s.season_id, 'season', s.name))
                            from dsp.licence_overview(s.season_id) l where l.driver_id = d), '[]'::jsonb);
  end loop;
  perform set_config('dsp.driver_scope', '', true);
  select jsonb_build_object(
    'driver', (select jsonb_build_object('id', x.id, 'nickname', x.nickname, 'platform', x.platform, 'games', x.games) from dsp.drivers x where x.id = d),
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
        'season_id', e.season_id, 'season', se.name, 'season_status', se.status, 'championship', ch.name, 'game', g.code,
        'category_id', e.category_id, 'category_code', ca.code, 'category_name', ca.name, 'logo_key', ca.logo_key,
        'team', t.name, 'team_color', t.color, 'race_number', e.race_number, 'role', e.role, 'status', e.status)
        order by se.status, ca.sort_order)
      from dsp.entries e join dsp.seasons se on se.id = e.season_id join dsp.championships ch on ch.id = se.championship_id
      join dsp.games g on g.id = ch.game_id join dsp.categories ca on ca.id = e.category_id left join dsp.teams t on t.id = e.team_id
      where e.driver_id = d), '[]'::jsonb),
    'licence', lic) into v_out;
  return v_out;
end $$;

-- Nomi utili per classifiche e risultati (categorie e team della stagione, solo dati pubblici)
create or replace function dsp.pilota_lookup(p_season uuid) returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select case when dsp.my_driver_id() is null then null else jsonb_build_object(
    'season', (select jsonb_build_object('id', se.id, 'name', se.name, 'championship', ch.name) from dsp.seasons se join dsp.championships ch on ch.id = se.championship_id where se.id = p_season),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', ca.id, 'code', ca.code, 'name', ca.name, 'logo_key', ca.logo_key) order by ca.sort_order)
                            from dsp.categories ca join dsp.seasons se on se.championship_id = ca.championship_id where se.id = p_season and ca.active), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name, 'color', t.color))
                       from dsp.teams t join dsp.championships ch on ch.game_id = t.game_id join dsp.seasons se on se.championship_id = ch.id where se.id = p_season), '[]'::jsonb),
    'drivers', coalesce((select jsonb_agg(distinct jsonb_build_object('id', x.id, 'nickname', x.nickname))
                         from dsp.entries e join dsp.drivers x on x.id = e.driver_id where e.season_id = p_season), '[]'::jsonb)
  ) end
$$;

-- Stagioni attive (dei giochi del pilota)
create or replace function dsp.pilota_seasons() returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select case when dsp.my_driver_id() is null then null else coalesce(jsonb_agg(jsonb_build_object(
      'id', se.id, 'name', se.name, 'championship', ch.name, 'game', g.code, 'status', se.status) order by se.status, se.starts_on desc nulls last), '[]'::jsonb) end
  from dsp.seasons se join dsp.championships ch on ch.id = se.championship_id join dsp.games g on g.id = ch.game_id
  where se.status in ('active', 'archived')
$$;

-- Calendario della stagione
create or replace function dsp.pilota_calendar(p_season uuid) returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select case when dsp.my_driver_id() is null then null else coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'kind', e.kind, 'round', e.round_number, 'title', e.title, 'has_sprint', e.has_sprint,
      'starts_on', e.starts_on, 'ends_on', e.ends_on, 'start_time', e.start_time, 'status', e.status,
      'category_id', e.category_id, 'category_code', ca.code, 'circuit', ci.name, 'vod_url', e.vod_url, 'stream_url', e.stream_url)
      order by e.starts_on, e.start_time, ca.sort_order), '[]'::jsonb) end
  from dsp.events e left join dsp.categories ca on ca.id = e.category_id left join dsp.circuits ci on ci.id = e.circuit_id
  where e.season_id = p_season
$$;

-- Gare con risultato UFFICIALE
create or replace function dsp.pilota_sessions(p_season uuid, p_category uuid) returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select case when dsp.my_driver_id() is null then null else coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'kind', s.kind, 'round', e.round_number, 'title', e.title, 'starts_on', e.starts_on,
      'winner_time', s.winner_time, 'pole', dp.nickname, 'pole_time', s.pole_time, 'fastest_lap', df.nickname,
      'fastest_lap_time', s.fastest_lap_time, 'driver_of_the_race', dd.nickname)
      order by e.starts_on desc, s.kind desc), '[]'::jsonb) end
  from dsp.sessions s join dsp.events e on e.id = s.event_id
  left join dsp.drivers dp on dp.id = s.pole_driver_id left join dsp.drivers df on df.id = s.fastest_lap_driver_id
  left join dsp.drivers dd on dd.id = s.driver_of_the_race_id
  where s.status = 'official' and e.season_id = p_season and e.category_id = p_category
$$;

-- Classifica di una gara ufficiale
create or replace function dsp.pilota_classification(p_session uuid) returns jsonb
language plpgsql security definer set search_path = dsp, public as $$
declare v_out jsonb;
begin
  perform dsp.pilota_require();
  if not exists (select 1 from dsp.sessions where id = p_session and status = 'official') then
    raise exception 'Risultato non ancora ufficiale';
  end if;
  perform set_config('dsp.driver_scope', 'results', true);
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('nickname', x.nickname, 'team', t.name, 'team_color', t.color,
                                                              'grid', r.grid, 'pits', r.pits, 'gap_text', r.gap_text)
                            order by c.final_position nulls last, c.finish_order), '[]'::jsonb) into v_out
  from dsp.session_classification(p_session) c
  join dsp.drivers x on x.id = c.driver_id left join dsp.teams t on t.id = c.team_id left join dsp.results r on r.id = c.result_id;
  perform set_config('dsp.driver_scope', '', true);
  return v_out;
end $$;

-- Patente: movimenti e decisioni che riguardano il pilota (con motivazione)
create or replace function dsp.pilota_licence() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return jsonb_build_object(
    'movements', coalesce((select jsonb_agg(jsonb_build_object('created_at', m.created_at, 'delta', m.delta, 'kind', m.kind, 'reason', m.reason, 'season', se.name)
                                            order by m.created_at desc)
                           from dsp.licence_movements m left join dsp.seasons se on se.id = m.season_id where m.driver_id = d), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'decided_at', x.decided_at, 'outcome', x.outcome, 'time_penalty_seconds', x.time_penalty_seconds,
          'position_penalty', x.position_penalty, 'disqualified', x.disqualified, 'licence_points', x.licence_points,
          'warning', x.warning, 'reprimand', x.reprimand, 'back_of_grid_next', x.back_of_grid_next,
          'standings_points', x.standings_points, 'reason', x.reason, 'round', e.round_number, 'event', e.title,
          'category_code', ca.code, 'report_code', ir.code)
          order by x.decided_at desc)
        from dsp.decisions x left join dsp.events e on e.id = x.event_id left join dsp.categories ca on ca.id = x.category_id
        left join dsp.incident_reports ir on ir.id = x.report_id
        where x.driver_id = d and x.status = 'active'), '[]'::jsonb));
end $$;

-- Le mie statistiche della stagione
create or replace function dsp.pilota_stats(p_season uuid, p_category uuid) returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select to_jsonb(s) from dsp.driver_season_stats(p_season, p_category) s where s.driver_id = dsp.my_driver_id()
$$;

-- Indisponibilità: gare in programma delle mie categorie e quelle già segnalate
create or replace function dsp.pilota_availability() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); today date := (now() at time zone 'Europe/Rome')::date;
begin
  return jsonb_build_object(
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'round', e.round_number, 'title', e.title, 'starts_on', e.starts_on,
                                          'start_time', e.start_time, 'category_code', ca.code,
                                          'deadline', ((e.starts_on + time '20:00') at time zone 'Europe/Rome'))
                                        order by e.starts_on)
       from dsp.events e join dsp.categories ca on ca.id = e.category_id
       where e.kind = 'race' and e.status = 'scheduled' and e.starts_on >= today and e.starts_on <= today + 90
         and exists (select 1 from dsp.entries en where en.driver_id = d and en.season_id = e.season_id and en.category_id = e.category_id and en.status = 'active')), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'event_id', a.event_id, 'round', e.round_number, 'title', e.title,
                                        'starts_on', e.starts_on, 'category_code', ca.code, 'declared_at', a.declared_at, 'status', a.status, 'notes', a.notes,
                                        'in_time', a.declared_at <= ((e.starts_on + time '20:00') at time zone 'Europe/Rome'),
                                        'can_cancel', now() < ((e.starts_on + time '20:00') at time zone 'Europe/Rome'))
                                      order by e.starts_on desc)
       from dsp.availability a join dsp.events e on e.id = a.event_id left join dsp.categories ca on ca.id = e.category_id
       where a.driver_id = d), '[]'::jsonb));
end $$;

create or replace function dsp.pilota_set_availability(p_event uuid, p_notes text default null) returns uuid
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); e dsp.events; v_id uuid;
begin
  select * into e from dsp.events where events.id = p_event;
  if e.id is null or e.kind <> 'race' then raise exception 'Gara non trovata'; end if;
  if e.starts_on < (now() at time zone 'Europe/Rome')::date then raise exception 'La gara è già passata'; end if;
  if not exists (select 1 from dsp.entries en where en.driver_id = d and en.season_id = e.season_id and en.category_id = e.category_id) then
    raise exception 'Non sei iscritto a questa categoria';
  end if;
  insert into dsp.availability (driver_id, event_id, notes) values (d, p_event, nullif(trim(coalesce(p_notes, '')), ''))
  on conflict (driver_id, event_id) do nothing returning availability.id into v_id;
  if v_id is null then raise exception 'Indisponibilità già segnalata per questa gara'; end if;
  return v_id;
end $$;

-- Annullare la propria indisponibilità: solo prima delle 20:00 del giorno di gara
create or replace function dsp.pilota_cancel_availability(p_id uuid) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  delete from dsp.availability a using dsp.events e
   where a.id = p_id and a.driver_id = d and e.id = a.event_id and now() < ((e.starts_on + time '20:00') at time zone 'Europe/Rome');
  if not found then raise exception 'Non si può più annullare: dopo le 20:00 del giorno di gara decide lo staff'; end if;
end $$;

-- Le Mans Ultimate: eventi, la mia presenza, i miei equipaggi
create or replace function dsp.pilota_lmu() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', l.id, 'name', l.name, 'track', l.track, 'duration_hours', l.duration_hours, 'week_start', l.week_start, 'race_day', l.race_day,
      'classes', l.classes, 'slots', l.slots, 'official_url', l.official_url, 'status', l.status, 'notes', l.notes,
      'mine', (select jsonb_build_object('status', a.status, 'class', a.class, 'slots', a.slots, 'notes', a.notes) from dsp.lmu_attendance a where a.event_id = l.id and a.driver_id = d),
      'counts', (select jsonb_build_object('yes', count(*) filter (where a.status = 'yes'), 'maybe', count(*) filter (where a.status = 'maybe')) from dsp.lmu_attendance a where a.event_id = l.id),
      'crews', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'class', c.class, 'car_number', c.car_number, 'car_model', c.car_model, 'slot', c.slot,
                                 'members', (select jsonb_agg(x.nickname order by m.sort_order) from dsp.lmu_crew_members m join dsp.drivers x on x.id = m.driver_id where m.crew_id = c.id),
                                 'is_mine', exists (select 1 from dsp.lmu_crew_members m where m.crew_id = c.id and m.driver_id = d)))
                         from dsp.lmu_crews c where c.event_id = l.id), '[]'::jsonb))
      order by l.week_start)
    from dsp.lmu_events l
    where l.status <> 'cancelled' and coalesce(l.race_day, l.week_start + 6) >= (now() at time zone 'Europe/Rome')::date - 14), '[]'::jsonb);
end $$;

create or replace function dsp.pilota_set_lmu(p_event uuid, p_status text, p_class text default null, p_slots text[] default '{}', p_notes text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); l dsp.lmu_events;
begin
  if p_status not in ('yes', 'maybe', 'no') then raise exception 'Presenza non valida'; end if;
  select * into l from dsp.lmu_events where id = p_event;
  if l.id is null or l.status <> 'scheduled' then raise exception 'Evento non disponibile'; end if;
  if p_class is not null and not (p_class = any (l.classes)) then raise exception 'Classe non prevista per questo evento'; end if;
  insert into dsp.lmu_attendance (event_id, driver_id, status, class, slots, notes)
  values (p_event, d, p_status, p_class, coalesce(array(select s from unnest(p_slots) s where s = any (l.slots)), '{}'), nullif(trim(coalesce(p_notes, '')), ''))
  on conflict (event_id, driver_id) do update set status = excluded.status, class = excluded.class, slots = excluded.slots, notes = excluded.notes;
end $$;

-- Segnalazioni: gare recenti segnalabili (con scadenze del regolamento 7.3) e piloti iscritti
create or replace function dsp.pilota_report_events() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); today date := (now() at time zone 'Europe/Rome')::date;
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'round', e.round_number, 'title', e.title, 'starts_on', e.starts_on,
            'has_sprint', e.has_sprint, 'category_code', ca.code,
            'report_deadline', ((e.starts_on + ca.report_deadline_days + time '23:59') at time zone 'Europe/Rome'),
            'drivers', (select jsonb_agg(jsonb_build_object('id', x.id, 'nickname', x.nickname) order by lower(x.nickname))
                        from dsp.entries en join dsp.drivers x on x.id = en.driver_id
                        where en.season_id = e.season_id and en.category_id = e.category_id and x.id <> d))
          order by e.starts_on desc)
    from dsp.events e join dsp.categories ca on ca.id = e.category_id
    where e.kind = 'race' and e.starts_on <= today and e.starts_on >= today - 14
      and exists (select 1 from dsp.entries en where en.driver_id = d and en.season_id = e.season_id and en.category_id = e.category_id)), '[]'::jsonb);
end $$;

create or replace function dsp.pilota_submit_report(p_event uuid, p_session_kind text, p_lap text, p_corner text,
                                                     p_involved uuid[], p_description text, p_media text[] default '{}') returns text
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); e dsp.events; v_code text; nick text;
begin
  select * into e from dsp.events where id = p_event;
  if e.id is null or e.kind <> 'race' then raise exception 'Gara non trovata'; end if;
  if not exists (select 1 from dsp.entries en where en.driver_id = d and en.season_id = e.season_id and en.category_id = e.category_id) then
    raise exception 'Non sei iscritto a questa categoria';
  end if;
  if p_session_kind not in ('race', 'sprint', 'qualifying', 'other') then raise exception 'Sessione non valida'; end if;
  if coalesce(array_length(p_involved, 1), 0) = 0 then raise exception 'Scegli almeno un pilota segnalato'; end if;
  if d = any (p_involved) then raise exception 'Non puoi segnalare te stesso'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'Scrivi la tua versione dei fatti'; end if;
  if exists (select 1 from unnest(coalesce(p_media, '{}')) u where u !~ '^https?://') then raise exception 'I link devono iniziare con https://'; end if;
  select nickname into nick from dsp.drivers where id = d;
  insert into dsp.incident_reports (event_id, session_kind, reporter_driver_id, reporter_name, involved_driver_ids, involved_names,
                                    lap, corner, description, media_urls, source)
  values (p_event, p_session_kind, d, nick, p_involved,
          (select string_agg(x.nickname, ', ') from dsp.drivers x where x.id = any (p_involved)),
          nullif(trim(coalesce(p_lap, '')), ''), nullif(trim(coalesce(p_corner, '')), ''), trim(p_description),
          coalesce(p_media, '{}'), 'driver')
  returning incident_reports.code into v_code;
  return v_code;
end $$;

-- Le mie segnalazioni e quelle in cui sono coinvolto (con le mie difese)
create or replace function dsp.pilota_reports() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'code', r.code, 'status', r.status, 'session_kind', r.session_kind, 'lap', r.lap, 'corner', r.corner,
      'description', r.description, 'media_urls', r.media_urls, 'submitted_at', r.submitted_at,
      'round', e.round_number, 'event', e.title, 'starts_on', e.starts_on, 'category_code', ca.code,
      'reporter', r.reporter_name, 'involved', r.involved_names,
      'i_reported', r.reporter_driver_id = d, 'i_am_involved', d = any (r.involved_driver_ids),
      'defense_deadline', ((e.starts_on + ca.defense_deadline_days + time '23:59') at time zone 'Europe/Rome'),
      'my_defenses', coalesce((select jsonb_agg(jsonb_build_object('text', x.text, 'media_urls', x.media_urls, 'submitted_at', x.submitted_at) order by x.submitted_at)
                               from dsp.report_defenses x where x.report_id = r.id and x.driver_id = d), '[]'::jsonb))
      order by r.submitted_at desc)
    from dsp.incident_reports r join dsp.events e on e.id = r.event_id left join dsp.categories ca on ca.id = e.category_id
    where r.reporter_driver_id = d or d = any (r.involved_driver_ids)), '[]'::jsonb);
end $$;

create or replace function dsp.pilota_submit_defense(p_report uuid, p_text text, p_media text[] default '{}') returns void
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); r dsp.incident_reports;
begin
  select * into r from dsp.incident_reports where id = p_report;
  if r.id is null or not (d = any (r.involved_driver_ids)) then raise exception 'Puoi difenderti solo nelle segnalazioni che ti riguardano'; end if;
  if r.status <> 'open' then raise exception 'La segnalazione è già stata decisa'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'Scrivi la tua versione dei fatti'; end if;
  if exists (select 1 from unnest(coalesce(p_media, '{}')) u where u !~ '^https?://') then raise exception 'I link devono iniziare con https://'; end if;
  insert into dsp.report_defenses (report_id, driver_id, author_name, text, media_urls, source)
  values (p_report, d, (select nickname from dsp.drivers where id = d), trim(p_text), coalesce(p_media, '{}'), 'driver');
end $$;

-- Hall of Fame (dati pubblici)
create or replace function dsp.pilota_hall_of_fame() returns jsonb
language sql stable security definer set search_path = dsp, public as $$
  select case when dsp.my_driver_id() is null then null else jsonb_build_object(
    'titles', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'category_code', h.category_code, 'year', h.year,
                          'season_label', h.season_label, 'team_name', h.team_name, 'driver_names', h.driver_names, 'status', h.status)
                          order by h.year desc, h.category_code, h.kind) from dsp.hof_titles h), '[]'::jsonb),
    'wins', coalesce((select jsonb_agg(to_jsonb(w) order by w.total desc) from dsp.hof_win_ranking(null) w where w.total > 0), '[]'::jsonb)) end
$$;

-- Permessi: le funzioni pilota_* le può chiamare chi è collegato (dentro controllano che sia un pilota)
do $$
declare f text;
begin
  foreach f in array array[
    'pilota_me()', 'pilota_lookup(uuid)', 'pilota_seasons()', 'pilota_calendar(uuid)', 'pilota_sessions(uuid, uuid)',
    'pilota_classification(uuid)', 'pilota_licence()', 'pilota_stats(uuid, uuid)', 'pilota_availability()',
    'pilota_set_availability(uuid, text)', 'pilota_cancel_availability(uuid)', 'pilota_lmu()',
    'pilota_set_lmu(uuid, text, text, text[], text)', 'pilota_report_events()',
    'pilota_submit_report(uuid, text, text, text, uuid[], text, text[])', 'pilota_reports()',
    'pilota_submit_defense(uuid, text, text[])', 'pilota_hall_of_fame()'] loop
    execute format('revoke all on function dsp.%s from public, anon', f);
    execute format('grant execute on function dsp.%s to authenticated', f);
  end loop;
end $$;
revoke all on function dsp.pilota_require() from public, anon, authenticated;

select count(*) as richieste from dsp.driver_requests;
