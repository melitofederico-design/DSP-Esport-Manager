-- =====================================================================
-- 0054 – Assenze e sostituti da Discord, con la fila in ordine di segnalazione
--
-- Regole decise dal proprietario (08/12/2026):
-- * Per ogni gara il bot DSP pubblica nel canale indisponibilità un messaggio con i pulsanti
--   "Non ci sono" (piloti ufficiali della categoria) e "Posso sostituire" (chiunque non sia
--   pilota ufficiale di quella categoria: wild card, piloti di altre categorie, sostituti).
-- * Chi segna prima l'assenza ha la precedenza per essere sostituito: la fila degli assenti
--   è in ordine di ora di segnalazione (al secondo, data da Discord/database, non modificabile
--   dai piloti).
-- * Abbinamento automatico in fila: il 1° assente prende il 1° che si è offerto, il 2° il 2°…
--   Tra chi si offre conta solo l'ordine di arrivo (nessuna precedenza wild card/sostituto).
-- * Se un assente annulla, il suo sostituto passa al prossimo assente rimasto senza: la fila
--   si ricalcola da sola (gli abbinamenti non sono salvati, si calcolano ogni volta).
-- * Prima volta: chi non ha ancora l'ID Discord nella scheda scrive il proprio nickname; lo
--   staff conferma il collegamento e l'azione viene registrata con l'ora del primo clic
--   (nessuno perde il posto in fila per l'attesa della conferma).
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

-- 1) Da dove arriva l'assenza (vuoto = registrata prima di questa migrazione)
alter table dsp.availability add column if not exists source text;
do $$ begin
  alter table dsp.availability add constraint availability_source_check check (source is null or source in ('staff', 'app', 'discord'));
exception when duplicate_object then null; end $$;

-- Un ID Discord appartiene a un solo pilota
create unique index if not exists drivers_discord_user_id_uq on dsp.drivers (discord_user_id) where discord_user_id is not null;

-- 2) Chi si offre per sostituire in una gara
create table if not exists dsp.substitute_offers (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references dsp.events(id) on delete cascade,
  driver_id   uuid not null references dsp.drivers(id) on delete cascade,
  offered_at  timestamptz not null default clock_timestamp(),
  source      text check (source is null or source in ('staff', 'app', 'discord')),
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  unique (event_id, driver_id)
);
create index if not exists substitute_offers_driver_idx on dsp.substitute_offers (driver_id);
alter table dsp.substitute_offers enable row level security;
drop trigger if exists substitute_offers_touch on dsp.substitute_offers;
create trigger substitute_offers_touch before update on dsp.substitute_offers for each row execute function dsp.touch_row();
drop trigger if exists substitute_offers_audit on dsp.substitute_offers;
create trigger substitute_offers_audit after insert or update or delete on dsp.substitute_offers for each row execute function dsp.audit_row('race_control');
drop policy if exists substitute_offers_select on dsp.substitute_offers;
drop policy if exists substitute_offers_insert on dsp.substitute_offers;
drop policy if exists substitute_offers_update on dsp.substitute_offers;
drop policy if exists substitute_offers_delete on dsp.substitute_offers;
create policy substitute_offers_select on dsp.substitute_offers for select to authenticated using (dsp.has_permission('race_control', 'view'));
create policy substitute_offers_insert on dsp.substitute_offers for insert to authenticated with check (dsp.has_permission('race_control', 'create'));
create policy substitute_offers_update on dsp.substitute_offers for update to authenticated using (dsp.has_permission('race_control', 'update')) with check (dsp.has_permission('race_control', 'update'));
create policy substitute_offers_delete on dsp.substitute_offers for delete to authenticated using (dsp.has_permission('race_control', 'delete'));
revoke all on dsp.substitute_offers from public, anon, authenticated;
grant select, insert, update, delete on dsp.substitute_offers to authenticated;
grant all on dsp.substitute_offers to service_role;

