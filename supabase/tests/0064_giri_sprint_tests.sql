-- =====================================================================
-- TEST GIRI DELLE SPRINT (migrazione 0064)
-- Termina con un "errore voluto" che mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean;
begin
  ok := dsp.auto_laps('sprint', 53, 100) = 18 and dsp.auto_laps('sprint', 71, 100) = 24
    and dsp.auto_laps('sprint', 52, 100) = 17 and dsp.auto_laps('sprint', 44, 100) = 15;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 Sprint vera = un terzo della gara (come le Sprint reali)');
  ok := dsp.auto_laps('sprint', 53, 50) = 9 and dsp.auto_laps('sprint', 71, 50) = 12;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 Sprint al 50%, per eccesso (Monza 9, Interlagos 12)');
  ok := dsp.auto_laps('race', 53, 50) = 27 and dsp.auto_laps('sprint', null, 50) is null and dsp.auto_laps('qualifying', 53, 50) is null;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 Gara invariata; senza giri o altre sessioni: nessun calcolo');
  raise exception E'\n=== RISULTATO TEST GIRI DELLE SPRINT (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
