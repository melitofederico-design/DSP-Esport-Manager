-- =====================================================================
-- TEST SALUTE DEL SISTEMA (migrazione 0045)
-- Da eseguire nel SQL Editor DOPO la migrazione 0045.
-- Alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); h jsonb; ok boolean; t text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;

  -- 01 un collaboratore (anche con tutti i permessi di Registro operazioni) non la vede
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"audit","action":"view"},{"module":"standings","action":"view"}]'::jsonb, 'test');
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.system_health(); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 un collaboratore non amministratore non vede la salute del sistema');
  execute 'reset role';

  -- 02 chi non ha fatto l'accesso non può nemmeno chiamarla
  select not has_function_privilege('anon', 'dsp.system_health()', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 chiusa a chi non ha fatto l''accesso');

  -- dati finti: un'attività con un giro riuscito e uno fallito, una risposta 500, una pubblicazione Discord fallita
  insert into cron.job (jobname, schedule, command) values ('dsp-zz-test', '*/5 * * * *', 'select 1')
  on conflict (jobname) do nothing;
  insert into cron.job_run_details (jobid, status, return_message, start_time, end_time)
  select jobid, 'succeeded', '1 row', now() - interval '20 minutes', now() - interval '20 minutes' from cron.job where jobname = 'dsp-zz-test';
  insert into cron.job_run_details (jobid, status, return_message, start_time, end_time)
  select jobid, 'failed', 'ERROR: prova', now() - interval '5 minutes', now() - interval '5 minutes' from cron.job where jobname = 'dsp-zz-test';
  insert into net._http_response (id, status_code, content, timed_out, created) values (999999, 500, 'errore di prova', false, now() - interval '10 minutes');

  -- 03-09 l'amministratore riceve il pacchetto completo
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  h := dsp.system_health();
  execute 'reset role';
  select h ?& array['checked_at','jobs','http','ai','discord','space','quality','requests'] into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 l''amministratore riceve tutte le voci');
  select (j->>'last_status') = 'failed' and (j->>'failed_24h')::int = 1 and (j->>'runs_24h')::int = 2 and j->>'last_ok' is not null into ok
    from jsonb_array_elements(h->'jobs') j where j->>'name' = 'dsp-zz-test';
  r := r || ((case when coalesce(ok, false) then 'OK     ' else 'FALLITO' end) || ' 04 attività: ultimo giro fallito, 2 giri e 1 errore nelle 24 ore, ultimo riuscito presente');
  select (h->'http'->>'errors_24h')::int >= 1 and (h->'http'->'last_error'->>'status')::int = 500 into ok;
  r := r || ((case when coalesce(ok, false) then 'OK     ' else 'FALLITO' end) || ' 05 chiamate: errore 500 contato e mostrato');
  select (h->'space'->>'db_bytes')::bigint > 0 into ok;
  r := r || ((case when coalesce(ok, false) then 'OK     ' else 'FALLITO' end) || ' 06 spazio: dimensione del database');
  select (h->'quality'->>'warnings') is not null and (h->'requests'->>'pending') is not null into ok;
  r := r || ((case when coalesce(ok, false) then 'OK     ' else 'FALLITO' end) || ' 07 qualità dati e richieste in attesa');
  select not exists (select 1 from jsonb_array_elements(h->'jobs') j where j->>'name' not like 'dsp-%') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 solo le attività di DSP');
  -- nessun dato personale: niente email, nickname o testi
  t := h::text;
  select t !~* '@|nickname|description' and not exists (
           select 1 from jsonb_path_query(h, 'strict $.**') v where jsonb_typeof(v) = 'string' and length(v #>> '{}') > 300) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 09 nessuna email né testo lungo nel pacchetto');

  raise exception E'\n=== RISULTATO TEST SALUTE DEL SISTEMA (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
