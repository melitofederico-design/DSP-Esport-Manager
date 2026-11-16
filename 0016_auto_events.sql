-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0016 - EVENTI CHE SI AGGIORNANO DA SOLI
-- Le Mans Ultimate:
-- * Finita la settimana (dopo la domenica, o dopo il giorno della gara se è
--   segnato) l'evento passa da solo a "Disputato". Se lo staff lo rimette "In programma", resta così.
-- * Ogni giorno il server legge la pagina ufficiale degli special events:
--   aggiunge gli eventi nuovi e aggiorna quelli importati (es. "TBA" che diventa
--   un circuito) SOLO se lo staff non li ha modificati a mano.
--   Cerca da solo anche la pagina del trimestre successivo.
--   Un evento ufficiale eliminato dallo staff non viene più reinserito.
-- F1:
-- * Quando il risultato della Gara diventa ufficiale, la gara nel calendario
--   passa da sola a "Disputato".
-- Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------- LMU
alter table dsp.lmu_events add column if not exists source text not null default 'manual' check (source in ('manual','official'));
alter table dsp.lmu_events add column if not exists official_snapshot jsonb;   -- ultimi valori importati
alter table dsp.lmu_events add column if not exists auto_completed_at timestamptz;

-- Gli eventi già caricati dalla pagina ufficiale
update dsp.lmu_events
   set source = 'official',
       official_snapshot = jsonb_build_object('name', name, 'track', track, 'duration_hours', duration_hours, 'week_start', week_start, 'classes', to_jsonb(classes))
 where official_url like 'https://lemansultimate.com/%' and official_snapshot is null;

create table if not exists dsp.lmu_settings (
  id                 int primary key default 1 check (id = 1),
  auto_import        boolean not null default true,
  source_urls        text[] not null default array['https://lemansultimate.com/special-events-calendar-q3-4-2026/'],
  last_import_at     timestamptz,
  last_import_result text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  version            integer not null default 1
);
insert into dsp.lmu_settings (id) values (1) on conflict do nothing;

-- Eventi ufficiali eliminati dallo staff: non vanno reimportati
create table if not exists dsp.lmu_ignored (
  week_start  date not null,
  name        text not null,
  ignored_at  timestamptz not null default now(),
  primary key (week_start, name)
);

alter table dsp.lmu_settings enable row level security;
alter table dsp.lmu_ignored enable row level security;
drop policy if exists lmu_settings_select on dsp.lmu_settings;
create policy lmu_settings_select on dsp.lmu_settings for select to authenticated using (dsp.has_permission('endurance', 'view'));
drop policy if exists lmu_settings_update on dsp.lmu_settings;
create policy lmu_settings_update on dsp.lmu_settings for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.lmu_settings, dsp.lmu_ignored from public, anon, authenticated;
grant select on dsp.lmu_settings to authenticated;
grant update (auto_import, source_urls) on dsp.lmu_settings to authenticated;
grant all on dsp.lmu_settings, dsp.lmu_ignored to service_role;
drop trigger if exists lmu_settings_touch on dsp.lmu_settings;
create trigger lmu_settings_touch before update on dsp.lmu_settings for each row execute function dsp.touch_row();
drop trigger if exists lmu_settings_audit on dsp.lmu_settings;
create trigger lmu_settings_audit after update on dsp.lmu_settings for each row
  when (auth.uid() is not null) execute function dsp.audit_row('endurance');

create or replace function dsp.lmu_remember_deleted() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if old.source = 'official' and old.official_snapshot is not null then
    insert into dsp.lmu_ignored (week_start, name)
    values ((old.official_snapshot->>'week_start')::date, lower(old.official_snapshot->>'name'))
    on conflict do nothing;
  end if;
  return old;
end $$;
drop trigger if exists lmu_events_remember_deleted on dsp.lmu_events;
create trigger lmu_events_remember_deleted after delete on dsp.lmu_events for each row execute function dsp.lmu_remember_deleted();

-- Fine evento: "Disputato" (una sola volta per evento)
create or replace function dsp.lmu_auto_complete() returns int
language plpgsql security definer set search_path = dsp, public as $$
declare n int;
begin
  -- le special events si corrono venerdì / sabato / domenica: finiscono la domenica di quella settimana
  update dsp.lmu_events
     set status = 'completed', auto_completed_at = now()
   where status = 'scheduled' and auto_completed_at is null
     and coalesce(race_day, week_start + ((7 - extract(isodow from week_start)::int) % 7)) < (now() at time zone 'Europe/Rome')::date;
  get diagnostics n = row_count;
  return n;
