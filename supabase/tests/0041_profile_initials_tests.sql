-- =====================================================================
-- TEST INIZIALI SU UN COLORE (migrazione 0041)
-- Da eseguire nel SQL Editor DOPO la migrazione 0041.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  g1 uuid := gen_random_uuid(); ok boolean;
begin
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  perform dsp.set_my_profile('Mario', 'Rossi', 'initials:#3b82f6');
  execute 'reset role';
  select avatar = 'initials:#3b82f6' into ok from dsp.profiles where id = g1;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 le iniziali si salvano su un colore a scelta');
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.set_my_profile('Mario', 'Rossi', 'initials:blu'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 colore non valido rifiutato');
  ok := false;
  begin perform dsp.set_my_profile('Mario', 'Rossi', 'initials:#3b82f6;background:url(x)'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 nessun testo in più dopo il colore');
  ok := true;
  begin perform dsp.set_my_profile('Mario', 'Rossi', 'preset:helmet:#ff6a3d'); perform dsp.set_my_profile('Mario', 'Rossi', null); exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 icone e avatar vuoto funzionano come prima');
  execute 'reset role';
  raise exception E'\n=== RISULTATO TEST INIZIALI SU UN COLORE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
