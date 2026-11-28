-- 0034 - Le Mans Ultimate: piano stint per equipaggio e albo d'oro LMU (richiesta DSP 28/11/2026)

create table if not exists dsp.lmu_stints (
  id          uuid primary key default gen_random_uuid(),
  crew_id     uuid not null references dsp.lmu_crews(id) on delete cascade,
  sort_order  int not null default 0,
  driver_id   uuid references dsp.drivers(id) on delete set null,
  minutes     int not null default 60 check (minutes > 0 and minutes <= 600),
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);
create index if not exists lmu_stints_crew_idx on dsp.lmu_stints (crew_id, sort_order);

create table if not exists dsp.lmu_honours (
  id            uuid primary key default gen_random_uuid(),
  year          int not null check (year between 2023 and 2100),
  event_name    text not null,
  class         text,
  class_position int check (class_position > 0),
  overall_position int check (overall_position > 0),
  crew_name     text,
  car_number    text,
  car_model     text,
  driver_names  text[] not null default '{}',
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1
);

do $$
declare t text;
begin
  foreach t in array array['lmu_stints','lmu_honours'] loop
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