-- 3) Richieste di collegamento pilota ↔ Discord (prima volta), con l'azione rimasta in sospeso
create table if not exists dsp.discord_link_requests (
  id               uuid primary key default gen_random_uuid(),
  discord_user_id  text not null check (discord_user_id ~ '^[0-9]{17,20}$'),
  discord_name     text,
  typed_nickname   text,
  suggested_driver uuid references dsp.drivers(id) on delete set null,
  pending_event    uuid references dsp.events(id) on delete set null,
  pending_action   text check (pending_action is null or pending_action in ('absent', 'offer')),
  requested_at     timestamptz not null default clock_timestamp(),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_driver   uuid references dsp.drivers(id) on delete set null,
  decided_by       uuid,
  decided_at       timestamptz,
  result           text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  version          integer not null default 1
);
create index if not exists discord_link_requests_suggested_idx on dsp.discord_link_requests (suggested_driver);
create index if not exists discord_link_requests_event_idx on dsp.discord_link_requests (pending_event);
create index if not exists discord_link_requests_decided_idx on dsp.discord_link_requests (decided_driver);
create unique index if not exists discord_link_requests_pending_uq on dsp.discord_link_requests (discord_user_id) where status = 'pending';
alter table dsp.discord_link_requests enable row level security;
drop trigger if exists discord_link_requests_touch on dsp.discord_link_requests;
create trigger discord_link_requests_touch before update on dsp.discord_link_requests for each row execute function dsp.touch_row();
drop policy if exists discord_link_requests_select on dsp.discord_link_requests;
create policy discord_link_requests_select on dsp.discord_link_requests for select to authenticated using (dsp.has_permission('drivers', 'update'));
revoke all on dsp.discord_link_requests from public, anon, authenticated;
grant select on dsp.discord_link_requests to authenticated;
grant all on dsp.discord_link_requests to service_role;

-- 4) Messaggio della gara pubblicato nel canale
create table if not exists dsp.discord_race_posts (
  event_id      uuid primary key references dsp.events(id) on delete cascade,
  channel_id    text not null,
  message_id    text,
  posted_at     timestamptz not null default now(),
  refreshed_at  timestamptz,
  closed        boolean not null default false,
  last_error    text
);
alter table dsp.discord_race_posts enable row level security;
drop policy if exists discord_race_posts_select on dsp.discord_race_posts;
create policy discord_race_posts_select on dsp.discord_race_posts for select to authenticated using (dsp.has_permission('race_control', 'view'));
revoke all on dsp.discord_race_posts from public, anon, authenticated;
grant select on dsp.discord_race_posts to authenticated;
grant all on dsp.discord_race_posts to service_role;

-- 5) Impostazioni (spente finché il bot non è pronto)
create table if not exists dsp.availability_settings (
  id           integer primary key default 1 check (id = 1),
  enabled      boolean not null default false,
  channel_id   text check (channel_id is null or channel_id ~ '^[0-9]{17,20}$'),
  days_before  integer not null default 5 check (days_before between 1 and 14),
  post_hour    integer not null default 18 check (post_hour between 0 and 23),
  last_run_at  timestamptz,
  last_result  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1
);
insert into dsp.availability_settings (id) values (1) on conflict do nothing;
alter table dsp.availability_settings enable row level security;
drop trigger if exists availability_settings_touch on dsp.availability_settings;
create trigger availability_settings_touch before update on dsp.availability_settings for each row execute function dsp.touch_row();
drop trigger if exists availability_settings_audit on dsp.availability_settings;
create trigger availability_settings_audit after update on dsp.availability_settings for each row
  when (auth.uid() is not null) execute function dsp.audit_row('race_control');
drop policy if exists availability_settings_select on dsp.availability_settings;
drop policy if exists availability_settings_update on dsp.availability_settings;
create policy availability_settings_select on dsp.availability_settings for select to authenticated using (dsp.has_permission('race_control', 'view'));
create policy availability_settings_update on dsp.availability_settings for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.availability_settings from public, anon, authenticated;
grant select on dsp.availability_settings to authenticated;
grant update (enabled, channel_id, days_before, post_hour) on dsp.availability_settings to authenticated;
grant all on dsp.availability_settings to service_role;

-- ---------------------------------------------------------------------
-- 6) La fila di una gara: assenti in ordine di segnalazione, chi si offre in ordine di arrivo,
--    abbinati in fila. kind = 'absent' | 'offer'; pos = posto nella propria fila.
--    Visibile allo staff (Race Control → Vedi) e ai piloti approvati.
-- ---------------------------------------------------------------------
create or replace function dsp.absence_queue_of(p_event uuid)
returns table (kind text, pos integer, driver_id uuid, nickname text, team_name text, team_color text,
               role text, at timestamptz, in_time boolean, paired_driver_id uuid, paired_nickname text, notes text)
