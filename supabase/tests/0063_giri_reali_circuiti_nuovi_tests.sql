-- =====================================================================
-- TEST GIRI REALI DEI CIRCUITI NUOVI (migrazione 0063)
-- Termina con un "errore voluto" che annulla i dati di prova e mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean; c uuid; n int;
begin
  ok := dsp.real_race_laps('Monza') = 53 and dsp.real_race_laps('São Paulo') = 71 and dsp.real_race_laps('Spa-Francorchamps') = 44
    and dsp.real_race_laps('Circuit Paul Ricard') = 53 and dsp.real_race_laps('Portimão') = 66;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 nomi riconosciuti (anche con accenti e trattini)');
  ok := dsp.real_race_laps('Spagna') is null and dsp.real_race_laps('Pista inventata') is null;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 nome sconosciuto: nessun valore (mai inventato)');
  insert into dsp.circuits (name, country) values ('Imola', 'Italia') returning id, race_laps into c, n;
  r := r || ((case when n = 63 then 'OK     ' else 'FALLITO' end) || ' 3 circuito nuovo: giri compilati da soli');
  update dsp.circuits set race_laps = 40 where id = c;
  update dsp.circuits set name = 'Imola (Enzo e Dino Ferrari)' where id = c;
  select race_laps into n from dsp.circuits where id = c;
  r := r || ((case when n = 40 then 'OK     ' else 'FALLITO' end) || ' 4 valore scritto dallo staff mai cambiato');
  select not has_function_privilege('anon', 'dsp.real_race_laps(text)', 'execute')
     and has_function_privilege('authenticated', 'dsp.real_race_laps(text)', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 permessi: solo utenti collegati');
  raise exception E'\n=== RISULTATO TEST GIRI REALI DEI CIRCUITI (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
