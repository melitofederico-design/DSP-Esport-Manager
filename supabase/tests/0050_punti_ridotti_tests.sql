-- =====================================================================
-- TEST PUNTI RIDOTTI 50% / 75% (migrazione 0050)
-- Da eseguire nel SQL Editor DOPO la migrazione 0050.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gm uuid; ch uuid; se uuid; ca uuid; ta uuid; tb uuid; ev1 uuid; ev2 uuid; s1 uuid; s2 uuid;
  d1 uuid; d2 uuid; ok boolean; v numeric; res1 uuid;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);

  insert into dsp.games (code, name) values ('zz-pr', 'Gioco punti ridotti') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ PR') returning id into ch;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ PR S1', date '2026-01-01') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'ZZP', 'Cat ZZP') returning id into ca;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ PR Uno') returning id into ta;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ PR Due') returning id into tb;
  insert into dsp.drivers (nickname) values ('ZZ_PR1') returning id into d1;
  insert into dsp.drivers (nickname) values ('ZZ_PR2') returning id into d2;
  insert into dsp.entries (season_id, category_id, driver_id, team_id, role) values (se, ca, d1, ta, 'official'), (se, ca, d2, tb, 'official');
  insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, fastest_lap_points, fastest_lap_top_n)
    values (se, 'race', array[25,18,15,12,10,8,6,4,2,1], 1, 1, 10);
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ PR1', date '2026-03-01', 1) returning id into ev1;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ PR2', date '2026-03-08', 2) returning id into ev2;
  insert into dsp.sessions (event_id, kind, pole_driver_id, fastest_lap_driver_id) values (ev1, 'race', d1, d2) returning id into s1;
  insert into dsp.sessions (event_id, kind, pole_driver_id) values (ev2, 'race', d2) returning id into s2;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, role, status, png_points) values
    (s1, 1, d1, ta, 'official', 'classified', 26), (s1, 2, d2, tb, 'official', 'classified', 19),
    (s2, 1, d1, ta, 'official', 'classified', null), (s2, 2, d2, tb, 'official', 'classified', null);
  select id into res1 from dsp.results where session_id = s1 and driver_id = d1;
  update dsp.sessions set status = 'official' where id in (s1, s2);

  -- 1 senza fattore i punti restano interi e uguali a prima
  select points into v from dsp.calc_session(s1) where driver_id = d1;
  r := r || ((case when v = 26 then 'OK     ' else 'FALLITO' end) || ' 1 punti pieni invariati (25 + pole = 26): ' || v);

  -- 2-3 al 75%: 25 × 0,75 + 1 × 0,75 = 19,5; 18 × 0,75 + giro veloce 0,75 = 14,25
  update dsp.sessions set points_factor = 0.75 where id = s1;
  select points into v from dsp.calc_session(s1) where driver_id = d1;
  r := r || ((case when v = 19.5 then 'OK     ' else 'FALLITO' end) || ' 2 al 75% con pole: 19,5 → ' || v);
  select points into v from dsp.calc_session(s1) where driver_id = d2;
  r := r || ((case when v = 14.25 then 'OK     ' else 'FALLITO' end) || ' 3 al 75% con giro veloce: 14,25 → ' || v);

  -- 4 al 50%: 25 / 2 = 12,5 (pole al secondo, che prende 9 + 0,5)
  update dsp.sessions set points_factor = 0.5 where id = s2;
  select points into v from dsp.calc_session(s2) where driver_id = d1;
  r := r || ((case when v = 12.5 then 'OK     ' else 'FALLITO' end) || ' 4 al 50%: 12,5 → ' || v);

  -- 5 i punti dei giudici non si riducono
  insert into dsp.result_adjustments (result_id, kind, points, reason) values (res1, 'points', -2, 'ZZ test');
  select points into v from dsp.calc_session(s1) where driver_id = d1;
  r := r || ((case when v = 17.5 then 'OK     ' else 'FALLITO' end) || ' 5 i punti tolti dai giudici restano interi: 19,5 − 2 = 17,5 → ' || v);
  delete from dsp.result_adjustments where result_id = res1;

  -- 6 classifica piloti con i decimali: d1 19,5 + 12,5 = 32; d2 14,25 + 9,5 = 23,75
  select points into v from dsp.driver_standings(se, ca) where driver_id = d2;
  r := r || ((case when v = 23.75 then 'OK     ' else 'FALLITO' end) || ' 6 classifica piloti con i decimali: 23,75 → ' || v);
  select points into v from dsp.driver_standings(se, ca) where driver_id = d1;
  ok := v = 32 and (select rank_position from dsp.driver_standings(se, ca) where driver_id = d1) = 1;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 7 ordine della classifica corretto');

  -- 8 classifica team
  select points into v from dsp.team_standings(se, ca) where team_id = tb;
  r := r || ((case when v = 23.75 then 'OK     ' else 'FALLITO' end) || ' 8 classifica team con i decimali → ' || v);

  -- 9 griglia, statistiche e carriera
  ok := (select sum(points) from dsp.standings_grid(se, ca) where driver_id = d2) = 23.75
    and (select points from dsp.driver_season_stats(se, ca) where driver_id = d2) = 23.75
    and (select sum(points) from dsp.driver_round_points(se, ca) where driver_id = d2) = 23.75
    and (dsp.driver_career(d2) -> 'totals' ->> 'points')::numeric = 23.75
    and (select points from dsp.career_totals('ZZP') where driver_id = d2) = 23.75;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 9 griglia, statistiche, carriera con i decimali');

  -- 10 il controllo "punti diversi dal PNG" salta le gare a punti ridotti
  ok := not exists (select 1 from dsp.data_consistency_checks() where check_key = 'png_points' and detail like 'ZZP %');
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 nessun falso avviso sui punti del PNG');

  -- 11 fattore fuori misura rifiutato
  ok := false;
  begin update dsp.sessions set points_factor = 1.5 where id = s1; exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 fattore maggiore di 1 rifiutato');

  -- 12 permessi come prima
  ok := not has_function_privilege('anon', 'dsp.driver_standings(uuid, uuid)', 'execute')
    and has_function_privilege('authenticated', 'dsp.driver_standings(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'dsp.calc_session(uuid)', 'execute');
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 12 permessi delle funzioni invariati');

  raise exception E'\n=== RISULTATO TEST PUNTI RIDOTTI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
