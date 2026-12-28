-- Test 0084: Balance of Performance LMU. Termina con un errore voluto che annulla i dati di prova.
do $$
declare r text[] := '{}'; bad boolean := false;
begin
  insert into dsp.lmu_bop (article_id, version, published_at, pdf_url, tracks) values ('prova', '9.9', now(), 'https://lemansultimate.com/x.pdf', '[{"circuito":"Prova"}]');
  begin
    insert into dsp.lmu_bop (article_id, version, published_at, pdf_url, tracks) values ('vuoto', '9.9', now(), 'https://lemansultimate.com/x.pdf', '[]');
  exception when check_violation then bad := true; end;
  r := r || ((case when bad then 'OK     ' else 'FALLITO' end) || ' 1 documento vuoto rifiutato');
  r := r || ((case when has_table_privilege('authenticated', 'dsp.lmu_bop', 'select') and not has_table_privilege('authenticated', 'dsp.lmu_bop', 'insert')
                     and not has_table_privilege('authenticated', 'dsp.lmu_bop', 'update') and not has_table_privilege('authenticated', 'dsp.lmu_bop', 'delete')
                     and not has_table_privilege('anon', 'dsp.lmu_bop', 'select') and has_table_privilege('service_role', 'dsp.lmu_bop', 'insert') then 'OK     ' else 'FALLITO' end) || ' 2 si legge nell''app, scrive solo la funzione server');
  r := r || ((case when (select count(*) from cron.job where jobname = 'dsp-lmu-bop') = 1 then 'OK     ' else 'FALLITO' end) || ' 3 controllo ogni ora programmato');
  raise exception E'\n=== RISULTATO TEST BOP LMU (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
