-- =====================================================================
-- TEST LE MANS ULTIMATE - da eseguire nel SQL Editor DOPO la migrazione 0014.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  ev uuid; cr uuid; d1 uuid; d2 uuid;
  n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
                                                       (g2, 'authenticated', 'authenticated', g2::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2);
  -- g1 gestisce LMU (senza il permesso Piloti); g2 vede solo
  ok := true;
  begin
    perform dsp.admin_set_permissions(a1, g1, '[{"module":"endurance","action":"view"},{"module":"endurance","action":"create"},{"module":"endurance","action":"update"}]'::jsonb, 'test');
  exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 nuovo modulo permessi "Le Mans Ultimate"');
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"endurance","action":"view"}]'::jsonb, 'test');

  select count(*) into n from dsp.lmu_events where official_url like 'https://lemansultimate.com/%';
  r := r || ((case when n >= 4 then 'OK     ' else 'FALLITO' end) || ' 02 special events Q4 2026 caricati con link ufficiale (' || n || ')');
  select id into d1 from dsp.drivers where active order by nickname limit 1;
  select id into d2 from dsp.drivers where active order by nickname offset 1 limit 1;

  -- ====== Gestore LMU ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  insert into dsp.lmu_events (name, week_start, classes, slots) values ('ZZ Test 4h', date '2027-01-04', '{Hypercar,LMGT3}', '{Sab 14:00}') returning id into ev;
  r := r || ((case when ev is not null then 'OK     ' else 'FALLITO' end) || ' 03 il gestore crea un evento');
  select count(*) into n from dsp.lmu_driver_list();
  r := r || ((case when n > 0 then 'OK     ' else 'FALLITO' end) || ' 04 vede l''elenco piloti anche senza il permesso Piloti');
  insert into dsp.lmu_attendance (event_id, driver_id, status, class, slots) values (ev, d1, 'yes', 'Hypercar', '{Sab 14:00}'), (ev, d2, 'maybe', null, '{}');
  select count(*) into n from dsp.lmu_attendance where event_id = ev;
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 05 registra le presenze (ci sono / forse)');
  ok := false;
  begin insert into dsp.lmu_attendance (event_id, driver_id, status) values (ev, d1, 'no'); exception when unique_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 06 una sola presenza per pilota ed evento');
  ok := false;
  begin insert into dsp.lmu_attendance (event_id, driver_id, status) values (ev, (select id from dsp.lmu_driver_list() where id not in (d1, d2) limit 1), 'boh'); exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 presenza solo ci sono / forse / no');
  insert into dsp.lmu_crews (event_id, name, class) values (ev, 'DSP 1', 'Hypercar') returning id into cr;
  insert into dsp.lmu_crew_members (crew_id, driver_id) values (cr, d1);
  select count(*) into n from dsp.lmu_crew_members where crew_id = cr;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 08 equipaggio anche fuori misura (1 pilota): avviso, non blocco');
  delete from dsp.lmu_crews where id = cr;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 senza "Elimina" non cancella');
  ok := false;
  begin update dsp.lmu_events set official_url = 'http://x' where id = ev; exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 link ufficiale solo https://');
  execute 'reset role';

  -- ====== Solo lettura ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.lmu_attendance where event_id = ev;
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 11 chi ha "Vedi" vede le presenze');
  update dsp.lmu_attendance set status = 'no' where event_id = ev;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 12 chi ha solo "Vedi" non modifica');
  ok := false;
  begin insert into dsp.lmu_events (name, week_start) values ('ZZ abusivo', date '2027-02-01'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 13 chi ha solo "Vedi" non crea eventi');
  execute 'reset role';

  -- ====== Amministratore ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  delete from dsp.lmu_events where id = ev;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 14 l''amministratore elimina (con presenze ed equipaggi)');
  execute 'reset role';
  select count(*) into n from dsp.lmu_attendance where event_id = ev;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 15 eliminato l''evento spariscono anche le presenze');
  select count(*) into n from dsp.audit_log where module = 'endurance' and table_name = 'lmu_attendance';
  r := r || ((case when n >= 2 then 'OK     ' else 'FALLITO' end) || ' 16 ogni modifica finisce nel registro operazioni');

  raise exception E'\n=== RISULTATO TEST LE MANS ULTIMATE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
