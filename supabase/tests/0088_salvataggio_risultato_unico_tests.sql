-- Test 0088: salvataggio del risultato in un colpo solo. Dati finti, termina con un errore voluto che annulla tutto.
do $$
declare
  r text[] := '{}'; a1 uuid; gm uuid; ch uuid; se uuid; ca uuid; ev uuid; s uuid; d uuid[] := '{}'; x uuid; i int; n int;
  v bigint; v2 bigint; r1 uuid; r2 uuid; t text; righe jsonb;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  insert into dsp.games (code, name) values ('zz-test', 'Gioco test') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'Camp test') returning id into ch;
  insert into dsp.seasons (championship_id, name) values (ch, 'S test') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'X1', 'Cat X1') returning id into ca;
  for i in 1..4 loop
    insert into dsp.drivers (nickname) values ('ZZ_P' || i) returning id into x; d := d || x;
  end loop;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'GP 1', date '2026-01-05', 1) returning id into ev;
  insert into dsp.sessions (event_id, kind) values (ev, 'race') returning id, version into s, v;

  righe := jsonb_build_array(
    jsonb_build_object('finish_order', 1, 'driver_id', d[1], 'role', 'official', 'status', 'classified', 'gap_ms', 0, 'laps_behind', 0, 'gap_text', '30:00.000', 'grid', 2, 'pits', 1),
    jsonb_build_object('finish_order', 2, 'driver_id', d[2], 'role', 'official', 'status', 'classified', 'gap_ms', 1500, 'laps_behind', 0, 'gap_text', '+1.500'),
    jsonb_build_object('finish_order', 3, 'driver_id', d[3], 'role', 'official', 'status', 'dnp', 'laps_behind', 0));
  v2 := dsp.save_result(s, v, jsonb_build_object('winner_time', '30:00.000', 'total_laps', 20), righe);
  select string_agg(finish_order || case when driver_id = d[finish_order] then 'ok' else 'no' end, ' ' order by finish_order) into t from dsp.results where session_id = s;
  r := r || ((case when t = '1ok 2ok 3ok' and v2 > v and (select total_laps = 20 and winner_time = '30:00.000' from dsp.sessions where id = s) then 'OK     ' else 'FALLITO' end) || ' 1 risultato nuovo salvato con i dati della gara (' || coalesce(t, '-') || ')');

  -- scambio dei piloti sulle due righe: ognuno conserva la sua riga (e la penalità resta al suo pilota)
  select id into r1 from dsp.results where session_id = s and driver_id = d[1];
  select id into r2 from dsp.results where session_id = s and driver_id = d[2];
  insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r1, 'time_penalty', 5, 'prova');
  select version into v from dsp.sessions where id = s;
  righe := jsonb_build_array(
    jsonb_build_object('id', r1, 'finish_order', 1, 'driver_id', d[2], 'role', 'official', 'status', 'classified', 'gap_ms', 0, 'laps_behind', 0),
    jsonb_build_object('id', r2, 'finish_order', 2, 'driver_id', d[1], 'role', 'official', 'status', 'classified', 'gap_ms', 900, 'laps_behind', 0));
  perform dsp.save_result(s, v, '{}', righe);
  select count(*) into n from dsp.results where (id = r1 and driver_id = d[1] and finish_order = 2) or (id = r2 and driver_id = d[2] and finish_order = 1);
  r := r || ((case when n = 2 and exists (select 1 from dsp.result_adjustments where result_id = r1) then 'OK     ' else 'FALLITO' end) || ' 2 due piloti scambiati: nessun errore, penalità al suo pilota');
  r := r || ((case when (select count(*) from dsp.results where session_id = s) = 2 then 'OK     ' else 'FALLITO' end) || ' 3 la riga tolta è cancellata');

  -- pilota sbagliato corretto con uno che non c'era: la riga e la penalità restano
  select version into v from dsp.sessions where id = s;
  perform dsp.save_result(s, v, '{}', jsonb_build_array(
    jsonb_build_object('id', r2, 'finish_order', 1, 'driver_id', d[2], 'role', 'official', 'status', 'classified', 'gap_ms', 0, 'laps_behind', 0),
    jsonb_build_object('id', r1, 'finish_order', 2, 'driver_id', d[4], 'role', 'substitute', 'status', 'classified', 'gap_ms', 900, 'laps_behind', 0)));
  r := r || ((case when (select driver_id = d[4] from dsp.results where id = r1) then 'OK     ' else 'FALLITO' end) || ' 4 pilota corretto a mano: stessa riga');

  -- errore a metà: non cambia niente, nemmeno i dati della gara
  select version into v from dsp.sessions where id = s;
  begin
    perform dsp.save_result(s, v, '{"notes":"non deve restare"}', jsonb_build_array(
      jsonb_build_object('finish_order', 1, 'driver_id', d[3], 'role', 'official', 'status', 'inventato', 'laps_behind', 0)));
    r := r || 'FALLITO 5 riga non valida accettata'::text;
  exception when check_violation then
    r := r || ((case when (select version = v and notes is null from dsp.sessions where id = s) and (select count(*) from dsp.results where session_id = s) = 2 then 'OK     ' else 'FALLITO' end) || ' 5 errore a metà: resta tutto com''era e si può riprovare');
  end;
  begin
    perform dsp.save_result(s, v - 1, '{}', '[]'); r := r || 'FALLITO 6 versione vecchia accettata'::text;
  exception when raise_exception then r := r || ((case when sqlerrm like '%altro utente%' then 'OK     ' else 'FALLITO' end) || ' 6 modificato da un altro utente: avviso'); end;
  begin
    perform dsp.save_result(s, v, '{}', jsonb_build_array(jsonb_build_object('driver_id', d[1]), jsonb_build_object('driver_id', d[1])));
    r := r || 'FALLITO 7 pilota doppio accettato'::text;
  exception when raise_exception then r := r || ((case when sqlerrm like '%due volte%' then 'OK     ' else 'FALLITO' end) || ' 7 stesso pilota due volte: avviso'); end;

  -- account senza permessi (inesistente): non salva e non vede Twitch
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  begin
    perform dsp.save_result(s, v, '{}', '[]'); r := r || 'FALLITO 8 salvataggio senza permesso'::text;
  exception when raise_exception then r := r || 'OK      8 senza permesso non si salva'::text; end;
  r := r || ((case when not exists (select 1 from dsp.twitch_settings) and not exists (select 1 from dsp.twitch_status) then 'OK     ' else 'FALLITO' end) || ' 9 account non attivo: niente dati Twitch');
  execute 'reset role';
  r := r || ((case when not has_function_privilege('anon', 'dsp.save_result(uuid, bigint, jsonb, jsonb)', 'execute') then 'OK     ' else 'FALLITO' end) || ' 10 chiusa a chi non ha fatto l''accesso');
  raise exception E'\n=== RISULTATO TEST SALVATAGGIO RISULTATO (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
