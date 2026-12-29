-- =====================================================================
-- TEST ASSENZE - indisponibilità, conteggio assenze, sanzioni proposte
-- Da eseguire DOPO la migrazione 0011. Dati finti, alla fine ANNULLA TUTTO.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gm uuid; ch uuid; se uuid; ca uuid; ta uuid; d1 uuid; d2 uuid;
  ev uuid[] := '{}'; x uuid; s uuid; i int; n int; v int; t text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';

  insert into dsp.games (code, name) values ('zz-test', 'Gioco test') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'Camp test') returning id into ch;
  insert into dsp.seasons (championship_id, name) values (ch, 'S test') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'X1', 'Cat X1') returning id into ca;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Team A') returning id into ta;
  insert into dsp.drivers (nickname) values ('ZZ_Presente') returning id into d1;
  insert into dsp.drivers (nickname) values ('ZZ_Assente') returning id into d2;
  insert into dsp.entries (season_id, category_id, driver_id, team_id) values (se, ca, d1, ta), (se, ca, d2, ta);
  -- 10 GP (assenze consentite: 3); i primi 6 già corsi, il 1° con Sprint
  for i in 1..10 loop
    insert into dsp.events (season_id, category_id, title, starts_on, round_number, has_sprint)
      values (se, ca, 'GP ' || i, date '2026-01-05' + (i - 1) * 7, i, i = 1) returning id into x;
    ev := ev || x;
  end loop;
  for i in 1..6 loop
    insert into dsp.sessions (event_id, kind) values (ev[i], 'race') returning id into s;
    insert into dsp.results (session_id, finish_order, driver_id, team_id, status, gap_ms) values (s, 1, d1, ta, 'classified', 0);
    insert into dsp.results (session_id, finish_order, driver_id, team_id, status) values (s, 2, d2, ta, 'dnp');
    if i = 1 then
      insert into dsp.sessions (event_id, kind) values (ev[i], 'sprint') returning id into s;
      insert into dsp.results (session_id, finish_order, driver_id, team_id, status, gap_ms) values (s, 1, d1, ta, 'classified', 0);
    end if;
  end loop;
  -- R1 segnalata in tempo (19:00), R2 segnalata in ritardo (20:30), R3-R6 non segnalate
  insert into dsp.availability (driver_id, event_id, declared_at) values
    (d2, ev[1], (date '2026-01-05' + time '19:00') at time zone 'Europe/Rome'),
    (d2, ev[2], (date '2026-01-12' + time '20:30') at time zone 'Europe/Rome');

  select count(*) into n from dsp.absence_list(se, ca) where driver_id = d2;
  r := r || ((case when n = 6 then 'OK     ' else 'FALLITO' end) || ' 01 6 GP saltati = 6 assenze (Sprint e Gara dello stesso round contano 1) (' || n || ')');
  select count(*) into n from dsp.absence_list(se, ca) where driver_id = d1;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 02 chi corre non ha assenze');
  select string_agg(case when announced then 'S' else 'N' end, '' order by round_number) into t from dsp.absence_list(se, ca) where driver_id = d2;
  r := r || ((case when t = 'SNNNNN' then 'OK     ' else 'FALLITO' end) || ' 03 segnalata entro le 20:00 = giustificata, dopo = non segnalata (' || coalesce(t, '-') || ')');

  select string_agg(kind || '@R' || round_number, ' ' order by round_number, kind) into t from dsp.absence_proposals(se, ca) where driver_id = d2;
  r := r || ((case when t = 'unannounced_first@R2 unannounced_repeat@R3 ' || (case when coalesce(obj_description('dsp.absence_proposals(uuid, uuid)'::regprocedure, 'pg_proc'), '') like '%0087%' then 'staff_review' else 'over_limit' end) || '@R4 unannounced_repeat@R4 unannounced_repeat@R5 staff_review@R6 unannounced_repeat@R6'
                   then 'OK     ' else 'FALLITO' end) || ' 04 proposte: 1ª non segnalata, poi ripetute, oltre le 3 consentite (R4), oltre 5 (R6)');
  select allowed into v from dsp.absence_proposals(se, ca) limit 1;
  r := r || ((case when v = 3 then 'OK     ' else 'FALLITO' end) || ' 05 assenze consentite su 10 GP: ' || v);
  select licence_points || '/' || back_of_grid_next into t from dsp.absence_proposals(se, ca) where kind = 'unannounced_repeat' and round_number = 3;
  r := r || ((case when t = (case when coalesce(obj_description('dsp.absence_proposals(uuid, uuid)'::regprocedure, 'pg_proc'), '') like '%0086%' then '1/false' else '1/true' end) then 'OK     ' else 'FALLITO' end) || ' 06 dalla 2ª non segnalata: 1 punto patente (+ ultima posizione solo prima della 0086) (' || coalesce(t, '-') || ')');
  select standings_points into v from dsp.absence_proposals(se, ca) where description like 'Superate le 3 assenze consentite%' and round_number = 4;
  r := r || ((case when found and v is not distinct from (case when coalesce(obj_description('dsp.absence_proposals(uuid, uuid)'::regprocedure, 'pg_proc'), '') like '%0087%' then null else -10 end) then 'OK     ' else 'FALLITO' end) || ' 07 superate le assenze consentite: avviso allo staff (-10 punti solo prima della 0087)');

  -- conferma di una proposta e scarto di un'altra
  insert into dsp.decisions (event_id, driver_id, licence_points, reason, source_key)
    select event_id, driver_id, licence_points, description, source_key from dsp.absence_proposals(se, ca) where kind = 'unannounced_first';
  insert into dsp.decisions (event_id, driver_id, outcome, reason, source_key)
    select event_id, driver_id, 'no_action', 'scartata', source_key from dsp.absence_proposals(se, ca) where kind = 'staff_review';
  select count(*) into n from dsp.absence_proposals(se, ca) where kind in ('unannounced_first', 'staff_review');
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 08 una proposta confermata o scartata non viene più proposta');
  select count(*) into n from dsp.absence_proposals(se, ca);
  r := r || ((case when n = (case when coalesce(obj_description('dsp.absence_proposals(uuid, uuid)'::regprocedure, 'pg_proc'), '') like '%0087%' then 4 else 5 end) then 'OK     ' else 'FALLITO' end) || ' 09 restano le altre proposte (' || n || ')');

  -- indisponibilità ritirata: il pilota poi ha corso
  update dsp.availability set status = 'withdrawn' where driver_id = d2 and event_id = ev[1];
  select case when announced then 'S' else 'N' end into t from dsp.absence_list(se, ca) where driver_id = d2 and round_number = 1;
  r := r || ((case when t = 'N' then 'OK     ' else 'FALLITO' end) || ' 10 un''indisponibilità ritirata non giustifica l''assenza');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST ASSENZE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
