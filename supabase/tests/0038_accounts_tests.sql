-- =====================================================================
-- TEST ACCOUNT (migrazioni 0036, 0038)
-- Accesso con Discord/Google (codici di passaggio), richiesta di accesso dei piloti,
-- profilo e avatar.
-- Da eseguire nel SQL Editor DOPO la migrazione 0038.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); g1 uuid := gen_random_uuid();
  rid uuid; n int; ok boolean; v text; old_name text;
begin
  insert into auth.users (id, aud, role, email) values
    (u1, 'authenticated', 'authenticated', u1::text || '@test.local'),
    (u2, 'authenticated', 'authenticated', u2::text || '@test.local'),
    (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;          -- g1: staff attivo; u1, u2: nuovi account senza accesso
  insert into dsp.oauth_bridge (nonce_hash, code) values ('zz' || md5(random()::text), 'codice-segreto');

  -- ====================== CODICI DI ACCESSO DISCORD/GOOGLE (0036) ======================
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform 1 from dsp.oauth_bridge limit 1; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 i codici di accesso Discord/Google non sono leggibili dall''app (solo dal server)');
  ok := false;
  begin insert into dsp.oauth_bridge (nonce_hash, code) values ('zz-falso', 'x'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 ...né scrivibili');
  execute 'reset role';
  execute 'set local role anon';
  ok := false;
  begin perform 1 from dsp.oauth_bridge limit 1; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 ...e nemmeno da chi non ha fatto l''accesso');
  execute 'reset role';

  -- ====================== RICHIESTA DI ACCESSO DEL PILOTA (0036) ======================
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.request_driver_access('x'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 nickname troppo corto rifiutato');
  rid := dsp.request_driver_access('  ZZ   Pilota   Nuovo ', 'Nintendo', repeat('a', 800));
  execute 'reset role';
  select requested_nickname, (platform is null) and length(message) = 500 into v, ok from dsp.driver_requests where id = rid;
  r := r || ((case when v = 'ZZ Pilota Nuovo' and ok then 'OK     ' else 'FALLITO' end) || ' 05 la richiesta pulisce il nickname, ignora piattaforme non previste e tronca il messaggio a 500 caratteri');
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.request_driver_access('ZZ Di nuovo'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 06 una sola richiesta per account');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.request_driver_access('ZZ Staff'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 un account già attivo (staff) non può chiedere l''accesso da pilota');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.driver_requests where id = rid;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 08 un account non vede le richieste degli altri');
  execute 'reset role';

  -- ====================== PROFILO E AVATAR (0038) ======================
  select display_name into old_name from dsp.profiles where id = g1;
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  perform dsp.set_my_profile('  Mario ', 'Rossi', 'preset:helmet:#ff6b35');
  execute 'reset role';
  select first_name = 'Mario' and last_name = 'Rossi' and display_name = 'Mario Rossi' and avatar = 'preset:helmet:#ff6b35' into ok from dsp.profiles where id = g1;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 09 nome, cognome e avatar salvati; il nome visualizzato diventa "Nome Cognome"');
  select count(*) into n from dsp.profiles where id <> g1 and first_name = 'Mario';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 si modifica solo il proprio profilo');

  execute 'set local role authenticated';
  perform dsp.set_my_profile('', '', 'data:image/png;base64,iVBORw0KGgo=');
  execute 'reset role';
  select first_name is null and display_name = 'Mario Rossi' and avatar like 'data:image/png;base64,%' into ok from dsp.profiles where id = g1;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 foto come avatar accettata; nome vuoto non cancella il nome visualizzato');

  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.set_my_profile('A', 'B', 'https://sito-esterno.example/foto.png'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 12 avatar da indirizzo esterno rifiutato');
  ok := false;
  begin perform dsp.set_my_profile('A', 'B', 'data:image/svg+xml;base64,PHN2Zz4='); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 13 immagini SVG (possono contenere codice) rifiutate');
  ok := false;
  begin perform dsp.set_my_profile('A', 'B', 'data:image/png;base64,' || repeat('A', 150000)); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 14 foto troppo grande rifiutata');
  ok := false;
  begin perform dsp.set_my_profile(repeat('x', 61), 'B', null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 15 nome troppo lungo rifiutato');
  ok := false;
  begin update dsp.profiles set display_name = 'ZZ Hacker' where id <> g1; exception when others then ok := true; end;
  select count(*) into n from dsp.profiles where display_name = 'ZZ Hacker';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 16 non si possono cambiare i profili degli altri direttamente');
  execute 'reset role';

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.set_my_profile('A', 'B', null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 17 senza accesso non si modifica nessun profilo');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST ACCOUNT (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
