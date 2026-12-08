-- =====================================================================
-- TEST CONTROLLI DI COERENZA E BONUS DSP (migrazione 0059)
-- Il controllo completo dei punti PNG è nel test 0044 (rieseguito nel secondo giro):
-- qui si controlla che la nuova condizione ci sia e che i permessi siano rimasti giusti.
-- Termina con un "errore voluto" che mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean;
begin
  select pg_get_functiondef('dsp.data_consistency_checks'::regproc) like '%bonus_points > 0 and base_points = png_points%' into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 il solo bonus DSP non è più segnalato come differenza dal PNG');
  select not has_function_privilege('anon', 'dsp.data_consistency_checks()', 'execute')
     and has_function_privilege('authenticated', 'dsp.data_consistency_checks()', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 permessi invariati');
  raise exception E'\n=== RISULTATO TEST BONUS DSP (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
