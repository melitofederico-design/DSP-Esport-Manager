-- =====================================================================
-- 0055 – Assenze su Discord: messaggio della settimana alle 00:01
--
-- Regola DSP (08/12/2026): F1 e F2 raccolgono le assenze insieme. Il bot pubblica UN messaggio per
-- settimana di gare alle 00:01 (ora italiana) del giorno dopo l'ultima gara della settimana precedente
-- (es. ultima gara mercoledì → giovedì 00:01). La regola è nella funzione discord-bot; qui solo un
-- controllo in più a 00:01 (22:01 e 23:01 UTC: copre ora legale e solare; quello "sbagliato" non fa nulla),
-- oltre a quello ogni 10 minuti della 0054.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-assenze-discord-mezzanotte';
select cron.schedule('dsp-assenze-discord-mezzanotte', '1 22,23 * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/discord-bot'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$job$);

comment on column dsp.availability_settings.days_before is
  'Solo dopo una pausa (nessuna gara nelle 2 settimane prima): il messaggio parte alle 00:01 di questi giorni prima della prima gara della settimana';
comment on column dsp.availability_settings.post_hour is 'Non più usato (dalla 0055 il messaggio parte alle 00:01)';
