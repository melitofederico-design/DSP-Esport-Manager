-- Test 0080: impostazioni e tabella dell'ingresso guidato. Termina con un errore voluto che annulla i dati di prova.
do $$
declare r text[] := '{}'; n int; bad boolean := false;
begin
  select count(*) into n from dsp.discord_ingresso_settings where id = 1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 1 impostazioni presenti');
  begin
    update dsp.discord_ingresso_settings set mode = 'altro' where id = 1;
  exception when check_violation then bad := true; end;
  r := r || ((case when bad then 'OK     ' else 'FALLITO' end) || ' 2 modalità sconosciuta rifiutata');
  r := r || ((case when not has_table_privilege('authenticated', 'dsp.discord_ingressi', 'select')
                     and not has_table_privilege('anon', 'dsp.discord_ingressi', 'select')
                     and not has_table_privilege('authenticated', 'dsp.discord_ingresso_settings', 'select')
                     and has_table_privilege('service_role', 'dsp.discord_ingressi', 'insert')
                     and has_table_privilege('service_role', 'dsp.discord_ingresso_settings', 'select') then 'OK     ' else 'FALLITO' end) || ' 3 tabelle riservate al bot');
  raise exception E'\n=== RISULTATO TEST INGRESSO GUIDATO (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
