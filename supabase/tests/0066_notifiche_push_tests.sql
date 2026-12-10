-- =====================================================================
-- TEST NOTIFICHE PUSH ALLO STAFF (migrazione 0066)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); n int; t text; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"drivers","action":"view"},{"module":"drivers","action":"update"}]'::jsonb, 'test');

  -- 1-2: solo gli amministratori ricevono (anche uno staff con il permesso Piloti → Modifica no)
  ok := a1 in (select dsp.push_recipients('admin')) and g1 not in (select dsp.push_recipients('admin'));
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 riceve l''amministratore, non lo staff con il permesso');
  select count(*) into n from dsp.push_recipients('altro');
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 2 destinatari sconosciuti: nessuno');

  -- 3-5: registrazione del telefono
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  ok := dsp.push_register('tok-di-prova-0123456789-ABCDEFGH', 'android');
  select count(*) into n from dsp.push_devices where token = 'tok-di-prova-0123456789-ABCDEFGH' and user_id = a1;
  r := r || ((case when ok and n = 1 then 'OK     ' else 'FALLITO' end) || ' 3 l''amministratore registra il suo telefono');
  ok := dsp.push_register('corto');
  r := r || ((case when not ok then 'OK     ' else 'FALLITO' end) || ' 4 token non valido: rifiutato');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.push_devices;   -- vede solo i propri
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 5 ognuno vede solo i propri telefoni');
  perform dsp.push_register('tok-di-prova-0123456789-ABCDEFGH', 'android');   -- stesso telefono, altra persona
  execute 'reset role';
  select user_id::text into t from dsp.push_devices where token = 'tok-di-prova-0123456789-ABCDEFGH';
  r := r || ((case when t = g1::text then 'OK     ' else 'FALLITO' end) || ' 6 stesso telefono usato da un''altra persona: il token passa a lei');

  -- 7-8: una richiesta da accettare mette in coda la notifica per gli amministratori
  insert into dsp.discord_link_requests (discord_user_id, discord_name, typed_nickname, pending_action)
    values ('123456789012345678', 'prova#0001', 'ZZ_Nuovo', 'absent');
  select audience || '|' || page || '|' || title || '|' || body into t from dsp.push_outbox where kind = 'discord_link' order by created_at desc limit 1;
  r := r || ((case when t like 'admin|race_control/absences|Nuovo pilota su Discord da confermare|«ZZ_Nuovo» segna un''assenza%' then 'OK     ' else 'FALLITO' end)
             || ' 7 nuovo pilota su Discord: notifica in coda per gli amministratori (' || coalesce(t, '-') || ')');
  insert into dsp.driver_requests (profile_id, requested_nickname) values (g1, 'ZZ_Registrato');
  select count(*) into n from dsp.push_outbox where kind = 'driver_request' and page = 'registry/requests' and body like '«ZZ_Registrato»%';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 8 nuova richiesta di registrazione: notifica in coda');

  -- 9: anonimi e staff non leggono la coda
  begin
    execute 'set local role anon';
    perform count(*) from dsp.push_outbox;
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  execute 'reset role';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 9 la coda non si legge dall''esterno');

  raise exception E'\n=== RISULTATO TEST NOTIFICHE PUSH (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
