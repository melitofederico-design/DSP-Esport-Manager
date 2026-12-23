-- Test 0081: registro dei benvenuti. Termina con un errore voluto che annulla i dati di prova.
do $$
declare r text[] := '{}'; doppio boolean := false;
begin
  insert into dsp.discord_benvenuti (user_id) values ('zz_prova');
  begin insert into dsp.discord_benvenuti (user_id) values ('zz_prova'); exception when unique_violation then doppio := true; end;
  r := r || ((case when doppio then 'OK     ' else 'FALLITO' end) || ' 1 un solo benvenuto per persona');
  r := r || ((case when not has_table_privilege('authenticated', 'dsp.discord_benvenuti', 'select')
                     and not has_table_privilege('anon', 'dsp.discord_benvenuti', 'select')
                     and has_table_privilege('service_role', 'dsp.discord_benvenuti', 'insert') then 'OK     ' else 'FALLITO' end) || ' 2 registro riservato al bot');
  raise exception E'\n=== RISULTATO TEST BENVENUTO (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
