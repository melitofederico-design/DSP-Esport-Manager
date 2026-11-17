-- =====================================================================
-- TEST AREA PILOTI - da eseguire nel SQL Editor DOPO la migrazione 0020.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid();
  rq uuid; rq2 uuid; rq3 uuid; d1 uuid; d2 uuid; se uuid; ca uuid; ca_other uuid;
  ev_future uuid; ev_past uuid; ev_other uuid; ses uuid; dec1 uuid; dec2 uuid; lmu uuid; av uuid; rep_code text; rep uuid;
  n int; ok boolean; j jsonb; txt text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  -- un pilota iscritto (d1) e un altro della stessa categoria (d2)
  select e.season_id, e.category_id, e.driver_id into se, ca, d1 from dsp.entries e join dsp.seasons s on s.id = e.season_id
   where e.driver_id is not null and e.status = 'active' order by e.created_at limit 1;
  select e.driver_id into d2 from dsp.entries e where e.season_id = se and e.category_id = ca and e.driver_id <> d1 and e.driver_id is not null limit 1;
  select id into ca_other from dsp.categories where id <> ca and championship_id = (select championship_id from dsp.categories where id = ca) limit 1;

  -- registrazioni (come le crea la funzione server "registrazione")
  insert into auth.users (id, aud, role, email) values (p1, 'authenticated', 'authenticated', p1::text || '@test.local'),
         (p2, 'authenticated', 'authenticated', p2::text || '@test.local'), (p3, 'authenticated', 'authenticated', p3::text || '@test.local');
  insert into dsp.driver_requests (profile_id, requested_nickname) values (p1, 'ZZ pilota uno') returning id into rq;
  insert into dsp.driver_requests (profile_id, requested_nickname) values (p2, 'ZZ abusivo') returning id into rq2;
  insert into dsp.driver_requests (profile_id, requested_nickname) values (p3, 'ZZ altro') returning id into rq3;

  -- ====== Prima dell'approvazione ======
  perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.pilota_me(); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 senza approvazione dello staff non si entra');
  select count(*) into n from dsp.driver_requests where profile_id = p1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 02 chi si è registrato vede la propria richiesta');
  ok := false;
  begin perform dsp.driver_request_decide(rq, true, d1); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 un pilota non può approvarsi da solo');
  execute 'reset role';

  -- ====== Lo staff approva / rifiuta ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.driver_request_list() where status = 'pending' and id in (rq, rq2, rq3);
  r := r || ((case when n = 3 then 'OK     ' else 'FALLITO' end) || ' 04 lo staff vede le richieste in attesa');
  perform dsp.driver_request_decide(rq, true, d1);
  perform dsp.driver_request_decide(rq2, false, null, null, 'non è un pilota DSP');
  ok := false;
  begin perform dsp.driver_request_decide(rq3, true, d1); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 una scheda pilota si collega a un solo account');
  execute 'reset role';
  select count(*) into n from dsp.profiles where id = p1 and role = 'driver' and active and driver_id = d1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 approvato: account attivo e collegato alla scheda');
  select count(*) into n from dsp.profiles where id = p2 and (active or role = 'driver');
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 rifiutato: nessun accesso');

  -- dati di prova: gara futura e gara passata della sua categoria, gara di un'altra categoria
  insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
  values (se, ca, 'ZZ futura', 'race', (now() at time zone 'Europe/Rome')::date + 10, '22:15', 'scheduled', 97) returning id into ev_future;
  insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
  values (se, ca, 'ZZ passata', 'race', (now() at time zone 'Europe/Rome')::date - 1, '22:15', 'completed', 98) returning id into ev_past;
  if ca_other is not null then
    insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
    values (se, ca_other, 'ZZ altra categoria', 'race', (now() at time zone 'Europe/Rome')::date + 10, '22:15', 'scheduled', 99) returning id into ev_other;
  end if;
  insert into dsp.sessions (event_id, kind, status) values (ev_past, 'race', 'provisional') returning id into ses;
  insert into dsp.decisions (season_id, category_id, event_id, driver_id, licence_points, reason) values (se, ca, ev_past, d1, 1, 'ZZ motivo mio') returning id into dec1;
  insert into dsp.decisions (season_id, category_id, event_id, driver_id, licence_points, reason) values (se, ca, ev_past, d2, 1, 'ZZ motivo altrui') returning id into dec2;
  insert into dsp.lmu_events (name, week_start, classes, slots) values ('ZZ LMU', (now() at time zone 'Europe/Rome')::date + 20, '{Hypercar,LMGT3}', '{Sab 14:00}') returning id into lmu;

  -- ====== Il pilota approvato ======
  perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p1::text, true);
  execute 'set local role authenticated';
  j := dsp.pilota_me();
  r := r || ((case when (j->'driver'->>'id')::uuid = d1 and jsonb_array_length(j->'entries') > 0 then 'OK     ' else 'FALLITO' end) || ' 08 il pilota vede la propria scheda e le iscrizioni');
  select count(*) into n from dsp.drivers;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 non vede l''anagrafica degli altri piloti');
  select count(*) into n from dsp.driver_contacts;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 non vede contatti, email e telefoni');
  select count(*) into n from dsp.decisions;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 11 non vede le decisioni degli altri (tabella chiusa)');
  select count(*) into n from dsp.audit_log;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 12 non vede il registro operazioni');
  select count(*) into n from dsp.incident_reports;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 non vede le segnalazioni (tabella chiusa)');
  r := r || ((case when not dsp.has_permission('drivers', 'view') and not dsp.has_permission('results', 'update') and not dsp.has_permission('race_control', 'view') then 'OK     ' else 'FALLITO' end) || ' 14 nessun permesso di gestione');
  select count(*) into n from dsp.driver_standings(se, ca);
  r := r || ((case when n > 0 then 'OK     ' else 'FALLITO' end) || ' 15 vede le classifiche');
  j := dsp.pilota_calendar(se);
  r := r || ((case when jsonb_array_length(j) > 0 then 'OK     ' else 'FALLITO' end) || ' 16 vede il calendario');
  ok := false;
  begin perform dsp.pilota_classification(ses); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 17 non vede i risultati ancora provvisori');
  j := dsp.pilota_licence();
  select count(*) into n from jsonb_array_elements(j->'decisions') x where x->>'reason' = 'ZZ motivo mio';
  select count(*) + n * 10 into n from jsonb_array_elements(j->'decisions') x where x->>'reason' = 'ZZ motivo altrui';
  r := r || ((case when n = 10 then 'OK     ' else 'FALLITO' end) || ' 18 vede le proprie decisioni con motivazione, non quelle altrui');
  r := r || ((case when not dsp.has_permission('licenses', 'view') and not dsp.has_permission('results', 'view') then 'OK     ' else 'FALLITO' end) || ' 19 dopo le funzioni pilota non resta nessun permesso aperto');

  -- indisponibilità
  av := dsp.pilota_set_availability(ev_future, 'lavoro');
  select count(*) into n from jsonb_array_elements(dsp.pilota_availability()->'mine') x where (x->>'event_id')::uuid = ev_future;
  r := r || ((case when av is not null and n = 1 then 'OK     ' else 'FALLITO' end) || ' 20 segnala da solo l''indisponibilità');
  ok := false;
  begin perform dsp.pilota_set_availability(ev_future, null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 21 non la segnala due volte');
  ok := false;
  begin perform dsp.pilota_set_availability(ev_past, null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 22 non la segnala per una gara passata');
  if ev_other is not null then
    ok := false;
    begin perform dsp.pilota_set_availability(ev_other, null); exception when others then ok := true; end;
    r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 23 non la segnala per una categoria a cui non è iscritto');
  end if;
  perform dsp.pilota_cancel_availability(av);
  select count(*) into n from jsonb_array_elements(dsp.pilota_availability()->'mine') x where (x->>'event_id')::uuid = ev_future;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 24 la annulla prima delle 20:00 del giorno di gara');

  -- Le Mans Ultimate
  perform dsp.pilota_set_lmu(lmu, 'maybe', 'Hypercar', '{Sab 14:00}', null);
  perform dsp.pilota_set_lmu(lmu, 'yes', 'Hypercar', '{Sab 14:00}', null);
  select count(*) into n from jsonb_array_elements(dsp.pilota_lmu()) x where (x->>'id')::uuid = lmu and x->'mine'->>'status' = 'yes';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 25 segna e cambia la propria presenza LMU');
  ok := false;
  begin perform dsp.pilota_set_lmu(lmu, 'yes', 'GTE', '{}', null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 26 solo classi previste dall''evento');

  -- segnalazioni e difese
  ok := false;
  begin perform dsp.pilota_submit_report(ev_past, 'race', '3', 'T1', array[d1], 'mi segnalo', '{}'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 27 non può segnalare se stesso');
  rep_code := dsp.pilota_submit_report(ev_past, 'race', '3', 'T1', array[d2], 'ZZ mi ha spinto fuori', array['https://clip.example/1']);
  r := r || ((case when rep_code is not null then 'OK     ' else 'FALLITO' end) || ' 28 invia una segnalazione (codice ' || coalesce(rep_code, '?') || ')');
  select (x->>'id')::uuid into rep from jsonb_array_elements(dsp.pilota_reports()) x where x->>'code' = rep_code;
  ok := false;
  begin perform dsp.pilota_submit_defense(rep, 'difesa del segnalante', '{}'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 29 non si difende in una segnalazione che non lo riguarda');
  execute 'reset role';

  -- il pilota segnalato (d2) con un account approvato
  update dsp.profiles set role = 'driver', active = true, driver_id = d2 where id = p3;
  perform set_config('request.jwt.claims', json_build_object('sub', p3, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p3::text, true);
  execute 'set local role authenticated';
  select count(*) into n from jsonb_array_elements(dsp.pilota_reports()) x where (x->>'id')::uuid = rep and (x->>'i_am_involved')::boolean;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 30 il pilota segnalato vede la segnalazione');
  perform dsp.pilota_submit_defense(rep, 'ZZ non l''ho toccato', '{}');
  select count(*) into n from jsonb_array_elements(dsp.pilota_reports()) x, jsonb_array_elements(x->'my_defenses') y where (x->>'id')::uuid = rep;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 31 il pilota segnalato invia la difesa');
  execute 'reset role';
  select count(*) into n from dsp.incident_reports where code = rep_code and source = 'driver' and reporter_driver_id = d1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 32 lo staff trova la segnalazione in Race Control');

  -- account disattivato dallo staff
  update dsp.profiles set active = false where id = p1;
  perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.pilota_me(); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 33 un account disattivato non entra più');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST AREA PILOTI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
