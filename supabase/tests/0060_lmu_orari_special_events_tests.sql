-- =====================================================================
-- TEST ORARI DEGLI SPECIAL EVENTS LMU (migrazione 0060)
-- Termina con un "errore voluto" che annulla i dati di prova e mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean; a uuid; b uuid; c uuid; n int;
begin
  insert into dsp.lmu_events (name, track, duration_hours, week_start) values ('Prova 6 Ore', null, 6, '2031-01-07') returning id into a;
  insert into dsp.lmu_events (name, track, duration_hours, week_start, slots) values ('Prova 4 Ore', 'Monza', 4, '2031-01-14', '{"Sab 14:00"}') returning id into b;
  insert into dsp.lmu_events (name, track, duration_hours, week_start, status) values ('Prova chiusa', 'Imola', 8, '2031-01-21', 'completed') returning id into c;
  n := dsp.lmu_fill_slots('[
    {"week_start":"2031-01-07","duration_hours":6,"track":"Spa","slots":["Ven 03:00","Ven 08:00"]},
    {"week_start":"2031-01-14","duration_hours":4,"track":"Monza","slots":["Ven 03:00"]},
    {"week_start":"2031-01-21","duration_hours":8,"track":"Imola","slots":["Ven 03:00"]}]'::jsonb);
  select slots = '{"Ven 03:00","Ven 08:00"}' from dsp.lmu_events where id = a into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 fasce vuote riempite (stessa settimana e durata)');
  select slots = '{"Sab 14:00"}' from dsp.lmu_events where id = b into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 fasce già presenti non toccate');
  select cardinality(slots) = 0 from dsp.lmu_events where id = c into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 eventi non "In programma" non toccati');
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 4 conteggio eventi aggiornati');
  select not has_function_privilege('anon', 'dsp.lmu_fill_slots(jsonb)', 'execute')
     and not has_function_privilege('authenticated', 'dsp.lmu_fill_slots(jsonb)', 'execute')
     and has_function_privilege('service_role', 'dsp.lmu_fill_slots(jsonb)', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 solo la funzione server può usarla');
  raise exception E'\n=== RISULTATO TEST ORARI SPECIAL EVENTS (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
