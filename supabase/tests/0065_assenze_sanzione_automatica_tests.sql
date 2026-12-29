-- =====================================================================
-- TEST SANZIONE AUTOMATICA PER LE ASSENZE NON SEGNALATE (migrazione 0065)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gm uuid; ch uuid; se uuid; ca uuid; ta uuid; d1 uuid; d2 uuid; d3 uuid; d4 uuid;
  ev uuid[] := '{}'; x uuid; s uuid; i int; n int; t text;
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
  insert into dsp.drivers (nickname) values ('ZZ_InTempo') returning id into d2;
  insert into dsp.drivers (nickname) values ('ZZ_Tardi') returning id into d3;
  insert into dsp.drivers (nickname) values ('ZZ_Muto') returning id into d4;
  insert into dsp.entries (season_id, category_id, driver_id, team_id) values (se, ca, d1, ta), (se, ca, d2, ta), (se, ca, d3, ta), (se, ca, d4, ta);
  for i in 1..10 loop
    insert into dsp.events (season_id, category_id, title, starts_on, round_number)
      values (se, ca, 'GP ' || i, date '2027-01-04' + (i - 1) * 7, i) returning id into x;
    ev := ev || x;
  end loop;
  -- R1: corre solo d1; d2 segnala alle 19:00 (in tempo), d3 alle 20:30 (tardi), d4 niente; d2-d4 DNP
  insert into dsp.sessions (event_id, kind) values (ev[1], 'race') returning id into s;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status, gap_ms) values (s, 1, d1, ta, 'classified', 0);
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status) values (s, 2, d2, ta, 'dnp'), (s, 3, d3, ta, 'dnp'), (s, 4, d4, ta, 'dnp');
  insert into dsp.availability (driver_id, event_id, declared_at) values
    (d2, ev[1], (date '2027-01-04' + time '19:00') at time zone 'Europe/Rome'),
    (d3, ev[1], (date '2027-01-04' + time '20:30') at time zone 'Europe/Rome');

  select string_agg(nickname || ':' || licence_points || ':' || back_of_grid_next, ' ' order by nickname) into t from dsp.absence_auto_sanctions(ev[1]);
  r := r || ((case when t = 'ZZ_Muto:1:false ZZ_Tardi:1:false' then 'OK     ' else 'FALLITO' end)
             || ' 1 sanzione automatica a chi non ha segnalato o ha segnalato dopo le 20:00, non a chi era in tempo (' || coalesce(t, '-') || ')');
  select count(*) into n from dsp.decisions where event_id = ev[1] and outcome = 'sanction' and status = 'active' and source_key like 'absence:%';
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 2 registrate come decisioni attive (' || n || ')');
  select count(*) into n from dsp.absence_auto_sanctions(ev[1]);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 3 risalvare il risultato non le duplica');
  select count(*) into n from dsp.absence_proposals(se, ca) where event_id = ev[1] and kind like 'unannounced%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 4 non restano più da confermare in Race Control');

  -- R2: d4 di nuovo assente senza segnalare → 2ª volta: patente + ultima posizione
  insert into dsp.sessions (event_id, kind) values (ev[2], 'race') returning id into s;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status, gap_ms) values (s, 1, d1, ta, 'classified', 0), (s, 2, d2, ta, 'classified', 1000), (s, 3, d3, ta, 'classified', 2000);
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status) values (s, 4, d4, ta, 'dnp');
  select string_agg(nickname || ':' || licence_points || ':' || back_of_grid_next, ' ') into t from dsp.absence_auto_sanctions(ev[2]);
  r := r || ((case when t = (case when coalesce(obj_description('dsp.absence_proposals(uuid, uuid)'::regprocedure, 'pg_proc'), '') like '%0086%' then 'ZZ_Muto:1:false' else 'ZZ_Muto:1:true' end) then 'OK     ' else 'FALLITO' end) || ' 5 2ª assenza non segnalata: 1 punto patente (+ ultima posizione solo prima della 0086) (' || coalesce(t, '-') || ')');

  -- la sanzione di R1 a ZZ_Tardi viene annullata: alla prossima assenza è di nuovo la "1ª" (niente ultima posizione)
  update dsp.decisions set status = 'cancelled' where event_id = ev[1] and driver_id = d3;
  insert into dsp.sessions (event_id, kind) values (ev[4], 'race') returning id into s;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status, gap_ms) values (s, 1, d1, ta, 'classified', 0), (s, 3, d2, ta, 'classified', 1000), (s, 4, d4, ta, 'classified', 2000);
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status) values (s, 2, d3, ta, 'dnp');
  select string_agg(nickname || ':' || licence_points || ':' || back_of_grid_next, ' ') into t from dsp.absence_auto_sanctions(ev[4]);
  r := r || ((case when t = 'ZZ_Tardi:1:false' then 'OK     ' else 'FALLITO' end) || ' 8 contano solo le sanzioni per assenza non annullate (' || coalesce(t, '-') || ')');

  -- GP prima di Suzuka (14/12/2026) (indisponibilità raccolte fuori dall'app): nessuna sanzione automatica
  update dsp.events set starts_on = date '2026-11-30' where id = ev[3];
  insert into dsp.sessions (event_id, kind) values (ev[3], 'race') returning id into s;
  insert into dsp.results (session_id, finish_order, driver_id, team_id, status) values (s, 1, d4, ta, 'dnp');
  select count(*) into n from dsp.absence_auto_sanctions(ev[3]);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 7 gara prima di Suzuka (14/12/2026): nessuna sanzione automatica (resta la proposta)');

  -- GP senza risultati: nulla
  select count(*) into n from dsp.absence_auto_sanctions(ev[5]);
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 6 GP non ancora caricato: nessuna sanzione');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST SANZIONE AUTOMATICA ASSENZE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
