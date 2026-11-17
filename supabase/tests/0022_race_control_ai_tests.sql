-- Test della migrazione 0022 (regolamenti + suggerimenti IA): nessun errore raise exception alla fine,
-- quindi i dati di prova restano. "Errore voluto" con l'elenco dei risultati, poi annullamento.
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid();
  d1 uuid; ev uuid; rep uuid; n int; ok boolean; len1 int; len2 int;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select e.driver_id into d1 from dsp.entries e where e.driver_id is not null and e.status = 'active' order by e.created_at limit 1;

  -- seme presente e non vuoto
  select length(content) into len1 from dsp.regulations where key = 'generale';
  select length(content) into len2 from dsp.regulations where key = 'campionati';
  r := r || ((case when coalesce(len1,0) > 500 and coalesce(len2,0) > 500 then 'OK     ' else 'FALLITO' end) || ' 01 i due regolamenti sono stati caricati con testo');

  -- un collaboratore senza permesso non vede i regolamenti
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set role = 'guest', active = true where id = g1;
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.regulations;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 02 senza permesso "regolamenti" non vede nulla');
  ok := false;
  begin update dsp.regulations set content = 'x' where key = 'generale'; exception when others then ok := true; end;
  if not ok then
    -- la RLS a volte lascia passare lo statement senza toccare righe: controlliamo che nulla sia cambiato
    select count(*) into n from dsp.regulations where key = 'generale' and content = 'x';
    ok := (n = 0);
  end if;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 senza permesso non puo'' modificare il regolamento');
  execute 'reset role';

  -- lo staff (admin) vede e puo'' aggiornare
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.regulations;
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 04 lo staff con permesso vede entrambi i regolamenti');
  update dsp.regulations set content = content || E'\nZZ nota di prova' where key = 'generale';
  select count(*) into n from dsp.regulations where key = 'generale' and updated_by = a1 and content like '%ZZ nota di prova%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 05 modificando si registra da solo chi ha aggiornato');
  execute 'reset role';

  -- suggerimenti IA: solo la funzione server (service_role) li inserisce; qui si usa il ruolo di sistema del test
  insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
  select season_id, category_id, 'ZZ IA race control', 'race', (now() at time zone 'Europe/Rome')::date - 1, '22:15', 'completed', 98
  from dsp.entries where driver_id = d1 and status = 'active' limit 1
  returning id into ev;
  insert into dsp.incident_reports (event_id, involved_driver_ids, description)
  values (ev, array[d1], 'ZZ contatto in curva 3') returning id into rep;
  insert into dsp.race_control_ai_suggestions (report_id, driver_id, model, proposal)
  values (rep, d1, 'claude-test', '{"analisi":"prova","esito":"sanzione"}'::jsonb);

  -- lo staff (admin) con permesso penalties.create vede il suggerimento salvato
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.race_control_ai_suggestions where report_id = rep;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 lo staff con permesso vede il suggerimento salvato');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.race_control_ai_suggestions where report_id = rep;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 senza permesso "penalties.create" non vede i suggerimenti');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST REGOLAMENTI E SUGGERIMENTI IA (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
