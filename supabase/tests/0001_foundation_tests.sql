-- =====================================================================
-- TEST FASE 1 - permessi, limite admin, registro operazioni
-- Si esegue nel SQL Editor di Supabase. Crea utenti finti e alla fine
-- ANNULLA TUTTO. Per questo il risultato compare come un "errore":
-- è voluto, il testo dell'errore contiene l'elenco dei test (OK / FALLITO).
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); a3 uuid := gen_random_uuid();
  a4 uuid := gen_random_uuid(); a5 uuid := gen_random_uuid(); a6 uuid := gen_random_uuid();
  g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  n int; ok boolean; i int; u uuid;
begin
  -- Utenti finti in Authentication (il trigger crea i profili inattivi)
  foreach u in array array[a1,a2,a3,a4,a5,a6,g1,g2] loop
    insert into auth.users (id, aud, role, email)
    values (u, 'authenticated', 'authenticated', u::text || '@test.local');
  end loop;

  -- Nuovo utente: deve essere inattivo e guest
  select count(*) into n from dsp.profiles where id = a1 and role = 'guest' and not active;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 01 nuovo utente creato inattivo e guest');

  -- 5 admin consentiti
  foreach u in array array[a1,a2,a3,a4,a5] loop
    update dsp.profiles set role = 'admin', active = true where id = u;
  end loop;
  select count(*) into n from dsp.profiles where role = 'admin';
  r := r || ((case when n = 5 then 'OK     ' else 'FALLITO' end) || ' 02 cinque amministratori creati');

  -- Il sesto admin deve essere rifiutato
  ok := false;
  begin
    update dsp.profiles set role = 'admin', active = true where id = a6;
  exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 il sesto amministratore viene rifiutato');

  -- Guest g1: attivo, con permesso results/create (via funzione privilegiata)
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"results","action":"view"},{"module":"results","action":"create"}]'::jsonb, 'test');
  -- g2 resta inattivo con un permesso
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"results","action":"view"}]'::jsonb, 'test');

  -- Modulo non valido rifiutato
  ok := false;
  begin
    perform dsp.admin_set_permissions(a1, g1, '[{"module":"users","action":"view"}]'::jsonb, 'test');
  exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 non si può assegnare il modulo "users" a un guest');

  -- Un non-admin non può usare le funzioni privilegiate
  ok := false;
  begin
    perform dsp.admin_set_permissions(g1, g1, '[{"module":"results","action":"delete"}]'::jsonb, 'test');
  exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 un guest non può darsi permessi (funzione server)');

  -- Il registro ha registrato chi ha cambiato i permessi
  select count(*) into n from dsp.audit_log where actor_id = a1 and table_name = 'permissions' and reason = 'test';
  r := r || ((case when n >= 1 then 'OK     ' else 'FALLITO' end) || ' 06 il registro riporta l''amministratore che ha cambiato i permessi');

  -- Registro immutabile (anche per chi ha accesso al database)
  ok := false;
  begin update dsp.audit_log set reason = 'manomesso'; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 il registro non si può modificare');
  ok := false;
  begin delete from dsp.audit_log; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 il registro non si può cancellare');

  -- ====== Da qui si simula l'app: utente guest g1 ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';

  select count(*) into n from dsp.profiles;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 09 il guest vede solo il proprio profilo (vede ' || n || ')');

  ok := false;
  begin update dsp.profiles set role = 'admin' where id = g1; exception when others then ok := true; end;
  select count(*) into n from dsp.profiles where id = g1 and role = 'admin';
  r := r || ((case when ok and n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 il guest non può promuoversi ad amministratore');

  ok := false;
  begin insert into dsp.permissions (user_id, module, action) values (g1, 'results', 'delete'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 il guest non può assegnarsi permessi');

  ok := false;
  begin insert into dsp.audit_log (module, operation) values ('x', 'falso'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 12 il guest non può scrivere nel registro');

  select count(*) into n from dsp.audit_log;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 il guest senza permesso "audit" non legge il registro');

  ok := false;
  begin perform dsp.admin_set_permissions(g1, g1, '[]'::jsonb, 'x'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 14 il guest non può chiamare le funzioni riservate al server');

  r := r || ((case when dsp.has_permission('results','create') then 'OK     ' else 'FALLITO' end) || ' 15 permesso concesso: results/create');
  r := r || ((case when not dsp.has_permission('results','delete') then 'OK     ' else 'FALLITO' end) || ' 16 permesso non concesso: results/delete');
  r := r || ((case when not dsp.has_permission('penalties','view') then 'OK     ' else 'FALLITO' end) || ' 17 permesso non concesso: penalties/view');
  execute 'reset role';

  -- ====== Utente inattivo g2 ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  r := r || ((case when not dsp.has_permission('results','view') then 'OK     ' else 'FALLITO' end) || ' 18 un utente disattivato non ha alcun permesso');
  execute 'reset role';

  -- ====== Admin a1 ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.profiles;
  r := r || ((case when n >= 8 then 'OK     ' else 'FALLITO' end) || ' 19 l''amministratore vede tutti i profili (' || n || ')');
  r := r || ((case when dsp.has_permission('penalties','delete') then 'OK     ' else 'FALLITO' end) || ' 20 l''amministratore ha accesso completo');
  select count(*) into n from dsp.audit_log;
  r := r || ((case when n > 0 then 'OK     ' else 'FALLITO' end) || ' 21 l''amministratore legge il registro');
  execute 'reset role';

  -- ====== Ultimo admin protetto ======
  foreach u in array array[a2,a3,a4,a5] loop
    update dsp.profiles set role = 'guest' where id = u;
  end loop;
  ok := false;
  begin update dsp.profiles set active = false where id = a1; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 22 l''ultimo amministratore non si può disattivare');
  ok := false;
  begin delete from dsp.profiles where id = a1; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 23 l''ultimo amministratore non si può eliminare');

  -- Annulla tutto e mostra il risultato
  raise exception E'\n=== RISULTATO TEST (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
