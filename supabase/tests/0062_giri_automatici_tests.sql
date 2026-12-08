-- =====================================================================
-- TEST GIRI AUTOMATICI (migrazione 0062)
-- Termina con un "errore voluto" che annulla i dati di prova e mostra il risultato.
-- =====================================================================
do $$
declare r text[] := '{}'; ok boolean; s uuid; t int; t2 int;
begin
  ok := dsp.auto_laps('race', 53, 50) = 27 and dsp.auto_laps('race', 58, 50) = 29 and dsp.auto_laps('race', 72, 50) = 36;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 gara al 50%: metà dei giri reali, per eccesso (Monza 53 → 27)');
  ok := dsp.auto_laps('sprint', 53, 50) is null and dsp.auto_laps('race', null, 50) is null;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 Sprint o circuito senza giri: nessun calcolo (mai inventati)');
  ok := (select bool_and(race_length_pct = 50) from dsp.championships) is not false;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 campionati esistenti al 50%');
  select se.id into s from dsp.sessions se join dsp.events ev on ev.id = se.event_id where se.kind = 'race' limit 1;
  if s is not null then
    update dsp.circuits set race_laps = 60 where id = (select circuit_id from dsp.events ev join dsp.sessions se on se.event_id = ev.id where se.id = s);
    update dsp.sessions set total_laps = null where id = s;
    t := dsp.session_total_laps(s);
    update dsp.sessions set total_laps = 33 where id = s;
    t2 := dsp.session_total_laps(s);
    ok := (t = 30 or (select circuit_id from dsp.events ev join dsp.sessions se on se.event_id = ev.id where se.id = s) is null) and t2 = 33;
  else ok := true; end if;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 giri della sessione: calcolati, ma quelli scritti a mano vincono');
  begin
    update dsp.championships set race_length_pct = 0 where id = (select id from dsp.championships limit 1);
    ok := not exists (select 1 from dsp.championships);
  exception when check_violation then ok := true;
  end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 lunghezza gare fuori misura rifiutata');
  select not has_function_privilege('anon', 'dsp.session_total_laps(uuid)', 'execute')
     and has_function_privilege('authenticated', 'dsp.session_total_laps(uuid)', 'execute')
     and not has_function_privilege('anon', 'dsp.auto_laps(text, integer, integer)', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 6 permessi: solo utenti collegati');
  raise exception E'\n=== RISULTATO TEST GIRI AUTOMATICI (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
