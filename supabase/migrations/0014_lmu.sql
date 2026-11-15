-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0014 - LE MANS ULTIMATE (special events)
-- * DSP non organizza campionati LMU: partecipa alle special events ufficiali.
--   Nessun calendario automatico (la pagina ufficiale non ha un feed): gli
--   eventi li inserisce lo staff, con il link alla pagina ufficiale.
-- * Presenze dei piloti (ci sono / forse / no, classe, fasce orarie).
-- * Equipaggi da 2-3 piloti (fuori misura = avviso, mai blocco).
-- * Nuovo modulo permessi "endurance" (Le Mans Ultimate).
-- Si può rieseguire.
-- =====================================================================

-- Nuovo modulo nei permessi
alter table dsp.permissions drop constraint if exists permissions_module_check;
alter table dsp.permissions add constraint permissions_module_check check (module in (
  'championships','categories','drivers','teams','calendar','results',
  'standings','race_control','penalties','appeals','licenses',
  'regulations','exports','audit','endurance'));

create table if not exists dsp.lmu_events (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  track           text,
  duration_hours  numeric(4,1) check (duration_hours is null or duration_hours > 0),
  week_start      date not null,                 -- "w/c" della pagina ufficiale
  race_day        date,                          -- quando si conosce il giorno
  classes         text[] not null default '{}',  -- classi ammesse all'evento
  slots           text[] not null default '{}',  -- fasce orarie (pubblicate più avanti)
  official_url    text check (official_url is null or official_url ~ '^https://'),
  status          text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         integer not null default 1
);
create unique index if not exists lmu_events_uq on dsp.lmu_events (lower(name), week_start);

create table if not exists dsp.lmu_attendance (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references dsp.lmu_events(id) on delete cascade,
  driver_id   uuid not null references dsp.drivers(id) on delete cascade,
  status      text not null check (status in ('yes','maybe','no')),
  class       text,
  slots       text[] not null default '{}',
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  unique (event_id, driver_id)
);

create table if not exists dsp.lmu_crews (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references dsp.lmu_events(id) on delete cascade,
  name        text not null,
  car_number  text,
  class       text,
  car_model   text,
  slot        text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

create table if not exists dsp.lmu_crew_members (
  id          uuid primary key default gen_random_uuid(),
  crew_id     uuid not null references dsp.lmu_crews(id) on delete cascade,
  driver_id   uuid not null references dsp.drivers(id) on delete cascade,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  unique (crew_id, driver_id)
);

-- Sicurezza, registro operazioni e numero di versione: come le altre tabelle
do $$
declare t text;
begin
  foreach t in array array['lmu_events','lmu_attendance','lmu_crews','lmu_crew_members'] loop
    execute format('alter table dsp.%I enable row level security', t);
    execute format('drop trigger if exists %I on dsp.%I', t || '_touch', t);
    execute format('create trigger %I before update on dsp.%I for each row execute function dsp.touch_row()', t || '_touch', t);
    execute format('drop trigger if exists %I on dsp.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on dsp.%I for each row execute function dsp.audit_row(%L)', t || '_audit', t, 'endurance');
    execute format('drop policy if exists %I on dsp.%I', t || '_select', t);
    execute format('drop policy if exists %I on dsp.%I', t || '_insert', t);
    execute format('drop policy if exists %I on dsp.%I', t || '_update', t);
    execute format('drop policy if exists %I on dsp.%I', t || '_delete', t);
    execute format('create policy %I on dsp.%I for select to authenticated using (dsp.has_permission(''endurance'', ''view''))', t || '_select', t);
    execute format('create policy %I on dsp.%I for insert to authenticated with check (dsp.has_permission(''endurance'', ''create''))', t || '_insert', t);
    execute format('create policy %I on dsp.%I for update to authenticated using (dsp.has_permission(''endurance'', ''update'')) with check (dsp.has_permission(''endurance'', ''update''))', t || '_update', t);
    execute format('create policy %I on dsp.%I for delete to authenticated using (dsp.has_permission(''endurance'', ''delete''))', t || '_delete', t);
    execute format('revoke all on dsp.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on dsp.%I to authenticated', t);
    execute format('grant all on dsp.%I to service_role', t);
  end loop;
end $$;

-- Elenco piloti per chi gestisce LMU senza il permesso "Piloti" (solo nome)
create or replace function dsp.lmu_driver_list()
returns table (id uuid, nickname text)
language sql stable security definer set search_path = dsp, public as $$
  select d.id, d.nickname from dsp.drivers d
  where d.active and dsp.has_permission('endurance', 'view')
  order by lower(d.nickname)
$$;
revoke all on function dsp.lmu_driver_list() from public, anon;
grant execute on function dsp.lmu_driver_list() to authenticated;

-- Discord: nuovo contenuto "Le Mans Ultimate"
alter table dsp.discord_channels drop constraint if exists discord_channels_topics_check;
alter table dsp.discord_channels add constraint discord_channels_topics_check
  check (topics <@ array['results','standings','calendar','decisions','stats','live','lmu']::text[]);

-- Special events Q4 2026 dalla pagina ufficiale (una sola volta; poi si modificano dall'app)
do $$
begin
  if not exists (select 1 from dsp.seed_log where name = 'lmu_special_events_q4_2026') then
    insert into dsp.lmu_events (name, track, duration_hours, week_start, classes, official_url, notes) values
      ('8 Hours Bahrain',     'Bahrain',     8, date '2026-11-10', '{Hypercar,LMGT3}',          'https://lemansultimate.com/special-events-calendar-q3-4-2026/', 'Orari da pubblicare (venerdì, sabato o domenica della settimana).'),
      ('6 Hours Monza',       'Monza',       6, date '2026-11-17', '{Hypercar,LMGT3}',          'https://lemansultimate.com/special-events-calendar-q3-4-2026/', 'Orari da pubblicare (venerdì, sabato o domenica della settimana).'),
      ('6 Hours Silverstone', 'Silverstone', 6, date '2026-12-01', '{Hypercar,LMGT3}',          'https://lemansultimate.com/special-events-calendar-q3-4-2026/', 'Orari da pubblicare (venerdì, sabato o domenica della settimana).'),
      ('6 Hours TBA',         null,          6, date '2026-12-15', '{Hypercar,WEC LMP2,LMGT3}', 'https://lemansultimate.com/special-events-calendar-q3-4-2026/', 'Circuito e orari da annunciare.')
    on conflict do nothing;
    insert into dsp.seed_log (name) values ('lmu_special_events_q4_2026');
  end if;
end $$;

select (select count(*) from dsp.lmu_events) as eventi_lmu;
