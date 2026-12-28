-- =====================================================================
-- 0084 – Balance of Performance di Le Mans Ultimate (richiesta DSP del 28/12/2026)
-- La funzione "lmu-bop" controlla ogni ora la guida ufficiale e salva ogni nuova versione.
-- Dati pubblici: li legge chiunque sia entrato nell'app (staff e piloti); li scrive solo la funzione server.
-- =====================================================================
create table if not exists dsp.lmu_bop (
  article_id   text primary key,
  version      text not null,
  valid_from   date,
  published_at timestamptz not null,
  page_url     text,
  pdf_url      text not null,
  tracks       jsonb not null check (jsonb_typeof(tracks) = 'array' and jsonb_array_length(tracks) > 0),
  fetched_at   timestamptz not null default now()
);
create index if not exists lmu_bop_published_idx on dsp.lmu_bop (published_at desc);
alter table dsp.lmu_bop enable row level security;
drop policy if exists lmu_bop_select on dsp.lmu_bop;
create policy lmu_bop_select on dsp.lmu_bop for select to authenticated using (true);
revoke all on dsp.lmu_bop from public, anon, authenticated;
grant select on dsp.lmu_bop to authenticated;
grant select, insert, update, delete on dsp.lmu_bop to service_role;

alter table dsp.lmu_settings add column if not exists bop_checked_at timestamptz;
alter table dsp.lmu_settings add column if not exists bop_result text;

select cron.schedule('dsp-lmu-bop', '23 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/lmu-bop'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
$job$);
