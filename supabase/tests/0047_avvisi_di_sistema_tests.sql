-- =====================================================================
-- TEST AVVISI DI SISTEMA SU DISCORD E PULIZIA DEL REGISTRO (migrazione 0047)
-- SOLO per il database di prova (scripts/test-db.sh): usa il finto pg_net che registra le
-- richieste senza inviarle. Sul database vero si verifica a parte, senza inviare nulla.
-- Alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  n int; ok boolean; ch uuid; q0 bigint; sent int;
begin
  -- 01 intervalli delle attività (come la pagina)
  r := r || ((case when dsp.cron_every_minutes('*/2 * * * *') = 2 and dsp.cron_every_minutes('*/10 * * * *') = 10
                    and dsp.cron_every_minutes('7 */3 * * *') = 180 and dsp.cron_every_minutes('17 5 * * *') = 1440
               then 'OK     ' else 'FALLITO' end) || ' 01 ogni quanto gira un''attività');

  -- 02 l'attività degli avvisi è programmata ogni 10 minuti
  select count(*) into n from cron.job where jobname = 'dsp-allarmi' and schedule = '*/10 * * * *';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 02 attività "dsp-allarmi" ogni 10 minuti');

  -- 03 nessuno dall'app può chiamare le funzioni degli avvisi né leggere il loro stato
  select not has_function_privilege('authenticated', 'dsp.system_alerts_tick()', 'execute')
     and not has_function_privilege('authenticated', 'dsp.system_alerts()', 'execute')
     and not has_table_privilege('authenticated', 'dsp.system_alert_state', 'select') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 avvisi e stato non accessibili dall''app');

  -- 04 l'argomento "system" si può dare a un canale
  insert into dsp.discord_channels (name, webhook_url, topics) values ('#zz-amministratori', 'https://discord.com/api/webhooks/1/zz', array['system']) returning id into ch;
  r := r || ((case when ch is not null then 'OK     ' else 'FALLITO' end) || ' 04 canale con argomento "Avvisi di sistema"');

  -- situazione rossa: rilascio fermo a metà da 2 ore
  insert into dsp.app_releases (version, storage_path, published, created_at) values ('99.0.0', 'x', false, now() - interval '2 hours');
  -- un evento vecchio di 40 giorni e uno di 10
  insert into dsp.system_events (source, level, message, at) values ('zz', 'info', 'ZZ vecchio', now() - interval '40 days'), ('zz', 'info', 'ZZ recente', now() - interval '10 days');

  select count(*) into n from dsp.system_alerts() where key = 'release' and message like '%99.0.0%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 05 il rilascio fermo a metà è una voce rossa');

  -- 06-09 primo giro: avviso nel canale, stato salvato, pulizia del registro
  select coalesce(max(id), 0) into q0 from net.http_request_queue;
  sent := dsp.system_alerts_tick();
  select count(*) into n from net.http_request_queue
   where id > q0 and url = 'https://discord.com/api/webhooks/1/zz' and body->>'content' like '%99.0.0%' and body->'allowed_mentions'->'parse' = '[]'::jsonb;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 avviso inviato al canale degli amministratori, senza menzioni');
  select count(*) into n from dsp.system_alert_state where key = 'release' and last_sent_at is not null;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 07 stato dell''avviso salvato');
  select count(*) into n from dsp.system_events where message in ('ZZ vecchio', 'ZZ recente');
  r := r || ((case when n = 1 and exists (select 1 from dsp.system_events where message = 'ZZ recente') then 'OK     ' else 'FALLITO' end) || ' 08 cancellati gli eventi oltre i 30 giorni, tenuti gli altri');
  select count(*) into n from dsp.system_events where source = 'avvisi' and message like 'Voce rossa:%99.0.0%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 09 la voce rossa è nel registro eventi');

  -- 10 secondo giro subito dopo: nessun nuovo avviso (massimo uno ogni 6 ore)
  select coalesce(max(id), 0) into q0 from net.http_request_queue;
  perform dsp.system_alerts_tick();
  select count(*) into n from net.http_request_queue where id > q0 and body->>'content' like '%99.0.0%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 nessun avviso ripetuto prima di 6 ore');

  -- 11 dopo 6 ore l'avviso si ripete
  update dsp.system_alert_state set last_sent_at = now() - interval '7 hours' where key = 'release';
  select coalesce(max(id), 0) into q0 from net.http_request_queue;
  perform dsp.system_alerts_tick();
  select count(*) into n from net.http_request_queue where id > q0 and body->>'content' like '%99.0.0%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 11 se resta rossa, l''avviso si ripete dopo 6 ore');

  -- 12-13 la versione viene pubblicata: messaggio "tornato a posto" e stato cancellato
  update dsp.app_releases set published = true, published_at = now() where version = '99.0.0';
  select coalesce(max(id), 0) into q0 from net.http_request_queue;
  perform dsp.system_alerts_tick();
  select count(*) into n from net.http_request_queue where id > q0 and body->>'content' like '%Tornato a posto%99.0.0%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 12 messaggio "tornato a posto"');
  select count(*) into n from dsp.system_alert_state where key = 'release';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 stato dell''avviso cancellato');

  -- 14 i canali senza l'argomento non ricevono avvisi
  update dsp.discord_channels set topics = array['standings'] where id = ch;
  update dsp.app_releases set published = false where version = '99.0.0';
  select coalesce(max(id), 0) into q0 from net.http_request_queue;
  perform dsp.system_alerts_tick();
  select count(*) into n from net.http_request_queue where id > q0;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 14 i canali senza "Avvisi di sistema" non ricevono nulla');

  raise exception E'\n=== RISULTATO TEST AVVISI DI SISTEMA (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
