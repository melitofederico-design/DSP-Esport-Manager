-- =====================================================================
-- TEST CONTATTI PILOTI - solo gli amministratori vedono email e telefoni
-- Da eseguire nel SQL Editor DOPO la migrazione 0006. Crea dati finti e
-- alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); dr uuid; ct uuid;
  n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  if a1 is null then
    a1 := gen_random_uuid();
    insert into auth.users (id, aud, role, email) values (a1, 'authenticated', 'authenticated', a1::text || '@test.local');
    update dsp.profiles set role = 'admin', active = true where id = a1;
  end if;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  -- Guest con TUTTI i permessi sui piloti e sul registro operazioni
  perform dsp.admin_set_permissions(a1, g1,
    '[{"module":"drivers","action":"view"},{"module":"drivers","action":"create"},{"module":"drivers","action":"update"},
      {"module":"drivers","action":"delete"},{"module":"drivers","action":"approve"},{"module":"audit","action":"view"}]'::jsonb, 'test');

  -- ====== Amministratore ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  ok := true;
  begin
    insert into dsp.drivers (nickname) values ('ZZ_Test_Contatti') returning id into dr;
    insert into dsp.driver_contacts (driver_id, email, phone) values (dr, 'zz-prova@test.invalid', '0000-TEST-111') returning id into ct;
    update dsp.driver_contacts set phone = '0000-TEST-222' where id = ct;
  exception when others then ok := false; r := r || ('        errore: ' || sqlerrm); end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 l''amministratore inserisce e modifica i contatti');
  select count(*) into n from dsp.driver_contacts where id = ct and email = 'zz-prova@test.invalid' and phone = '0000-TEST-222';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 02 l''amministratore legge email e telefono');
  ok := false;
  begin insert into dsp.driver_contacts (driver_id, email) values (dr, 'doppio@test.invalid'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 un solo contatto per pilota');
  execute 'reset role';

  -- ====== Guest con tutti i permessi su Piloti ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.drivers where id = dr;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 04 il guest vede il pilota...');
  select count(*) into n from dsp.driver_contacts;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 05 ...ma non vede NESSUN contatto (ne vede ' || n || ')');
  update dsp.driver_contacts set email = 'manomesso@test.invalid' where id = ct;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 06 il guest non modifica i contatti');
  delete from dsp.driver_contacts where id = ct;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 il guest non elimina i contatti');
  ok := false;
  begin insert into dsp.driver_contacts (driver_id, email) values (gen_random_uuid(), 'x@test.invalid'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 il guest non inserisce contatti');
  select count(*) into n from dsp.audit_log
   where coalesce(old_value::text, '') || coalesce(new_value::text, '') like '%zz-prova@test.invalid%'
      or coalesce(old_value::text, '') || coalesce(new_value::text, '') like '%0000-TEST-%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 nel registro operazioni non compaiono email né telefoni');
  select count(*) into n from dsp.audit_log where table_name = 'driver_contacts' and row_id = dr::text and actor_id = a1;
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 10 il registro riporta chi ha toccato i contatti (' || n || ' operazioni)');
  execute 'reset role';

  -- Eliminando il pilota spariscono anche i suoi contatti
  delete from dsp.drivers where id = dr;
  select count(*) into n from dsp.driver_contacts where id = ct;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 11 eliminando un pilota si eliminano anche i suoi contatti');

  r := r || ('INFO    contatti reali presenti: ' || (select count(*) from dsp.driver_contacts));

  raise exception E'\n=== RISULTATO TEST CONTATTI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
