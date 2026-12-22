-- =====================================================================
-- 0080 – Ingresso guidato nel server Discord (richiesta DSP del 22/12/2026)
-- Il bot chiama il nuovo pilota di Formula 1 in una conversazione privata, lo guida a scrivere l'ID EA,
-- manda un solo promemoria dopo 24 ore e chiude la conversazione. Qui restano solo l'id Discord e gli orari:
-- il nome scritto dal pilota non si salva. Tabelle riservate al bot (service_role).
-- =====================================================================
create table if not exists dsp.discord_ingresso_settings (
  id            integer primary key default 1 check (id = 1),
  mode          text not null default 'spento' check (mode in ('spento', 'prova', 'attivo')),
  test_username text                          -- in "prova" il bot guida solo questo utente Discord
);
insert into dsp.discord_ingresso_settings (id) values (1) on conflict (id) do nothing;

create table if not exists dsp.discord_ingressi (
  user_id     text primary key,
  joined_at   timestamptz not null,           -- se esce e rientra la guida riparte
  thread_id   text,
  called_at   timestamptz not null default now(),
  reminded_at timestamptz,
  done_at     timestamptz,
  closed_at   timestamptz
);

alter table dsp.discord_ingresso_settings enable row level security;
alter table dsp.discord_ingressi enable row level security;
revoke all on dsp.discord_ingresso_settings, dsp.discord_ingressi from public, anon, authenticated;
grant select on dsp.discord_ingresso_settings to service_role;
grant select, insert, update, delete on dsp.discord_ingressi to service_role;

-- ogni minuto, solo se non è spento
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-ingresso-discord';
select cron.schedule('dsp-ingresso-discord', '* * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/discord-bot'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{"action":"ingresso_giro"}'::jsonb,
    timeout_milliseconds := 50000)
  where exists (select 1 from dsp.discord_ingresso_settings where id = 1 and mode <> 'spento')
$job$);