language sql stable security definer set search_path = dsp, public as $$
  with e as (select * from dsp.events where id = p_event),
  deadline as (select ((e.starts_on + time '20:00') at time zone 'Europe/Rome') as t from e),
  ab as (
    select a.driver_id, d.nickname, t.name as team_name, t.color as team_color, a.declared_at as at, a.notes,
           row_number() over (order by a.declared_at, a.id)::integer as pos
    from dsp.availability a
    join e on e.id = a.event_id
    join dsp.drivers d on d.id = a.driver_id
    left join dsp.entries en on en.driver_id = a.driver_id and en.season_id = e.season_id and en.category_id = e.category_id
    left join dsp.teams t on t.id = en.team_id
    where a.status = 'unavailable'
  ),
  off as (
    select o.driver_id, d.nickname, o.offered_at as at, o.notes,
           case when exists (select 1 from dsp.entries en where en.driver_id = o.driver_id and en.season_id = e.season_id
                              and en.category_id = e.category_id and en.role = 'wild_card') then 'wild_card' else 'substitute' end as role,
           row_number() over (order by o.offered_at, o.id)::integer as pos
    from dsp.substitute_offers o
    join e on e.id = o.event_id
    join dsp.drivers d on d.id = o.driver_id
    where not exists (select 1 from ab where ab.driver_id = o.driver_id)
  )
  select 'absent', ab.pos, ab.driver_id, ab.nickname, ab.team_name, ab.team_color, 'official', ab.at,
         ab.at <= (select t from deadline), off.driver_id, off.nickname,
         case when dsp.has_permission('race_control', 'view') or auth.role() = 'service_role' then ab.notes end
  from ab left join off on off.pos = ab.pos
  where dsp.has_permission('race_control', 'view') or dsp.is_driver() or auth.role() = 'service_role'
  union all
  select 'offer', off.pos, off.driver_id, off.nickname, null, null, off.role, off.at,
         null, ab.driver_id, ab.nickname,
         case when dsp.has_permission('race_control', 'view') or auth.role() = 'service_role' then off.notes end
  from off left join ab on ab.pos = off.pos
  where dsp.has_permission('race_control', 'view') or dsp.is_driver() or auth.role() = 'service_role'
  order by 1, 2
$$;

-- ---------------------------------------------------------------------
-- 7) Azioni dal bot (solo la funzione server, con la chiave di servizio).
--    p_at: ora del primo clic (per le richieste di collegamento confermate dopo).
-- ---------------------------------------------------------------------
create or replace function dsp.queue_mark_absent(p_event uuid, p_driver uuid, p_at timestamptz default null, p_source text default 'discord')
returns text language plpgsql security definer set search_path = dsp, public as $$
declare e dsp.events;
begin
  select * into e from dsp.events where id = p_event;
  if e.id is null or e.kind <> 'race' then return 'Gara non trovata.'; end if;
  if e.starts_on < (now() at time zone 'Europe/Rome')::date then return 'La gara è già passata.'; end if;
  if not exists (select 1 from dsp.entries en where en.driver_id = p_driver and en.season_id = e.season_id
                  and en.category_id = e.category_id and en.role = 'official' and en.status = 'active') then
    return 'Non risulti pilota ufficiale di questa categoria: se vuoi correre al posto di qualcuno usa "Posso sostituire".';
  end if;
  if exists (select 1 from dsp.availability a where a.event_id = p_event and a.driver_id = p_driver) then
    return 'Avevi già segnato la tua assenza per questa gara.';
  end if;
  delete from dsp.substitute_offers where event_id = p_event and driver_id = p_driver;
  insert into dsp.availability (driver_id, event_id, declared_at, source) values (p_driver, p_event, coalesce(p_at, clock_timestamp()), p_source);
  return null;
end $$;

create or replace function dsp.queue_cancel_absent(p_event uuid, p_driver uuid)
returns text language plpgsql security definer set search_path = dsp, public as $$
begin
  delete from dsp.availability a using dsp.events e
   where a.event_id = p_event and a.driver_id = p_driver and e.id = a.event_id
     and now() < ((e.starts_on + time '20:00') at time zone 'Europe/Rome');
  if not found then
    if exists (select 1 from dsp.availability where event_id = p_event and driver_id = p_driver) then
      return 'Non si può più annullare: dopo le 20:00 del giorno di gara decide lo staff.';
    end if;
    return 'Non avevi segnato nessuna assenza per questa gara.';
  end if;
  return null;
end $$;

