-- Test della migrazione 0021 (reclami e ricorsi): nessun errore raise exception alla fine,
-- quindi i dati di prova restano. Si allineano al pattern delle altre migrazioni:
-- "errore voluto" con l'elenco dei risultati, poi annullamento.
do $$
declare
  r text[] := '{}';
  a1 uuid; p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  se uuid; ca uuid; d1 uuid; d2 uuid; ev uuid; dec1 uuid; dec2 uuid; dec_old uuid;
  ap1 uuid; n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select e.season_id, e.category_id, e.driver_id into se, ca, d1 from dsp.entries e
   where e.driver_id is not null and e.status = 'active' order by e.created_at limit 1;
  select e.driver_id into d2 from dsp.entries e where e.season_id = se and e.category_id = ca and e.driver_id <> d1 and e.driver_id is not null limit 1;

  insert into auth.users (id, aud, role, email) values (p1, 'authenticated', 'authenticated', p1::text || '@test.local'),
         (p2, 'authenticated', 'authenticated', p2::text || '@test.local');
  update dsp.profiles set role = 'driver', active = true, driver_id = d1 where id = p1;
  update dsp.profiles set role = 'driver', active = true, driver_id = d2 where id = p2;

  insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
  values (se, ca, 'ZZ reclami', 'race', (now() at time zone 'Europe/Rome')::date - 1, '22:15', 'completed', 97) returning id into ev;

  insert into dsp.decisions (season_id, category_id, event_id, driver_id, licence_points, reason, decided_at)
  values (se, ca, ev, d1, 1, 'ZZ decisione recente', now() - interval '2 hours') returning id into dec1;
  insert into dsp.decisions (season_id, category_id, event_id, driver_id, licence_points, reason, decided_at)
  values (se, ca, ev, d2, 1, 'ZZ decisione altrui', now() - interval '2 hours') returning id into dec2;
  insert into dsp.decisions (season_id, category_id, event_id, driver_id, licence_points, reason, decided_at)
  values (se, ca, ev, d1, 1, 'ZZ decisione vecchia', now() - interval '72 hours') returning id into dec_old;

  perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p1::text, true);
  execute 'set local role authenticated';

  ok := false;
  begin perform dsp.pilota_submit_appeal(dec2, 'non è giusto'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 non reclama una decisione altrui');

  ok := false;
  begin perform dsp.pilota_submit_appeal(dec_old, 'troppo tardi ma ci provo'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 non reclama dopo 48 ore dalla decisione');

  ok := false;
  begin perform dsp.pilota_submit_appeal(dec1, ''); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 deve scrivere il motivo');

  ap1 := dsp.pilota_submit_appeal(dec1, 'ZZ non ho tagliato la pista', array['https://clip.example/r']);
  r := r || ((case when ap1 is not null then 'OK     ' else 'FALLITO' end) || ' 04 presenta il reclamo entro 48 ore');

  ok := false;
  begin perform dsp.pilota_submit_appeal(dec1, 'secondo tentativo'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 non reclama due volte la stessa decisione');

  select count(*) into n from jsonb_array_elements(dsp.pilota_licence()->'decisions') x
    where (x->>'id')::uuid = dec1 and x->'appeal'->>'status' = 'open' and not (x->>'can_appeal')::boolean;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 vede il proprio reclamo e non può più reclamare la stessa decisione');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', p2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from jsonb_array_elements(dsp.pilota_licence()->'decisions') x
    where (x->>'id')::uuid = dec2 and jsonb_typeof(x->'appeal') = 'null' and (x->>'can_appeal')::boolean;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 07 sulla propria decisione senza reclami non c''è nessun reclamo');
  execute 'reset role';

  -- lo staff vede il reclamo e lo decide (tabella con RLS normale, come Race Control)
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.appeals where id = ap1 and status = 'open';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 08 lo staff vede il reclamo da decidere');
  update dsp.appeals set status = 'upheld', response = 'ZZ hai ragione, verifichiamo il replay' where id = ap1;
  select count(*) into n from dsp.appeals where id = ap1 and status = 'upheld' and decided_by = a1 and decided_at is not null;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 09 decidendo si registrano da soli chi e quando');
  execute 'reset role';

  -- il pilota vede l'esito e la motivazione dello staff
  perform set_config('request.jwt.claims', json_build_object('sub', p1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from jsonb_array_elements(dsp.pilota_licence()->'decisions') x
    where (x->>'id')::uuid = dec1 and x->'appeal'->>'status' = 'upheld' and x->'appeal'->>'response' = 'ZZ hai ragione, verifichiamo il replay';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 10 il pilota vede l''esito e la risposta dello staff');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST RECLAMI E RICORSI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
