-- =====================================================================
-- TEST STATISTICHE DI CARRIERA (migrazione 0048)
-- Da eseguire nel SQL Editor DOPO la migrazione 0048.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gs uuid := gen_random_uuid(); gp uuid := gen_random_uuid(); gn uuid := gen_random_uuid();
  gm uuid; ch uuid; se1 uuid; se2 uuid; ca uuid; ta uuid; tb uuid; ev1 uuid; ev2 uuid; ev3 uuid; s1 uuid; s2 uuid; s3 uuid;
  d1 uuid; d2 uuid; d3 uuid; h jsonb; n int; ok boolean; t text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;

  -- dati finti: due stagioni, due team, tre piloti
  insert into dsp.games (code, name) values ('zz-car', 'Gioco carriera') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ Camp') returning id into ch;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ S1', date '2026-01-01') returning id into se1;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ S2', date '2027-01-01') returning id into se2;
  insert into dsp.categories (championship_id, code, name) values (ch, 'ZZ1', 'Cat ZZ1') returning id into ca;
  insert into dsp.teams (game_id, name, short_name) values (gm, 'ZZ Scuderia Uno', 'ZZUno') returning id into ta;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Scuderia Due') returning id into tb;
  insert into dsp.drivers (nickname) values ('ZZ_Car1') returning id into d1;
  insert into dsp.drivers (nickname) values ('ZZ_Car2') returning id into d2;
  insert into dsp.drivers (nickname) values ('ZZ_Car3') returning id into d3;
  insert into dsp.driver_aliases (driver_id, alias) values (d1, 'ZZ_Vecchio1');
  insert into dsp.entries (season_id, category_id, driver_id, team_id, role) values
    (se1, ca, d1, ta, 'official'), (se1, ca, d2, tb, 'official'), (se2, ca, d1, tb, 'official'), (se2, ca, d2, ta, 'official');
  insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, fastest_lap_points, fastest_lap_top_n) values
    (se1, 'race', array[25,18,15,12,10,8,6,4,2,1], 1, 1, 10), (se2, 'race', array[25,18,15,12,10,8,6,4,2,1], 1, 1, 10);
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se1, ca, 'ZZ GP1', date '2026-03-01', 1) returning id into ev1;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se2, ca, 'ZZ GP2', date '2027-03-01', 1) returning id into ev2;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se2, ca, 'ZZ GP3', date '2027-04-01', 2) returning id into ev3;
  insert into dsp.sessions (event_id, kind, pole_driver_id, fastest_lap_driver_id) values (ev1, 'race', d1, d1) returning id into s1;
  insert into dsp.sessions (event_id, kind, pole_driver_id) values (ev2, 'race', d2) returning id into s2;
  insert into dsp.sessions (event_id, kind) values (ev3, 'race') returning id into s3;   -- resta provvisoria: non conta
  insert into dsp.results (session_id, finish_order, driver_id, team_id, role, status, grid, gap_ms) values
    (s1, 1, d1, ta, 'official', 'classified', 3, 0), (s1, 2, d2, tb, 'official', 'classified', 1, 1000), (s1, 3, d3, tb, 'wild_card', 'classified', 5, 2000),
    (s2, 1, d2, ta, 'official', 'classified', 1, 0), (s2, 2, d1, tb, 'official', 'dnf', 2, null),
    (s3, 1, d1, tb, 'official', 'classified', 1, 0);
  update dsp.sessions set status = 'official' where id in (s1, s2);
  -- storico Hall of Fame collegato a d1 e alla scuderia ZZUno
  insert into dsp.hof_titles (kind, category_code, year, team_name, driver_names, driver_ids) values
    ('driver', 'ZZ1', 2019, 'ZZUno', array['ZZ_Vecchio1'], array[d1]), ('constructor', 'ZZ1', 2020, 'ZZ Scuderia Uno', array['ZZ_Vecchio1'], array[d1]);
  insert into dsp.hof_wins (category_code, year, driver_name, driver_id, wins) values ('ZZ1', 2019, 'ZZ_Vecchio1', d1, 4), ('ZZ1', 2020, 'ZZ_Vecchio1', d1, 2);
  insert into dsp.decisions (season_id, category_id, event_id, driver_id, outcome, warning, licence_points, status, reason)
    values (se1, ca, ev1, d1, 'sanction', true, 2, 'active', 'ZZ test');

  -- utenti: staff con classifiche e penalità, staff con sole classifiche, pilota d2 (non d1)
  insert into auth.users (id, aud, role, email) values
    (gs, 'authenticated', 'authenticated', gs::text || '@test.local'), (gp, 'authenticated', 'authenticated', gp::text || '@test.local'),
    (gn, 'authenticated', 'authenticated', gn::text || '@test.local');
  update dsp.profiles set active = true where id in (gs, gp, gn);
  perform dsp.admin_set_permissions(a1, gs, '[{"module":"standings","action":"view"},{"module":"penalties","action":"view"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, gn, '[{"module":"standings","action":"view"}]'::jsonb, 'test');
  update dsp.profiles set role = 'driver', driver_id = d2 where id = gp;

  -- ====== staff con classifiche e penalità ======
  perform set_config('request.jwt.claims', json_build_object('sub', gs, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gs::text, true);
  execute 'set local role authenticated';
  h := dsp.driver_career(d1);
  r := r || ((case when (h->'totals'->>'races')::int = 2 and (h->'totals'->>'wins')::int = 1 and (h->'totals'->>'dnf')::int = 1
                    and (h->'totals'->>'poles')::int = 1 and (h->'totals'->>'fastest_laps')::int = 1 and (h->'totals'->>'points')::int = 27
               then 'OK     ' else 'FALLITO' end) || ' 01 totali: solo risultati ufficiali (2 gare: 1 vinta con pole e giro veloce, 1 ritiro; la gara provvisoria non conta) ' || coalesce(h->>'totals', ''));
  r := r || ((case when (h->'totals'->>'positions_gained')::int = 2 and (h->'totals'->>'avg_finish')::numeric = 1.0 then 'OK     ' else 'FALLITO' end) || ' 02 arrivo medio e posizioni guadagnate');
  r := r || ((case when jsonb_array_length(h->'titles') = 2 and (h->>'wins_history_total')::int = 6 then 'OK     ' else 'FALLITO' end) || ' 03 palmarès: 2 titoli e 6 vittorie storiche');
  select string_agg((x->>'season') || ':' || coalesce(x->>'position', '-') || ':' || (x->>'team'), ' ' order by x->>'season') into t from jsonb_array_elements(h->'seasons') x;
  r := r || ((case when t = 'ZZ S1:1:ZZ Scuderia Uno ZZ S2:2:ZZ Scuderia Due' then 'OK     ' else 'FALLITO' end) || ' 04 stagione per stagione con posizione finale e team (' || coalesce(t, '-') || ')');
  r := r || ((case when h->'driver'->'aliases' ? 'ZZ_Vecchio1' then 'OK     ' else 'FALLITO' end) || ' 05 nomi precedenti (alias)');
  r := r || ((case when (h->'discipline'->>'warnings')::int = 1 and (h->'discipline'->>'licence_points_lost')::int = 2 then 'OK     ' else 'FALLITO' end) || ' 06 lo staff con "Penalità → Vedi" vede penalità e patente');
  -- 07 ruoli: wild card conta, con il ruolo a parte
  h := dsp.driver_career(d3);
  r := r || ((case when (h->'totals'->>'races')::int = 1 and (h->'totals'->>'as_wild_card')::int = 1 and (h->'totals'->>'podiums')::int = 1 then 'OK     ' else 'FALLITO' end) || ' 07 i risultati da wild card contano, con il ruolo indicato');
  -- 08 record di sempre
  select count(*) into n from dsp.career_totals('ZZ1') x where (x.driver_id = d1 and x.wins = 1 and x.seasons = 2) or (x.driver_id = d2 and x.wins = 1 and x.races = 2);
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 08 record di sempre per categoria');
  select count(*) into n from dsp.career_totals('NESSUNA');
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 categoria senza risultati: nessuna riga');
  -- 10-11 scheda team
  h := dsp.team_career(ta);
  r := r || ((case when jsonb_array_length(h->'titles') = 2 and (h->'totals'->>'wins')::int = 2 then 'OK     ' else 'FALLITO' end) || ' 10 team: titoli storici (nome o nome breve) e vittorie');
  select string_agg(x->>'nickname', ',' order by x->>'nickname') into t from jsonb_array_elements(h->'drivers') x;
  r := r || ((case when t = 'ZZ_Car1,ZZ_Car2' then 'OK     ' else 'FALLITO' end) || ' 11 team: piloti che ci hanno corso (' || coalesce(t, '-') || ')');
  select count(*) into n from dsp.career_drivers() where driver_id in (d1, d2, d3);
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 17 elenco dei piloti con una carriera');
  select count(*) into n from dsp.career_teams() where team_id in (ta, tb);
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 18 elenco dei team con risultati');
  execute 'reset role';

  -- ====== staff con sole classifiche: niente penalità ======
  perform set_config('request.jwt.claims', json_build_object('sub', gn, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gn::text, true);
  execute 'set local role authenticated';
  h := dsp.driver_career(d1);
  r := r || ((case when h->'discipline' = 'null'::jsonb and h->'totals' is not null then 'OK     ' else 'FALLITO' end) || ' 12 senza "Penalità → Vedi" la scheda c''è ma senza penalità e patente');
  execute 'reset role';

  -- ====== pilota d2: vede le schede, le penalità solo per sé ======
  perform set_config('request.jwt.claims', json_build_object('sub', gp, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gp::text, true);
  execute 'set local role authenticated';
  h := dsp.driver_career(d1);
  r := r || ((case when h->'totals' is not null and h->'discipline' = 'null'::jsonb then 'OK     ' else 'FALLITO' end) || ' 13 un pilota vede la carriera degli altri, senza le loro penalità');
  h := dsp.driver_career(d2);
  r := r || ((case when h->'discipline' is not null and h->'discipline' <> 'null'::jsonb then 'OK     ' else 'FALLITO' end) || ' 14 ...e vede le proprie penalità');
  ok := false;
  begin perform 1 from dsp.career_results(d1); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 15 la funzione interna dei risultati non si chiama dall''app');
  execute 'reset role';

  -- 16 chi non ha "Classifiche → Vedi" non vede le schede
  update dsp.profiles set role = 'guest', driver_id = null where id = gp;
  perform set_config('request.jwt.claims', json_build_object('sub', gp, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gp::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.driver_career(d1); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 16 senza "Classifiche → Vedi" niente scheda');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST STATISTICHE DI CARRIERA (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