create or replace function dsp.queue_offer(p_event uuid, p_driver uuid, p_at timestamptz default null, p_source text default 'discord')
returns text language plpgsql security definer set search_path = dsp, public as $$
declare e dsp.events;
begin
  select * into e from dsp.events where id = p_event;
  if e.id is null or e.kind <> 'race' then return 'Gara non trovata.'; end if;
  if e.starts_on < (now() at time zone 'Europe/Rome')::date then return 'La gara è già passata.'; end if;
  if exists (select 1 from dsp.entries en where en.driver_id = p_driver and en.season_id = e.season_id
              and en.category_id = e.category_id and en.role = 'official' and en.status = 'active')
     and not exists (select 1 from dsp.availability a where a.event_id = p_event and a.driver_id = p_driver) then
    return 'Sei pilota ufficiale di questa categoria: corri già con il tuo team.';
  end if;
  if exists (select 1 from dsp.availability a where a.event_id = p_event and a.driver_id = p_driver) then
    return 'Hai segnato la tua assenza per questa gara: annullala prima di offrirti come sostituto.';
  end if;
  if exists (select 1 from dsp.substitute_offers o where o.event_id = p_event and o.driver_id = p_driver) then
    return 'Ti eri già offerto per questa gara.';
  end if;
  insert into dsp.substitute_offers (event_id, driver_id, offered_at, source) values (p_event, p_driver, coalesce(p_at, clock_timestamp()), p_source);
  return null;
end $$;

create or replace function dsp.queue_cancel_offer(p_event uuid, p_driver uuid)
returns text language plpgsql security definer set search_path = dsp, public as $$
begin
  delete from dsp.substitute_offers where event_id = p_event and driver_id = p_driver;
  if not found then return 'Non ti eri offerto per questa gara.'; end if;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 8) Lo staff conferma (o rifiuta) un collegamento pilota ↔ Discord.
--    Confermando, l'azione rimasta in sospeso viene registrata con l'ora del primo clic.
-- ---------------------------------------------------------------------
create or replace function dsp.discord_link_decide(p_request uuid, p_driver uuid, p_approve boolean)
returns text language plpgsql security definer set search_path = dsp, public as $$
declare r dsp.discord_link_requests; other text; msg text;
begin
  if not dsp.has_permission('drivers', 'update') then raise exception 'Serve il permesso Piloti → Modifica'; end if;
  select * into r from dsp.discord_link_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'Richiesta non trovata o già decisa'; end if;
  if not p_approve then
    update dsp.discord_link_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(), result = 'Rifiutata' where id = r.id;
    return 'Richiesta rifiutata.';
  end if;
  if p_driver is null then raise exception 'Scegli il pilota'; end if;
  select nickname into other from dsp.drivers where discord_user_id = r.discord_user_id and id <> p_driver;
  if other is not null then raise exception 'Questo utente Discord è già collegato a %', other; end if;
  update dsp.drivers set discord_user_id = r.discord_user_id where id = p_driver;
  if r.pending_event is not null and r.pending_action = 'absent' then
    msg := dsp.queue_mark_absent(r.pending_event, p_driver, r.requested_at, 'discord');
  elsif r.pending_event is not null and r.pending_action = 'offer' then
    msg := dsp.queue_offer(r.pending_event, p_driver, r.requested_at, 'discord');
  end if;
  update dsp.discord_link_requests
     set status = 'approved', decided_driver = p_driver, decided_by = auth.uid(), decided_at = now(),
         result = coalesce(msg, case when r.pending_action is null then 'Collegato' else 'Collegato e registrato con l''ora del primo clic' end)
   where id = r.id;
  return coalesce('Collegato. ' || msg, 'Collegato' || case when r.pending_action is null then '.' else ': registrato con l''ora del primo clic.' end);
end $$;

revoke all on function dsp.absence_queue_of(uuid) from public, anon;
grant execute on function dsp.absence_queue_of(uuid) to authenticated, service_role;
revoke all on function dsp.queue_mark_absent(uuid, uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function dsp.queue_cancel_absent(uuid, uuid) from public, anon, authenticated;
revoke all on function dsp.queue_offer(uuid, uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function dsp.queue_cancel_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function dsp.queue_mark_absent(uuid, uuid, timestamptz, text), dsp.queue_cancel_absent(uuid, uuid),
  dsp.queue_offer(uuid, uuid, timestamptz, text), dsp.queue_cancel_offer(uuid, uuid) to service_role;
revoke all on function dsp.discord_link_decide(uuid, uuid, boolean) from public, anon;
grant execute on function dsp.discord_link_decide(uuid, uuid, boolean) to authenticated;

-- 9) Controllo periodico ogni 10 minuti: pubblica i messaggi delle gare e li tiene aggiornati
--    (se le impostazioni sono spente la funzione non fa nulla).
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-assenze-discord';
select cron.schedule('dsp-assenze-discord', '3-59/10 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/discord-bot'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$job$);
