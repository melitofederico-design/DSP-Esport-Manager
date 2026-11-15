-- =====================================================================
-- TEST FASE 3 - risultati, punteggi, penalità dei giudici, classifiche
-- Da eseguire DOPO la migrazione 0008. Usa solo dati finti creati qui e
-- alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  gm uuid; ch uuid; se uuid; ca uuid; ev uuid; s1 uuid; s2 uuid;
  ta uuid; tb uuid; tc uuid; td uuid;
  d uuid[] := '{}'; x uuid; i int; n int; v int; ok boolean; t text;
  r2 uuid; r3 uuid; r4 uuid; rs2 uuid; adj_dsq uuid;
begin
  -- ---------- utenti di prova ----------
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  if a1 is null then
    a1 := gen_random_uuid();
    insert into auth.users (id, aud, role, email) values (a1, 'authenticated', 'authenticated', a1::text || '@test.local');
    update dsp.profiles set role = 'admin', active = true where id = a1;
  end if;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  insert into auth.users (id, aud, role, email) values (g2, 'authenticated', 'authenticated', g2::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2);
  perform dsp.admin_set_permissions(a1, g1,
    '[{"module":"results","action":"view"},{"module":"results","action":"create"},{"module":"results","action":"update"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"standings","action":"view"}]'::jsonb, 'test');

  -- ====== da qui in poi come AMMINISTRATORE, attraverso le stesse regole dell'app ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';

  insert into dsp.games (code, name) values ('zz-test', 'Gioco test') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'Camp test') returning id into ch;
  insert into dsp.seasons (championship_id, name) values (ch, 'S test') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'X1', 'Cat X1') returning id into ca;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team A') returning id into ta;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team B') returning id into tb;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team C') returning id into tc;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team D') returning id into td;
  for i in 1..10 loop
    insert into dsp.drivers (nickname) values ('ZZ_T' || lpad(i::text, 2, '0')) returning id into x;
    d := d || x;
  end loop;
  -- ufficiali: 1,2 (A) · 3,4 (B) · 9,10 (C, assenti) · 5,8 (D); 6 = wild card senza sedile; 7 = non iscritto
  insert into dsp.entries (season_id, category_id, driver_id, team_id, role) values
    (se, ca, d[1], ta, 'official'), (se, ca, d[2], ta, 'official'),
    (se, ca, d[3], tb, 'official'), (se, ca, d[4], tb, 'official'),
    (se, ca, d[9], tc, 'official'), (se, ca, d[10], tc, 'official'),
    (se, ca, d[5], td, 'official'), (se, ca, d[8], td, 'official'),
    (se, ca, d[6], null, 'wild_card');
  insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, fastest_lap_points, fastest_lap_top_n) values
    (se, 'race', array[25,18,15,12,10,8,6,4,2,1], 1, 1, 10),
    (se, 'sprint', array[8,7,6,5,4,3,2,1], 0, 0, null);
  insert into dsp.events (season_id, category_id, title, starts_on, round_number)
    values (se, ca, 'GP test', current_date, 1) returning id into ev;
  insert into dsp.sessions (event_id, kind, pole_driver_id, fastest_lap_driver_id)
    values (ev, 'race', d[1], d[1]) returning id into s1;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, role, status, gap_ms, laps_behind, png_points) values
    (s1, 1, d[1], ta, 'official',   'classified', 0,     0, 27),
    (s1, 2, d[2], ta, 'official',   'classified', 6348,  0, 18),
    (s1, 3, d[3], tb, 'official',   'classified', 23479, 0, 15),
    (s1, 4, d[4], tb, 'official',   'classified', 38457, 0, 12),
    (s1, 5, d[6], tc, 'wild_card',  'classified', 41960, 0, 10),
    (s1, 6, d[7], tc, 'substitute', 'classified', 42626, 0, 8),
    (s1, 7, d[5], td, 'official',   'classified', null,  1, 6),
    (s1, 8, d[8], td, 'official',   'dnf',        null,  0, 0);
  select id into r2 from dsp.results where session_id = s1 and driver_id = d[2];
  select id into r3 from dsp.results where session_id = s1 and driver_id = d[3];
  select id into r4 from dsp.results where session_id = s1 and driver_id = d[4];

  -- ---------- punteggi di gara ----------
  select string_agg(c.points::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  r := r || ((case when t = '27,18,15,12,10,8,6,0' then 'OK     ' else 'FALLITO' end) || ' 01 punti gara 25-18-15-12-10-8-6, +1 pole e +1 giro veloce al vincitore, 0 a chi si ritira (' || coalesce(t, '-') || ')');
  select count(*) into n from dsp.session_classification(s1) c where c.points is distinct from c.png_points;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 02 i punti calcolati coincidono con quelli stampati nel risultato');
  select string_agg(c.final_position::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c where c.final_position is not null;
  r := r || ((case when t = '1,2,3,4,5,6,7' then 'OK     ' else 'FALLITO' end) || ' 03 senza penalità l''ordine finale è quello caricato, doppiati in coda (' || coalesce(t, '-') || ')');

  update dsp.sessions set fastest_lap_driver_id = d[8] where id = s1;
  select c.points into v from dsp.session_classification(s1) c where c.driver_id = d[1];
  select c.points into n from dsp.session_classification(s1) c where c.driver_id = d[8];
  r := r || ((case when v = 26 and n = 0 then 'OK     ' else 'FALLITO' end) || ' 04 nessun punto del giro veloce a chi non arriva in TOP 10 (vincitore ' || v || ', ritirato ' || n || ')');
  update dsp.sessions set fastest_lap_driver_id = d[1] where id = s1;

  -- ---------- classifiche: ufficiali, wild card, sostituti ----------
  select string_agg(s.nickname || '=' || s.points, ' ' order by s.rank_position) into t from dsp.driver_standings(se, ca) s where s.listed;
  r := r || ((case when t = 'ZZ_T01=27 ZZ_T02=18 ZZ_T03=15 ZZ_T04=12 ZZ_T05=6 ZZ_T08=0 ZZ_T09=0 ZZ_T10=0' then 'OK     ' else 'FALLITO' end) || ' 05 classifica piloti: solo gli ufficiali con sedile (' || coalesce(t, '-') || ')');
  select s.points into v from dsp.driver_standings(se, ca) s where s.driver_id = d[6] and not s.listed;
  r := r || ((case when v = 10 then 'OK     ' else 'FALLITO' end) || ' 06 la wild card non è in classifica ma accumula i suoi punti (' || coalesce(v::text, '-') || ')');
  select count(*) into n from dsp.driver_standings(se, ca) s where s.driver_id = d[7];
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 il sostituto non prende punti pilota');
  select string_agg(s.name || '=' || s.points, ' | ' order by s.rank_position) into t from dsp.team_standings(se, ca) s;
  r := r || ((case when t = 'ZZ Team A=45 | ZZ Team B=27 | ZZ Team C=18 | ZZ Team D=6' then 'OK     ' else 'FALLITO' end) || ' 08 classifica costruttori: contano anche wild card e sostituti (' || coalesce(t, '-') || ')');

  -- ---------- decisioni dei giudici dopo la gara ----------
  insert into dsp.result_adjustments (result_id, kind, seconds, reason) values (r2, 'time_penalty', 20, 'test');
  select string_agg(c.final_position || ':' || c.points, ',' order by c.finish_order) into t
    from dsp.session_classification(s1) c where c.driver_id in (d[2], d[3]);
  r := r || ((case when t = '3:15,2:18' then 'OK     ' else 'FALLITO' end) || ' 09 +20 secondi dei giudici: il 2° scende 3° e i punti si ricalcolano (' || coalesce(t, '-') || ')');
  insert into dsp.result_adjustments (result_id, kind, points, reason) values (r4, 'points', -3, 'test');
  select c.points into v from dsp.session_classification(s1) c where c.driver_id = d[4];
  r := r || ((case when v = 9 then 'OK     ' else 'FALLITO' end) || ' 10 punti tolti dai giudici (12 - 3 = ' || v || ')');
  insert into dsp.result_adjustments (result_id, kind, reason) values (r3, 'disqualification', 'test') returning id into adj_dsq;
  select string_agg(c.points::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  r := r || ((case when t = '27,18,0,12,12,10,8,0' then 'OK     ' else 'FALLITO' end) || ' 11 squalifica: zero punti e tutti quelli dietro salgono (' || coalesce(t, '-') || ')');
  update dsp.result_adjustments set active = false where id = adj_dsq;
  select string_agg(c.points::text, ',' order by c.finish_order) into t from dsp.session_classification(s1) c;
  r := r || ((case when t = '27,15,18,9,10,8,6,0' then 'OK     ' else 'FALLITO' end) || ' 12 squalifica annullata (ricorso accolto): la classifica torna com''era (' || coalesce(t, '-') || ')');
  select count(*) into n from dsp.results where session_id = s1 and (finish_order, gap_ms) in ((2, 6348), (3, 23479));
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 13 il risultato caricato non viene mai modificato dalle decisioni');

  -- ---------- sprint e pari merito ----------
  insert into dsp.sessions (event_id, kind) values (ev, 'sprint') returning id into s2;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, role, status, gap_ms) values
    (s2, 1, d[2], ta, 'official', 'classified', 0),
    (s2, 2, d[1], ta, 'official', 'classified', 3794),
    (s2, 3, d[3], tb, 'official', 'classified', 4018);
  select string_agg(c.points::text, ',' order by c.finish_order) into t from dsp.session_classification(s2) c;
  r := r || ((case when t = '8,7,6' then 'OK     ' else 'FALLITO' end) || ' 14 punti sprint 8-7-6, senza bonus (' || coalesce(t, '-') || ')');
  select id into rs2 from dsp.results where session_id = s2 and driver_id = d[2];
  insert into dsp.result_adjustments (result_id, kind, points, reason) values (rs2, 'points', 1, 'test pari merito');
  select string_agg(s.nickname || '=' || s.points, ' ' order by s.rank_position) into t
    from dsp.driver_standings(se, ca) s where s.listed and s.rank_position <= 3;
  r := r || ((case when t = 'ZZ_T01=34 ZZ_T03=24 ZZ_T02=24' then 'OK     ' else 'FALLITO' end) || ' 15 pari merito: davanti chi ha il miglior piazzamento in Gara, la Sprint conta dopo (' || coalesce(t, '-') || ')');

  -- ---------- wild card che ottiene il sedile (5.4.2) ----------
  update dsp.entries set role = 'official', team_id = tc where season_id = se and category_id = ca and driver_id = d[6];
  select s.points into v from dsp.driver_standings(se, ca) s where s.driver_id = d[6] and s.listed;
  r := r || ((case when v = 10 then 'OK     ' else 'FALLITO' end) || ' 16 la wild card che ottiene il sedile entra in classifica con i punti accumulati (' || coalesce(v::text, '-') || ')');

  update dsp.sessions set status = 'official' where id = s1;
  execute 'reset role';

  -- ====== Collaboratore g1: Risultati vedi/crea/modifica, senza "Approva" ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.session_classification(s1);
  r := r || ((case when n = 8 then 'OK     ' else 'FALLITO' end) || ' 17 il collaboratore con permesso Risultati vede la classifica di gara');
  ok := false;
  begin update dsp.results set grid = 3 where id = r2; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 18 senza "Approva" non si modifica un risultato ufficiale');
  ok := false;
  begin update dsp.sessions set status = 'official' where id = s2; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 19 senza "Approva" non si rende ufficiale un risultato');
  update dsp.results set grid = 5 where id = rs2;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 20 un risultato provvisorio si può correggere');
  select count(*) into n from dsp.driver_standings(se, ca);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 21 senza permesso Classifiche le classifiche non si vedono');
  ok := false;
  begin insert into dsp.result_adjustments (result_id, kind, seconds) values (rs2, 'time_penalty', 5); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 22 senza permesso Penalità non si inseriscono decisioni');
  execute 'reset role';

  -- ====== Collaboratore g2: solo Classifiche ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.driver_standings(se, ca) s where s.listed;
  select count(*) into v from dsp.team_standings(se, ca);
  r := r || ((case when n = 9 and v = 4 then 'OK     ' else 'FALLITO' end) || ' 23 con il solo permesso Classifiche si vedono piloti e costruttori (' || n || ' piloti, ' || v || ' team)');
  select (select count(*) from dsp.results) + (select count(*) from dsp.session_classification(s1)) into n;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 24 ...ma non il dettaglio dei risultati');
  ok := false;
  begin perform 1 from dsp.calc_session(s1); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 25 la funzione di calcolo interna non è richiamabile dall''app');
  execute 'reset role';

  r := r || ('INFO    regole punteggio presenti per le stagioni reali: ' || (select count(*) from dsp.scoring_rules where season_id <> se));

  raise exception E'\n=== RISULTATO TEST FASE 3 (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
