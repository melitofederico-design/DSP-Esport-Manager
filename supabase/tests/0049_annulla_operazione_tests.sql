-- =====================================================================
-- TEST ANNULLA OPERAZIONE (migrazione 0049)
-- Da eseguire nel SQL Editor DOPO la migrazione 0049.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gs uuid := gen_random_uuid(); d uuid; d2 uuid;
  u1 bigint; u2 bigint; u3 bigint; del bigint; ins bigint; usr bigint;
  ok boolean; t text; n int;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (gs, 'authenticated', 'authenticated', gs::text || '@test.local');
  update dsp.profiles set active = true where id = gs;
  perform dsp.admin_set_permissions(a1, gs, '[{"module":"drivers","action":"view"},{"module":"drivers","action":"update"}]'::jsonb, 'test');
  select max(id) into usr from dsp.audit_log where module = 'users';

  -- tutto come amministratore, con il registro attivo
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  insert into dsp.drivers (nickname, notes) values ('ZZ_Annulla', 'prima') returning id into d;
  select max(id) into ins from dsp.audit_log where table_name = 'drivers' and row_id = d::text and operation = 'INSERT';
  update dsp.drivers set notes = 'dopo' where id = d;
  select max(id) into u1 from dsp.audit_log where table_name = 'drivers' and row_id = d::text and operation = 'UPDATE';

  -- 1 una modifica si annulla e i dati tornano come prima
  t := dsp.undo_audit(u1, 'prova');
  r := r || ((case when (select notes from dsp.drivers where id = d) = 'prima' then 'OK     ' else 'FALLITO' end) || ' 1 modifica annullata: ' || t);
  -- 2 l'annullamento resta nel registro, con il motivo
  r := r || ((case when exists (select 1 from dsp.audit_log where row_id = d::text and reason like 'Annullata l''operazione n. ' || u1 || '%prova')
    then 'OK     ' else 'FALLITO' end) || ' 2 l''annullamento è registrato con il motivo');
  -- 3 la stessa modifica non si annulla due volte
  ok := false;
  begin perform dsp.undo_audit(u1); exception when others then ok := sqlerrm like '%cambiata di nuovo%'; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 una modifica già annullata non si annulla di nuovo');

  -- 4 con modifiche più recenti si annulla prima l'ultima
  update dsp.drivers set notes = 'B' where id = d;
  select max(id) into u2 from dsp.audit_log where table_name = 'drivers' and row_id = d::text and operation = 'UPDATE';
  update dsp.drivers set notes = 'C' where id = d;
  select max(id) into u3 from dsp.audit_log where table_name = 'drivers' and row_id = d::text and operation = 'UPDATE';
  ok := false;
  begin perform dsp.undo_audit(u2); exception when others then ok := true; end;
  r := r || ((case when ok and (select notes from dsp.drivers where id = d) = 'C' then 'OK     ' else 'FALLITO' end) || ' 4 non sovrascrive una modifica fatta dopo');
  perform dsp.undo_audit(u3);
  r := r || ((case when (select notes from dsp.drivers where id = d) = 'B' then 'OK     ' else 'FALLITO' end) || ' 5 annullando l''ultima si torna al valore precedente');

  -- 6 la creazione modificata dopo non si annulla; 7 una eliminazione sì
  ok := false;
  begin perform dsp.undo_audit(ins); exception when others then ok := true; end;
  r := r || ((case when ok and exists (select 1 from dsp.drivers where id = d) then 'OK     ' else 'FALLITO' end) || ' 6 una riga creata e poi modificata non si cancella');
  delete from dsp.drivers where id = d;
  select max(id) into del from dsp.audit_log where table_name = 'drivers' and row_id = d::text and operation = 'DELETE';
  perform dsp.undo_audit(del);
  r := r || ((case when (select notes from dsp.drivers where id = d) = 'B' then 'OK     ' else 'FALLITO' end) || ' 7 una riga eliminata viene ripristinata');

  -- 8 una creazione non toccata dopo si annulla
  insert into dsp.drivers (nickname) values ('ZZ_Annulla2') returning id into d2;
  select max(id) into ins from dsp.audit_log where table_name = 'drivers' and row_id = d2::text and operation = 'INSERT';
  perform dsp.undo_audit(ins);
  r := r || ((case when not exists (select 1 from dsp.drivers where id = d2) then 'OK     ' else 'FALLITO' end) || ' 8 creazione annullata: la riga sparisce');

  -- 9 utenti e permessi non si annullano da qui
  ok := false;
  begin perform dsp.undo_audit(usr); exception when others then ok := sqlerrm like '%Utenti e permessi%'; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 9 utenti e permessi esclusi');

  -- 10 chi non è amministratore non può annullare
  perform set_config('request.jwt.claims', json_build_object('sub', gs, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gs::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.undo_audit(del); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 solo gli amministratori');
  execute 'reset role';

  -- 11 non si chiama senza accesso
  r := r || ((case when not has_function_privilege('anon', 'dsp.undo_audit(bigint, text)', 'execute') then 'OK     ' else 'FALLITO' end) || ' 11 chiusa agli utenti non connessi');

  raise exception E'\n=== RISULTATO TEST ANNULLA OPERAZIONE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
