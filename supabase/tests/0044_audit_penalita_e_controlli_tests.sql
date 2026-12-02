-- =====================================================================
-- TEST PENALITÀ PER CATEGORIA E NUOVI CONTROLLI (migrazione 0044)
-- Da eseguire nel SQL Editor DOPO la migrazione 0044.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid();
  ca1 uuid; ca2 uuid; se uuid; ev1 uuid; ev2 uuid; ev3 uuid; s1 uuid; s2 uuid;
  d1 uuid; d2 uuid; d3 uuid; d4 uuid; r1 uuid; r2 uuid; adj2 uuid;
  n int; ok boolean; t text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select id into ca1 from dsp.categories order by sort_order limit 1;
  select id into ca2 from dsp.categories where id <> ca1 order by sort_order limit 1;
  select id into se from dsp.seasons order by created_at limit 1;
  select id into d1 from dsp.drivers order by nickname limit 1;
  select id into d2 from dsp.drivers where id <> d1 order by nickname limit 1;
  select id into d3 from dsp.drivers where id not in (d1, d2) order by nickname limit 1;
  select id into d4 from dsp.drivers where id not in (d1, d2, d3) order by nickname limit 1;

  -- una gara per categoria con un risultato e una penalità ciascuna
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca1, 'ZZ Test Cat1', 'race', current_date, 'scheduled', 97) returning id into ev1;
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca2, 'ZZ Test Cat2', 'race', current_date, 'scheduled', 97) returning id into ev2;
  insert into dsp.sessions (event_id, kind) values (ev1, 'race') returning id into s1;
  insert into dsp.sessions (event_id, kind) values (ev2, 'race') returning id into s2;
  insert into dsp.results (session_id, finish_order, driver_id, status, gap_text, gap_ms) values (s1, 1, d1, 'classified', '45:00,000', 0) returning id into r1;
  insert into dsp.results (session_id, finish_order, driver_id, status, gap_text, gap_ms) values (s2, 1, d1, 'classified', '45:00,000', 0) returning id into r2;
  insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r1, 'time_penalty', 5, 'ZZ');
  insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r2, 'time_penalty', 5, 'ZZ') returning id into adj2;

  -- 01 la categoria di un risultato
  r := r || ((case when dsp.result_category(r1) = ca1 and dsp.result_category(r2) = ca2 then 'OK     ' else 'FALLITO' end) || ' 01 result_category ricava la categoria del risultato');

  -- giudice con tutti i permessi Penalità, limitato alla prima categoria
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"penalties","action":"view"},{"module":"penalties","action":"create"},{"module":"penalties","action":"update"},{"module":"penalties","action":"delete"}]'::jsonb, 'test');
  perform dsp.admin_set_judge_categories(a1, g1, jsonb_build_array(ca1), 'test');
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';

  select count(*) into n from dsp.result_adjustments where result_id in (r1, r2);
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 02 il giudice limitato vede solo le penalità della sua categoria');
  ok := true;
  begin insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r1, 'time_penalty', 3, 'ZZ ok'); exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 ...e può aggiungerne nella sua categoria');
  ok := false;
  begin insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r2, 'time_penalty', 30, 'ZZ intruso'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 non può aggiungere penalità ai risultati di un''altra categoria');
  update dsp.result_adjustments set seconds = 99 where id = adj2;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 05 non può modificare le penalità di un''altra categoria');
  delete from dsp.result_adjustments where id = adj2;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 06 non può cancellare le penalità di un''altra categoria');
  execute 'reset role';
  select seconds into n from dsp.result_adjustments where id = adj2;
  r := r || ((case when n = 5 then 'OK     ' else 'FALLITO' end) || ' 07 la penalità dell''altra categoria è rimasta com''era');

  -- 08 senza limiti di categoria vede tutto
  perform dsp.admin_set_judge_categories(a1, g1, '[]'::jsonb, 'test');
  execute 'set local role authenticated';
  select count(*) into n from dsp.result_adjustments where result_id in (r1, r2);
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 08 senza limiti di categoria vede tutte le penalità');
  execute 'reset role';

  -- 09 tempi
  r := r || ((case when dsp.time_text_ms('39:39,030') = 2379030 and dsp.time_text_ms('+1:05,868') = 65868
                    and dsp.time_text_ms('1:02:33,511') = 3753511 and dsp.time_text_ms('+2,358') is null
                    and dsp.time_text_ms('DNF') is null and dsp.time_text_ms('45:00,5') = 2700500
               then 'OK     ' else 'FALLITO' end) || ' 09 time_text_ms legge i tempi di gara');

  -- dati per i controlli: gara con vincitore troppo veloce, distacco oltre la gara, distacco fuori ordine,
  -- punti PNG impossibili; una gara passata ancora "In programma" e una "Disputata" senza risultati
  update dsp.results set gap_text = '2:54,900' where id = r1;
  insert into dsp.results (session_id, finish_order, driver_id, status, gap_text, gap_ms, png_points) values
    (s1, 2, d2, 'classified', '+1:00,000', 60000, 17),
    (s1, 3, d3, 'classified', '+41:14,470', 2474470, 25),
    (s1, 4, d4, 'classified', '+30,000', 30000, 12);
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca1, 'ZZ Passata', 'race', current_date - 10, 'scheduled', 95);
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca1, 'ZZ Vuota', 'race', current_date - 10, 'completed', 96) returning id into ev3;

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'winner_time_short' and detail like '%ZZ Test Cat1%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 10 segnala il tempo del vincitore troppo breve');
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'gap_over_race' and detail like '%ZZ Test Cat1%' and detail like '%41:14,470%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 11 segnala il distacco più lungo della gara');
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'gap_order' and detail like '%ZZ Test Cat1%' and detail like '%+30,000%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 12 segnala il distacco più piccolo di chi è davanti');
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'gap_order' and detail like '%ZZ Test Cat1%' and detail like '%+41:14%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 ...ma non chi ha un distacco più grande (in ordine)');
  select string_agg(detail, ' | ') into t from dsp.data_consistency_checks() where check_key = 'png_points' and detail like '%ZZ Test Cat1%';
  r := r || ((case when t like '%punti nel PNG 17%' and t not like '%punti nel PNG 25%' then 'OK     ' else 'FALLITO' end)
             || ' 14 punti PNG: segnala 17 per il 2° (possibile ma diverso), ignora 25 per il 3° (impossibile: errore di lettura)' || coalesce(' [' || t || ']', ''));
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'event_past_scheduled' and detail like '%ZZ Passata%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 15 segnala la gara passata ancora "In programma"');
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'event_past_scheduled' and detail like '%ZZ Test Cat1%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 16 ...ma non quella di oggi');
  select count(*) into n from dsp.data_consistency_checks() where check_key = 'completed_no_results' and detail like '%ZZ Vuota%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 17 segnala la gara "Disputata" senza risultato');
  execute 'reset role';

  -- 18 chi non vede le classifiche non riceve i controlli
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.data_consistency_checks();
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 18 senza "Classifiche → Vedi" nessun controllo');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST PENALITÀ PER CATEGORIA E CONTROLLI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
