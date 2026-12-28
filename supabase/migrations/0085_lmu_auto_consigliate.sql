-- =====================================================================
-- 0085 – Auto consigliate per circuito (richiesta DSP del 28/12/2026)
-- Tempi sul giro e risultati delle gare online per circuito e classe, letti dalla funzione "lmu-bop" da LMU BoP Tourism.
-- Si leggono nell'app (staff e piloti); li scrive solo la funzione server.
-- =====================================================================
create table if not exists dsp.lmu_car_form (
  circuito   text not null,
  classe     text not null check (classe in ('HYPERCAR', 'LMGT3', 'LMP3')),
  auto       jsonb not null check (jsonb_typeof(auto) = 'array'),
  fetched_at timestamptz not null default now(),
  primary key (circuito, classe)
);
alter table dsp.lmu_car_form enable row level security;
drop policy if exists lmu_car_form_select on dsp.lmu_car_form;
create policy lmu_car_form_select on dsp.lmu_car_form for select to authenticated using (true);
revoke all on dsp.lmu_car_form from public, anon, authenticated;
grant select on dsp.lmu_car_form to authenticated;
grant select, insert, update, delete on dsp.lmu_car_form to service_role;
