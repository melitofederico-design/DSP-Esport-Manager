-- =====================================================================
-- TEST FUNZIONI DELLO STAFF (migrazioni 0024, 0025, 0029, 0030, 0032, 0034, 0035, 0037)
-- Comunicati, stint e albo d'oro LMU, piani stint, classifiche di partenza e
-- permessi delle funzioni di statistica e controllo.
-- Da eseguire nel SQL Editor DOPO la migrazione 0038.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); g3 uuid := gen_random_uuid();
  ch1 uuid; ch2 uuid; se uuid; ca uuid; dr uuid; gm uuid;
  an1 uuid; an2 uuid; an3 uuid; lev uuid; crew uuid;
  n int; m int; ok boolean; v text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select s.id, s.championship_id into se, ch1 from dsp.seasons s order by s.created_at limit 1;
  select id into ca from dsp.categories where championship_id = ch1 order by sort_order limit 1;
  select game_id into gm from dsp.championships where id = ch1;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ Campionato di prova') returning id into ch2;

  insert into auth.users (id, aud, role, email) values
    (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
    (g2, 'authenticated', 'authenticated', g2::text || '@test.local'),
    (g3, 'authenticated', 'authenticated', g3::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2, g3);
  -- g1: comunicati (tutto) + Le Mans Ultimate (tutto); g2: solo vedere comunicati e LMU, e Esportazioni → Crea; g3: niente
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"announcements","action":"view"},{"module":"announcements","action":"create"},{"module":"announcements","action":"update"},{"module":"announcements","action":"delete"},{"module":"endurance","action":"view"},{"module":"endurance","action":"create"},{"module":"endurance","action":"update"},{"module":"endurance","action":"delete"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"announcements","action":"view"},{"module":"endurance","action":"view"},{"module":"exports","action":"create"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g3, '[{"module":"calendar","action":"view"}]'::jsonb, 'test');

  -- ====================== COMUNICATI (0032) ======================
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  insert into dsp.announcements (championship_id, number, title, body, created_by) values (ch1, 999, 'ZZ Primo', 'testo', a1) returning id into an1;
  insert into dsp.announcements (championship_id, title) values (ch1, 'ZZ Secondo') returning id into an2;
  insert into dsp.announcements (championship_id, title) values (ch2, 'ZZ Altro campionato') returning id into an3;
  select (select number from dsp.announcements where id = an2) - (select number from dsp.announcements where id = an1) into n;
  select number into m from dsp.announcements where id = an3;
  r := r || ((case when n = 1 and m = 1 then 'OK     ' else 'FALLITO' end) || ' 01 comunicati numerati in automatico, uno dopo l''altro, per campionato (numero scritto a mano ignorato)');
  select created_by = g1 into ok from dsp.announcements where id = an1;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 l''autore del comunicato è sempre chi lo crea (non si può firmare a nome di altri)');
  ok := false;
  begin insert into dsp.announcements (championship_id, title) values (ch1, '   '); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 un comunicato senza titolo viene rifiutato');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.announcements where id in (an1, an2, an3);
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 04 con "Comunicati → Vedi" si leggono i comunicati');
  ok := false;
  begin insert into dsp.announcements (championship_id, title) values (ch1, 'ZZ abusivo'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 senza "Comunicati → Crea" non si pubblicano comunicati');
  update dsp.announcements set discord_posted_at = now() where id = an1;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 con "Esportazioni → Crea" si segna il comunicato come pubblicato su Discord');
  delete from dsp.announcements where id = an1;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 senza "Comunicati → Elimina" non si cancellano comunicati');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g3, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g3::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.announcements where id in (an1, an2, an3);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 08 senza permesso Comunicati non si vede nessun comunicato');
  execute 'reset role';

  -- ====================== LE MANS ULTIMATE: stint, albo d'oro, piani (0034, 0035) ======================
  insert into dsp.lmu_events (name, week_start) values ('ZZ 24h di prova', current_date) returning id into lev;
  insert into dsp.lmu_crews (event_id, name) values (lev, 'ZZ Equipaggio') returning id into crew;
  select id into dr from dsp.drivers order by nickname limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  ok := true;
  begin
    insert into dsp.lmu_stints (crew_id, sort_order, driver_id, minutes) values (crew, 1, dr, 90);
    insert into dsp.lmu_honours (year, event_name, class, class_position, driver_names) values (2026, 'ZZ 24h', 'LMGT3', 1, '{"ZZ"}');
    insert into dsp.lmu_stint_plans (name, event_id, params) values ('ZZ piano', lev, '{"raceMin": 360}');
  exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 09 con i permessi Le Mans Ultimate si creano stint, albo d''oro e piani stint');
  ok := false;
  begin insert into dsp.lmu_stints (crew_id, minutes) values (crew, 0); exception when others then ok := true; end;
  select ok into ok;
  begin insert into dsp.lmu_stints (crew_id, minutes) values (crew, 601); ok := false; exception when others then null; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 uno stint deve durare da 1 a 600 minuti');
  ok := false;
  begin insert into dsp.lmu_honours (year, event_name) values (2019, 'ZZ troppo vecchio'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 albo d''oro LMU: anno non valido rifiutato');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select (select count(*) from dsp.lmu_stints where crew_id = crew) + (select count(*) from dsp.lmu_honours where event_name = 'ZZ 24h')
       + (select count(*) from dsp.lmu_stint_plans where name = 'ZZ piano') into n;
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 12 con "Le Mans Ultimate → Vedi" si leggono stint, albo d''oro e piani');
  ok := false;
  begin insert into dsp.lmu_stint_plans (name) values ('ZZ abusivo'); exception when others then ok := true; end;
  update dsp.lmu_stints set minutes = 30 where crew_id = crew;
  get diagnostics n = row_count;
  delete from dsp.lmu_honours where event_name = 'ZZ 24h';
  get diagnostics m = row_count;
  r := r || ((case when ok and n = 0 and m = 0 then 'OK     ' else 'FALLITO' end) || ' 13 ...ma senza permessi di modifica non si crea, modifica o cancella nulla');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g3, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g3::text, true);
  execute 'set local role authenticated';
  select (select count(*) from dsp.lmu_stints where crew_id = crew) + (select count(*) from dsp.lmu_honours where event_name = 'ZZ 24h')
       + (select count(*) from dsp.lmu_stint_plans where name = 'ZZ piano') into n;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 14 senza permesso Le Mans Ultimate non si vede nulla');

  -- ====================== FUNZIONI DI STATISTICA E CONTROLLO (0024, 0025, 0029, 0030) ======================
  select (select count(*) from dsp.ai_suggestion_stats()) + (select count(*) from dsp.data_consistency_checks())
       + (select count(*) from dsp.driver_round_points(se, ca)) + (select count(*) from dsp.standings_grid(se, ca)) into n;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 15 statistiche IA, controlli dati, punti per gara e griglia classifiche: nulla senza permesso');
  ok := false;
  begin perform dsp.ensure_session((select id from dsp.events where kind = 'race' and category_id = ca limit 1), 'race'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 16 ensure_session: senza permesso Risultati o Penalità non si creano sessioni');
  execute 'reset role';

  -- ====================== CLASSIFICHE DI PARTENZA (0037) ======================
  execute 'set local role authenticated';
  ok := false;
  begin perform 1 from dsp.standings_baseline limit 1; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 17 la tabella delle classifiche di partenza non è leggibile dall''app');
  execute 'reset role';
  -- 50 punti di partenza (fino al round 0) per un pilota iscritto: entrano nella classifica
  select e.driver_id into dr from dsp.entries e where e.season_id = se and e.category_id = ca and e.role = 'official' and e.driver_id is not null order by e.race_number desc limit 1;
  insert into dsp.standings_baseline (season_id, category_id, driver_id, points, wins, through_round) values (se, ca, dr, 50, 2, 0);
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select points, wins, rank_position into n, m, v from dsp.driver_standings(se, ca) where driver_id = dr;
  r := r || ((case when n >= 50 and m >= 2 and v = '1' then 'OK     ' else 'FALLITO' end) || ' 18 i punti e le vittorie di partenza entrano nella classifica piloti (' || coalesce(n, 0) || ' punti, ' || coalesce(m, 0) || ' vittorie, posizione ' || coalesce(v, '-') || ')');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST FUNZIONI DELLO STAFF (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
