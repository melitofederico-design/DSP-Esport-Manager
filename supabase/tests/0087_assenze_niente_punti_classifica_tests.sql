-- Test 0087: il superamento delle assenze non toglie più punti in classifica. Termina con un errore voluto.
-- Il comportamento con gare e risultati è nel test 0011 (punti 04, 07, 09), rieseguito dopo questa migrazione.
do $$
declare r text[] := '{}'; f text := 'dsp.absence_proposals(uuid, uuid)'; t text;
begin
  t := pg_get_functiondef(f::regprocedure);
  r := r || ((case when t !~ '-10' and t !~ '''over_limit''' and t like '%Superate le %' then 'OK     ' else 'FALLITO' end) || ' 1 niente -10 punti, resta l''avviso allo staff');
  r := r || ((case when has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') then 'OK     ' else 'FALLITO' end) || ' 2 permessi invariati');
  raise exception E'\n=== RISULTATO TEST SUPERAMENTO ASSENZE (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
