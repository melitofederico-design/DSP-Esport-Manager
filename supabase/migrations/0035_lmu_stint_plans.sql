-- 0035 - Le Mans Ultimate: modulo Stint a parte (calcolatore + piani salvati con nome, evento facoltativo)
create table if not exists dsp.lmu_stint_plans (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  event_id   uuid references dsp.lmu_events(id) on delete set null,
  params     jsonb not null default '{}'::jsonb,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version    integer not null default 1
);
create index if not exists lmu_stint_plans_event_idx on dsp.lmu_stint_plans (event_id);

alter table dsp.lmu_stint_plans enable row level security;
drop trigger if exists lmu_stint_plans_touch on dsp.lmu_stint_plans;
create trigger lmu_stint_plans_touch before update on dsp.lmu_stint_plans for each row execute function dsp.touch_row();
drop trigger if exists lmu_stint_plans_audit on dsp.lmu_stint_plans;
create trigger lmu_stint_plans_audit after insert or update or delete on dsp.lmu_stint_plans for each row execute function dsp.audit_row('endurance');
create policy lmu_stint_plans_select on dsp.lmu_stint_plans for select to authenticated using (dsp.has_permission('endurance', 'view'));
create policy lmu_stint_plans_insert on dsp.lmu_stint_plans for insert to authenticated with check (dsp.has_permission('endurance', 'create'));
create policy lmu_stint_plans_update on dsp.lmu_stint_plans for update to authenticated using (dsp.has_permission('endurance', 'update')) with check (dsp.has_permission('endurance', 'update'));
create policy lmu_stint_plans_delete on dsp.lmu_stint_plans for delete to authenticated using (dsp.has_permission('endurance', 'delete'));
revoke all on dsp.lmu_stint_plans from public, anon, authenticated;
grant select, insert, update, delete on dsp.lmu_stint_plans to authenticated;
grant all on dsp.lmu_stint_plans to service_role;
