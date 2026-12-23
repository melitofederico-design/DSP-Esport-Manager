-- Test 0082: presenze LMU da Discord. Termina con un errore voluto che annulla i dati di prova.
do $$
declare
  r text[] := '{}'; ev uuid; d1 uuid; d2 uuid; j jsonb; a dsp.lmu_attendance; n int;
  u1 text := '900000000000000001'; u2 text := '900000000000000002';
begin
  insert into dsp.lmu_events (name, week_start, duration_hours, classes, slots) values ('Prova 0082', '2031-01-07', 8, '{Hypercar,WEC LMP2,LMGT3}', '{Sab 13:00,Sab 19:00,Dom 13:00}') returning id into ev;
  insert into dsp.drivers (nickname, discord_user_id) values ('PROVA_0082_A', u1) returning id into d1;
  insert into dsp.drivers (nickname) values ('PROVA_0082_B') returning id into d2;

  j := dsp.lmu_discord_answer(ev, u1, 'A', 'yes', '{LMGT3,Hypercar,Inventata}', '{Dom 13:00,Sab 19:00,Lun 99:99}');
  select * into a from dsp.lmu_attendance where event_id = ev and driver_id = d1;
  r := r || ((case when j = '{"linked": true}' and a.classes = '{Hypercar,LMGT3}' and a.class = 'Hypercar' and a.slots = '{Sab 19:00,Dom 13:00}' then 'OK     ' else 'FALLITO' end) || ' 1 pilota collegato: più classi e più orari, solo valori dell''evento');

  j := dsp.lmu_discord_answer(ev, u2, 'Nome Discord', 'maybe', '{WEC LMP2}', '{Sab 13:00}');
  select count(*) into n from dsp.lmu_discord_list(ev) where name = 'Nome Discord' and status = 'maybe';
  r := r || ((case when j = '{"linked": false}' and n = 1 then 'OK     ' else 'FALLITO' end) || ' 2 chi non è collegato viene contato lo stesso');

  update dsp.drivers set discord_user_id = u2 where id = d2;
  select * into a from dsp.lmu_attendance where event_id = ev and driver_id = d2;
  select count(*) into n from dsp.lmu_discord_list(ev);
  r := r || ((case when a.status = 'maybe' and a.classes = '{WEC LMP2}' and n = 2 then 'OK     ' else 'FALLITO' end) || ' 3 collegato dallo staff: la risposta entra nelle presenze, senza doppioni');

  update dsp.lmu_attendance set notes = 'x', class = 'Hypercar' where event_id = ev and driver_id = d1;
  select * into a from dsp.lmu_attendance where event_id = ev and driver_id = d1;
  r := r || ((case when a.classes = '{Hypercar,LMGT3}' then 'OK     ' else 'FALLITO' end) || ' 4 app vecchia che salva senza cambiare classe: le classi restano');
  update dsp.lmu_attendance set class = 'LMGT3' where event_id = ev and driver_id = d1;
  select * into a from dsp.lmu_attendance where event_id = ev and driver_id = d1;
  r := r || ((case when a.classes = '{LMGT3}' then 'OK     ' else 'FALLITO' end) || ' 5 app vecchia che cambia classe: vale la nuova');

  j := dsp.lmu_discord_answer(ev, u1, 'A', 'no', '{Hypercar}', '{Sab 13:00}');
  select * into a from dsp.lmu_attendance where event_id = ev and driver_id = d1;
  r := r || ((case when a.status = 'no' and a.classes = '{}' and a.class is null and a.slots = '{}' then 'OK     ' else 'FALLITO' end) || ' 6 "No": classi e orari vuoti');

  update dsp.lmu_events set status = 'completed' where id = ev;
  r := r || ((case when dsp.lmu_discord_answer(ev, u1, 'A', 'yes', '{}', '{}') ? 'error' then 'OK     ' else 'FALLITO' end) || ' 7 evento chiuso: risposta rifiutata');

  r := r || ((case when not has_table_privilege('authenticated', 'dsp.lmu_discord_answers', 'select')
                     and not has_function_privilege('authenticated', 'dsp.lmu_discord_answer(uuid,text,text,text,text[],text[])', 'execute')
                     and not has_function_privilege('authenticated', 'dsp.lmu_discord_list(uuid)', 'execute')
                     and not has_function_privilege('anon', 'dsp.pilota_set_lmu_classes(uuid,text,text[],text[],text)', 'execute')
                     and has_table_privilege('service_role', 'dsp.lmu_discord_posts', 'insert') then 'OK     ' else 'FALLITO' end) || ' 8 riservato al bot');
  raise exception E'\n=== RISULTATO TEST PRESENZE LMU (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
