-- =====================================================================
-- TEST TESTI DEL MESSAGGIO E ALTRI NOMI DEI PILOTI (migrazione 0057)
-- Da eseguire nel SQL Editor DOPO la migrazione 0057.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; o1 uuid; o2 uuid; lr uuid; m text; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  insert into dsp.drivers (nickname) values ('ZZ_Gioco_Uno') returning id into o1;
  insert into dsp.drivers (nickname) values ('ZZ_Gioco_Due') returning id into o2;

  -- 1 conferma del collegamento: nome Discord e nickname scritto diventano alias
  insert into dsp.discord_link_requests (discord_user_id, discord_name, typed_nickname) values ('223456789012345678', 'ZZ Discord Uno', 'zz uno') returning id into lr;
  m := dsp.discord_link_decide(lr, o1, true);
  select count(*) = 2 into ok from dsp.driver_aliases where driver_id = o1 and lower(alias) in ('zz discord uno', 'zz uno');
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 nome Discord e nickname scritto salvati come altri nomi');

  -- 2 un nome uguale al nickname di un altro pilota non diventa alias; nomi uguali tra loro una volta sola
  insert into dsp.discord_link_requests (discord_user_id, discord_name, typed_nickname) values ('323456789012345678', 'ZZ_Gioco_Uno', 'ZZ_Gioco_Uno') returning id into lr;
  m := dsp.discord_link_decide(lr, o2, true);
  select not exists (select 1 from dsp.driver_aliases where driver_id = o2) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 nessun alias che confonde due piloti');

  -- 3 alias già di un altro pilota: la conferma non si blocca
  insert into dsp.discord_link_requests (discord_user_id, typed_nickname) values ('423456789012345678', 'zz uno') returning id into lr;
  update dsp.drivers set discord_user_id = null where id = o2;
  m := dsp.discord_link_decide(lr, o2, true);
  select (select discord_user_id from dsp.drivers where id = o2) = '423456789012345678' into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 conferma riuscita anche con alias già usato');

  -- 4 scollegare un pilota
  m := dsp.discord_unlink(o2);
  select (select discord_user_id from dsp.drivers where id = o2) is null into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 pilota scollegato da Discord');

  -- 5 testi troppo lunghi rifiutati
  ok := false;
  begin update dsp.availability_settings set btn_absent = repeat('x', 61) where id = 1; exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 scritta del pulsante oltre 60 caratteri rifiutata');

  -- 6 permessi
  select not has_function_privilege('anon', 'dsp.discord_unlink(uuid)', 'execute')
     and has_column_privilege('authenticated', 'dsp.availability_settings', 'msg_intro', 'update') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 6 permessi delle nuove funzioni e colonne');

  raise exception E'\n=== RISULTATO TEST TESTI E ALTRI NOMI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
