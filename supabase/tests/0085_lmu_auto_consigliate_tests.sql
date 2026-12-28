-- Test 0085: dati per le auto consigliate LMU. Termina con un errore voluto che annulla i dati di prova.
do $$
declare r text[] := '{}'; bad boolean := false;
begin
  insert into dsp.lmu_car_form (circuito, classe, auto) values ('Prova', 'LMGT3', '[]');
  begin
    insert into dsp.lmu_car_form (circuito, classe, auto) values ('Prova', 'ALTRA', '[]');
  exception when check_violation then bad := true; end;
  r := r || ((case when bad then 'OK     ' else 'FALLITO' end) || ' 1 classe sconosciuta rifiutata');
  r := r || ((case when has_table_privilege('authenticated', 'dsp.lmu_car_form', 'select') and not has_table_privilege('authenticated', 'dsp.lmu_car_form', 'insert')
                     and not has_table_privilege('authenticated', 'dsp.lmu_car_form', 'update') and not has_table_privilege('anon', 'dsp.lmu_car_form', 'select')
                     and has_table_privilege('service_role', 'dsp.lmu_car_form', 'insert') then 'OK     ' else 'FALLITO' end) || ' 2 si legge nell''app, scrive solo la funzione server');
  raise exception E'\n=== RISULTATO TEST AUTO CONSIGLIATE LMU (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