end $$;

-- Importazione dalla pagina ufficiale (chiamata dalla funzione server)
-- p_events: [{name, track, duration_hours, week_start, classes:[...]}]
create or replace function dsp.lmu_import(p_events jsonb, p_url text) returns jsonb
language plpgsql security definer set search_path = dsp, public as $$
declare
  e jsonb; cur dsp.lmu_events; snap jsonb;
  added int := 0; updated int := 0; kept int := 0;
begin
  for e in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
    snap := jsonb_build_object('name', e->>'name', 'track', nullif(e->>'track', ''),
              'duration_hours', (e->>'duration_hours')::numeric, 'week_start', (e->>'week_start')::date,
              'classes', coalesce(e->'classes', '[]'::jsonb));
    if exists (select 1 from dsp.lmu_ignored i where i.week_start = (e->>'week_start')::date and i.name = lower(e->>'name')) then
      continue;
    end if;
    -- stesso evento: stessa settimana e stessa durata (il nome può cambiare, es. "TBA" → circuito)
    select * into cur from dsp.lmu_events x
     where x.week_start = (e->>'week_start')::date
       and (lower(x.name) = lower(e->>'name') or (x.source = 'official' and x.duration_hours is not distinct from (e->>'duration_hours')::numeric))
     order by (lower(x.name) = lower(e->>'name')) desc
     limit 1;
    if cur.id is null then
      insert into dsp.lmu_events (name, track, duration_hours, week_start, classes, official_url, notes, source, official_snapshot)
      values (e->>'name', nullif(e->>'track', ''), (e->>'duration_hours')::numeric, (e->>'week_start')::date,
              array(select jsonb_array_elements_text(coalesce(e->'classes', '[]'::jsonb))), p_url,
              'Importato dalla pagina ufficiale. Orari da pubblicare.', 'official', snap);
      added := added + 1;
    elsif cur.source = 'official' and cur.official_snapshot is not null
      and cur.official_snapshot is distinct from snap
      -- aggiorna solo se lo staff non ha cambiato nulla rispetto all'ultima importazione
      and cur.name = cur.official_snapshot->>'name'
      and cur.track is not distinct from cur.official_snapshot->>'track'
      and cur.duration_hours is not distinct from (cur.official_snapshot->>'duration_hours')::numeric
      and to_jsonb(cur.classes) = cur.official_snapshot->'classes' then
      update dsp.lmu_events set name = snap->>'name', track = snap->>'track', duration_hours = (snap->>'duration_hours')::numeric,
             classes = array(select jsonb_array_elements_text(snap->'classes')), official_snapshot = snap
       where id = cur.id;
      updated := updated + 1;
    else
      kept := kept + 1;
    end if;
    cur := null;
  end loop;
  return jsonb_build_object('nuovi', added, 'aggiornati', updated, 'invariati', kept);
end $$;

revoke all on function dsp.lmu_auto_complete(), dsp.lmu_import(jsonb, text) from public, anon, authenticated;
grant execute on function dsp.lmu_auto_complete(), dsp.lmu_import(jsonb, text) to service_role;

-- ---------------------------------------------------------------- F1
create or replace function dsp.sessions_complete_event() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.status = 'official' and new.kind = 'race' and (tg_op = 'INSERT' or old.status is distinct from 'official') then
    update dsp.events set status = 'completed' where id = new.event_id and status = 'scheduled';
  end if;
  return new;
end $$;
drop trigger if exists sessions_complete_event on dsp.sessions;
create trigger sessions_complete_event after insert or update of status on dsp.sessions for each row execute function dsp.sessions_complete_event();

-- Gare F1 con risultato della Gara già ufficiale: "Disputato"
update dsp.events e set status = 'completed'
 where e.status = 'scheduled'
   and exists (select 1 from dsp.sessions s where s.event_id = e.id and s.kind = 'race' and s.status = 'official');

-- ---------------------------------------------------------------- ogni giorno
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-lmu';
select cron.schedule('dsp-lmu', '17 5 * * *', $job$
  select dsp.lmu_auto_complete();
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/lmu-sync'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 30000);
$job$);

select dsp.lmu_auto_complete() as eventi_lmu_chiusi_ora,
       (select count(*) from dsp.events where status = 'completed') as gare_f1_disputate;
