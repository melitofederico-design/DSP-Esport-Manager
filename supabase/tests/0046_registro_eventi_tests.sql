-- =====================================================================
-- TEST REGISTRO EVENTI DI SISTEMA (migrazione 0046)
-- Da eseguire nel SQL Editor DOPO la migrazione 0046.
-- Alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); h jsonb; n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;

  -- 01 le funzioni server (service_role) scrivono nel registro
  execute 'set local role service_role';
  insert into dsp.system_events (source, level, message) values
    ('race-control-ai', 'warning', 'ZZ risposta dalla riserva'),
    ('race-control-ai', 'error', 'ZZ nessuna risposta dall''IA'),
    ('aggiornamenti', 'info', 'ZZ versione pubblicata');
  get diagnostics n = row_count;
  execute 'reset role';
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 01 le funzioni server scrivono nel registro');

  -- 02-03 regole sui valori
  ok := false;
  begin insert into dsp.system_events (source, level, message) values ('ZZ Fonte!', 'info', 'x'); exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 la fonte deve essere un nome tecnico');
  ok := false;
  begin insert into dsp.system_events (source, level, message) values ('zz', 'info', repeat('x', 501)); exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 messaggi al massimo di 500 caratteri');

  -- 04-06 un collaboratore non lo legge e non ci scrive
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"audit","action":"view"}]'::jsonb, 'test');
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.system_events where message like 'ZZ%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 04 un collaboratore non legge il registro');
  ok := false;
  begin insert into dsp.system_events (source, level, message) values ('zz', 'error', 'ZZ finto'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 dall''app non si scrive nel registro');
  execute 'reset role';

  -- 06-08 l'amministratore lo legge (ma non lo cancella) e lo trova nella salute del sistema
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.system_events where message like 'ZZ%';
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 06 l''amministratore legge il registro');
  ok := false;
  begin delete from dsp.system_events where message like 'ZZ%'; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 nemmeno l''amministratore lo cancella dall''app');
  h := dsp.system_health();
  execute 'reset role';
  select (h->'ai'->>'errors_7d')::int >= 1 and h->'ai'->>'last_error' like 'ZZ%'
     and (h->'events'->>'errors_24h')::int >= 1 and (h->'events'->>'warnings_24h')::int >= 1
     and exists (select 1 from jsonb_array_elements(h->'events'->'recent') e where e->>'message' = 'ZZ versione pubblicata' and e->>'source' = 'aggiornamenti')
    into ok;
  r := r || ((case when coalesce(ok, false) then 'OK     ' else 'FALLITO' end) || ' 08 la salute del sistema mostra errori dell''IA e ultimi eventi');

  raise exception E'\n=== RISULTATO TEST REGISTRO EVENTI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
