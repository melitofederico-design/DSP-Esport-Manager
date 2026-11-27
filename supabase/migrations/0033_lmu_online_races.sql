-- Gare online ufficiali di Le Mans Ultimate (giornaliere), lette ogni giorno dalla piattaforma ufficiale RaceControl.gg.
-- Le scrive solo la funzione server "lmu-sync" (chiave di servizio); le legge chi può vedere Le Mans Ultimate.
create table if not exists dsp.lmu_online_races (
  id uuid primary key default gen_random_uuid(),
  tier text not null check (tier in ('beginner','intermediate','advanced')),
  name text not null,
  track text,
  duration_min int,
  starts_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  unique (tier, name, starts_at)
);
create index if not exists lmu_online_races_starts_idx on dsp.lmu_online_races (starts_at);
alter table dsp.lmu_online_races enable row level security;
drop policy if exists lmu_online_races_select on dsp.lmu_online_races;
create policy lmu_online_races_select on dsp.lmu_online_races for select to authenticated using (dsp.has_permission('endurance', 'view'));
grant select on dsp.lmu_online_races to authenticated;
grant select, insert, update, delete on dsp.lmu_online_races to service_role;

-- Controllo ogni 3 ore (la pagina di RaceControl.gg mostra solo le prossime ore)
select cron.schedule('dsp-lmu-online', '7 */3 * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/lmu-sync'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{"action":"online"}'::jsonb,
    timeout_milliseconds := 30000);
$job$);
