-- =====================================================================
-- TEST GIRI E NUOVE STATISTICHE (migrazione 0061)
-- Termina con un "errore voluto" che annulla i dati di prova e mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean; n int;
begin
  ok := dsp.result_laps(52, 'classified', 0, null) = 52;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 classificato a pieni giri: giri della gara');
  ok := dsp.result_laps(52, 'classified', 2, null) = 50;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 doppiato: giri della gara meno giri di ritardo');
  ok := dsp.result_laps(52, 'dnf', 0, null) is null and dsp.result_laps(52, 'dnf', 0, 31) = 31;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 ritirato: sconosciuto, oppure i giri scritti a mano');
  ok := dsp.result_laps(null, 'classified', 0, null) is null;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 senza giri della gara: sconosciuto (mai inventato)');
  begin
    update dsp.sessions set total_laps = 0 where id = (select id from dsp.sessions limit 1);
    ok := not exists (select 1 from dsp.sessions);
  exception when check_violation then ok := true;
  end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 giri della gara fuori misura rifiutati');
  select count(*) into n from dsp.driver_extra_stats();
  r := r || ('OK      6 statistiche di sempre calcolate (' || n || ' piloti visibili)');
  select not has_function_privilege('anon', 'dsp.driver_extra_stats(uuid, uuid, text)', 'execute')
     and has_function_privilege('authenticated', 'dsp.driver_extra_stats(uuid, uuid, text)', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 7 permessi: solo utenti collegati');
  raise exception E'\n=== RISULTATO TEST GIRI E STATISTICHE (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
