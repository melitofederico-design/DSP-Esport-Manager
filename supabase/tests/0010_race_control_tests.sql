-- =====================================================================
-- TEST FASE 4 - Race Control, decisioni, patente a punti, warning, reprimende
-- Da eseguire DOPO la migrazione 0010. Usa solo dati finti e alla fine
-- ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid();
  gm uuid; ch uuid; se uuid; ca uuid; ev uuid; ev2 uuid; s1 uuid; s2 uuid; ta uuid; tb uuid;
  d uuid[] := '{}'; x uuid; i int; n int; v int; ok boolean; t text;
  rep uuid; dec1 uuid; dec2 uuid; w1 uuid;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  if a1 is null then
    a1 := gen_random_uuid();
    insert into auth.users (id, aud, role, email) values (a1, 'authenticated', 'authenticated', a1::text || '@test.local');
    update dsp.profiles set role = 'admin', active = true where id = a1;
  end if;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1,
    '[{"module":"race_control","action":"view"},{"module":"race_control","action":"create"}]'::jsonb, 'test');

  -- ====== come AMMINISTRATORE ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';

  insert into dsp.games (code, name) values ('zz-test', 'Gioco test') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'Camp test') returning id into ch;
  insert into dsp.seasons (championship_id, name) values (ch, 'S test') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'X1', 'Cat X1') returning id into ca;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team A') returning id into ta;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team B') returning id into tb;
  for i in 1..4 loop
    insert into dsp.drivers (nickname, licence_points) values ('ZZ_R' || i, null) returning id into x;
    d := d || x;
  end loop;
  insert into dsp.entries (season_id, category_id, driver_id, team_id) values
    (se, ca, d[1], ta), (se, ca, d[2], ta), (se, ca, d[3], tb), (se, ca, d[4], tb);
  insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, fastest_lap_points, fastest_lap_top_n)
    values (se, 'race', array[25,18,15,12,10,8,6,4,2,1], 0, 0, 10);
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'GP test', current_date, 5) returning id into ev;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'GP test 2', current_date + 7, 6) returning id into ev2;
  insert into dsp.sessions (event_id, kind) values (ev, 'race') returning id into s1;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, gap_ms) values
    (s1, 1, d[1], ta, 0), (s1, 2, d[2], ta, 1000), (s1, 3, d[3], tb, 2000), (s1, 4, d[4], tb, 30000);

  -- patente iniziale: modificare il campo in anagrafica crea il saldo
  update dsp.drivers set licence_points = 5 where id = any(d);
  select count(*) into n from dsp.licence_movements where driver_id = any(d) and kind = 'opening';
  select licence_points into v from dsp.drivers where id = d[1];
  r := r || ((case when n = 4 and v = 5 then 'OK     ' else 'FALLITO' end) || ' 01 impostare i punti patente in anagrafica crea il saldo iniziale (' || n || ' piloti, ' || v || ' punti)');

  -- segnalazione con codice automatico
  insert into dsp.incident_reports (event_id, reporter_driver_id, involved_driver_ids, lap, corner, description)
    values (ev, d[2], array[d[1]], '3', '1', 'Tamponamento in curva 1') returning id, code into rep, t;
  r := r || ((case when t = 'X1-R5-001' then 'OK     ' else 'FALLITO' end) || ' 02 la segnalazione riceve il codice automatico (' || coalesce(t, '-') || ')');
  insert into dsp.report_defenses (report_id, driver_id, text) values (rep, d[1], 'Mi ha frenato davanti');
  select count(*) into n from dsp.report_defenses where report_id = rep;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 03 la difesa del pilota segnalato viene collegata alla segnalazione');

  -- decisione: +5 secondi e 1 punto patente al vincitore
  insert into dsp.decisions (report_id, event_id, target_session_id, driver_id, time_penalty_seconds, licence_points, reason)
    values (rep, ev, s1, d[1], 5, 1, 'test') returning id into dec1;
  select string_agg(c.final_position::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  select licence_points into v from dsp.drivers where id = d[1];
  r := r || ((case when t = '3,1,2,4' and v = 4 then 'OK     ' else 'FALLITO' end) || ' 04 +5 secondi e -1 punto patente: il vincitore scende 3° e ha 4 punti (' || t || ', ' || v || ' punti)');

  update dsp.decisions set status = 'cancelled' where id = dec1;
  select string_agg(c.final_position::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  select licence_points into v from dsp.drivers where id = d[1];
  r := r || ((case when t = '1,2,3,4' and v = 5 then 'OK     ' else 'FALLITO' end) || ' 05 decisione annullata: risultato e patente tornano come prima (' || t || ', ' || v || ' punti)');

  -- posizioni di penalità dopo i secondi
  insert into dsp.decisions (event_id, target_session_id, driver_id, position_penalty, reason) values (ev, s1, d[1], 2, 'test') returning id into dec2;
  select string_agg(c.final_position::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  r := r || ((case when t = '3,1,2,4' then 'OK     ' else 'FALLITO' end) || ' 06 2 posizioni di penalità: dal 1° al 3° (' || t || ')');
  update dsp.decisions set status = 'cancelled' where id = dec2;

  -- warning: 2 = -1 punto patente
  insert into dsp.decisions (event_id, driver_id, warning, reason) values (ev, d[2], true, 'w1') returning id into w1;
  select licence_points into v from dsp.drivers where id = d[2];
  r := r || ((case when v = 5 then 'OK     ' else 'FALLITO' end) || ' 07 un solo warning non toglie punti (' || v || ')');
  insert into dsp.decisions (event_id, driver_id, warning, reason) values (ev, d[2], true, 'w2');
  select licence_points into v from dsp.drivers where id = d[2];
  r := r || ((case when v = 4 then 'OK     ' else 'FALLITO' end) || ' 08 al 2° warning -1 punto patente (' || v || ')');
  insert into dsp.decisions (event_id, driver_id, warning, reason) values (ev2, d[2], true, 'w3');
  select licence_points into v from dsp.drivers where id = d[2];
  r := r || ((case when v = 4 then 'OK     ' else 'FALLITO' end) || ' 09 il 3° warning non toglie altro (' || v || ')');
  update dsp.decisions set status = 'cancelled' where id = w1;
  select licence_points into v from dsp.drivers where id = d[2];
  r := r || ((case when v = 4 then 'OK     ' else 'FALLITO' end) || ' 10 annullando un warning su 3 ne restano 2: resta -1 (' || v || ')');

  -- patente a zero: sospensione per il GP successivo; si riparte da 2 (da 3 dopo la migrazione 0072, Tabella penalità 1.3)
  insert into dsp.decisions (event_id, driver_id, licence_points, reason) values (ev, d[3], 6, 'grave');
  select o.balance, o.resets into v, n from dsp.licence_overview(se) o where o.driver_id = d[3];
  r := r || ((case when n = 1 and v = case when position('b := 3' in pg_get_functiondef('dsp.licence_state(uuid)'::regprocedure)) > 0 then 3 else 2 end
                  then 'OK     ' else 'FALLITO' end) || ' 11 patente azzerata: ripartenza e 1 azzeramento (' || v || ' punti)');

  -- massimo 8
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason) values (d[4], se, 10, 'recharge', 'test');
  select licence_points into v from dsp.drivers where id = d[4];
  r := r || ((case when v = 8 then 'OK     ' else 'FALLITO' end) || ' 12 la patente non supera 8 punti (' || v || ')');

  -- rettifica manuale
  update dsp.drivers set licence_points = 3 where id = d[4];
  select count(*) into n from dsp.licence_movements where driver_id = d[4] and kind = 'manual';
  select licence_points into v from dsp.drivers where id = d[4];
  r := r || ((case when n = 1 and v = 3 then 'OK     ' else 'FALLITO' end) || ' 13 cambiare a mano i punti crea una rettifica (' || v || ' punti)');

  -- reprimende: 2 = partenza dall'ultima posizione
  insert into dsp.decisions (event_id, driver_id, reprimand, reason) values (ev, d[4], true, 'r1'), (ev2, d[4], true, 'r2');
  select o.back_of_grid, o.reprimands_pending into v, n from dsp.licence_overview(se) o where o.driver_id = d[4];
  r := r || ((case when v = 1 and n = 0 then 'OK     ' else 'FALLITO' end) || ' 14 2 reprimende = 1 partenza dall''ultima posizione, conteggio ripartito');

  -- punti tolti dalla classifica piloti
  insert into dsp.decisions (event_id, driver_id, standings_points, reason) values (ev, d[1], -10, 'assenze');
  select s.points into v from dsp.driver_standings(se, ca) s where s.driver_id = d[1];
  r := r || ((case when v = 15 then 'OK     ' else 'FALLITO' end) || ' 15 -10 punti in classifica piloti (25 - 10 = ' || coalesce(v::text, '-') || ')');

  -- decisione registrata prima che il risultato venga caricato
  insert into dsp.sessions (event_id, kind) values (ev2, 'race') returning id into s2;
  insert into dsp.decisions (event_id, target_session_id, driver_id, disqualified, reason) values (ev2, s2, d[1], true, 'prima del risultato');
  insert into dsp.results (session_id, finish_order, driver_id, team_id, gap_ms) values (s2, 1, d[1], ta, 0), (s2, 2, d[2], ta, 1000);
  select string_agg(c.status, ',' order by c.finish_order) into t from dsp.session_classification(s2) c;
  r := r || ((case when t = 'dsq,classified' then 'OK     ' else 'FALLITO' end) || ' 16 una decisione presa prima del caricamento si applica al risultato (' || coalesce(t, '-') || ')');
  execute 'reset role';

  -- ====== Collaboratore: solo Race Control vedi/crea ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.incident_reports where id = rep;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 17 il collaboratore Race Control vede le segnalazioni');
  ok := true;
  begin insert into dsp.incident_reports (event_id, description) values (ev, 'nuova'); exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 18 ...e può inserirne di nuove');
  ok := false;
  begin insert into dsp.decisions (event_id, driver_id, warning) values (ev, d[1], true); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 19 senza permesso Penalità non registra decisioni');
  select count(*) into n from dsp.licence_overview(se);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 20 senza permesso Patenti non vede le patenti');
  ok := false;
  begin insert into dsp.licence_movements (driver_id, delta, kind) values (d[1], 3, 'manual'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 21 senza permesso Patenti non modifica i punti');
  execute 'reset role';

  r := r || ('INFO    saldi patente reali: ' || (select count(*) from dsp.licence_movements where kind = 'opening' and not (driver_id = any(d)))
             || ', reprimende importate: ' || (select count(*) from dsp.decisions where reprimand and season_id <> se));

  raise exception E'\n=== RISULTATO TEST FASE 4 (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
