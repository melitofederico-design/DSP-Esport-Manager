-- =====================================================================
-- TEST "RENDI VERDE A MANO" IN SALUTE DEL SISTEMA (migrazione 0058)
-- Da eseguire nel SQL Editor DOPO la migrazione 0058.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; u1 uuid; ok boolean; n int;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);

  -- 1 un amministratore segna verde una voce per 7 giorni
  perform dsp.health_ack('verdicts', 'bad', 7, ' decise su Discord ');
  select count(*) = 1 into ok from dsp.health_acks
   where key = 'verdicts' and level = 'bad' and note = 'decise su Discord' and acked_by = a1
     and until between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 voce segnata verde per 7 giorni');

  -- 2 rifarlo aggiorna la stessa riga
  perform dsp.health_ack('verdicts', 'warn', 1, null);
  select count(*) into n from dsp.health_acks where key = 'verdicts';
  select n = 1 and (select level = 'warn' and note is null from dsp.health_acks where key = 'verdicts') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 nuova scelta sostituisce la precedente');

  -- 3 durata fuori dai limiti rifiutata
  ok := false;
  begin perform dsp.health_ack('http', 'warn', 91, null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 durata oltre 90 giorni rifiutata');

  -- 4 togliere il verde
  perform dsp.health_unack('verdicts');
  select not exists (select 1 from dsp.health_acks where key = 'verdicts') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 verde a mano tolto');

  -- 5 chi non è amministratore non può
  u1 := gen_random_uuid();
  insert into auth.users (id, aud, role, email) values (u1, 'authenticated', 'authenticated', u1::text || '@test.local');
  update dsp.profiles set role = 'guest' where id = u1;
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u1::text, true);
  ok := false;
  begin perform dsp.health_ack('http', 'warn', 1, null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 un utente non amministratore non può segnare verde');

  -- 6 permessi
  select not has_function_privilege('anon', 'dsp.health_ack(text, text, int, text)', 'execute')
     and not has_function_privilege('anon', 'dsp.health_unack(text)', 'execute')
     and not has_table_privilege('authenticated', 'dsp.health_acks', 'insert')
     and has_table_privilege('authenticated', 'dsp.health_acks', 'select') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 6 permessi della tabella e delle funzioni');

  raise exception E'\n=== RISULTATO TEST VERDE A MANO (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
