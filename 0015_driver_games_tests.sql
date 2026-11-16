-- =====================================================================
-- TEST GIOCHI DEI PILOTI - da eseguire nel SQL Editor DOPO la migrazione 0015.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  d1 uuid; d2 uuid; ev uuid; cr uuid; ref record;
  g text[]; n int; ok boolean;
begin
  select count(*) into n from dsp.drivers where games = '{}';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 01 tutti i piloti esistenti hanno almeno un gioco');

  insert into dsp.drivers (nickname, games) values ('ZZ solo LMU', '{lmu}') returning id into d1;
  insert into dsp.drivers (nickname, games) values ('ZZ doppio', '{lmu,f1,f1}') returning id into d2;
  select games into g from dsp.drivers where id = d2;
  r := r || ((case when g = '{f1,lmu}' then 'OK     ' else 'FALLITO' end) || ' 02 un pilota può fare entrambi i giochi (doppioni tolti)');
  ok := false;
  begin insert into dsp.drivers (nickname, games) values ('ZZ sbagliato', '{gt7}'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 solo giochi esistenti');

  -- presenza LMU: il gioco si aggiunge da solo (qui il pilota è già LMU; proviamo con uno solo F1)
  update dsp.drivers set games = '{f1}' where id = d2;
  insert into dsp.lmu_events (name, week_start) values ('ZZ Test', date '2027-03-01') returning id into ev;
  insert into dsp.lmu_attendance (event_id, driver_id, status) values (ev, d2, 'yes');
  select games into g from dsp.drivers where id = d2;
  r := r || ((case when g = '{f1,lmu}' then 'OK     ' else 'FALLITO' end) || ' 04 una presenza LMU aggiunge Le Mans Ultimate (senza togliere F1)');

  update dsp.drivers set games = '{}' where id = d1;
  insert into dsp.lmu_crews (event_id, name) values (ev, 'ZZ crew') returning id into cr;
  insert into dsp.lmu_crew_members (crew_id, driver_id) values (cr, d1);
  select games into g from dsp.drivers where id = d1;
  r := r || ((case when g = '{lmu}' then 'OK     ' else 'FALLITO' end) || ' 05 un equipaggio LMU aggiunge Le Mans Ultimate');

  -- iscrizione F1: il gioco del campionato si aggiunge da solo
  select e.season_id, e.category_id into ref from dsp.entries e limit 1;
  insert into dsp.entries (season_id, category_id, driver_id, status) values (ref.season_id, ref.category_id, d1, 'withdrawn');
  select games into g from dsp.drivers where id = d1;
  r := r || ((case when g = '{f1,lmu}' then 'OK     ' else 'FALLITO' end) || ' 06 un''iscrizione a una stagione F1 aggiunge F1');

  -- togliere un gioco a mano resta possibile
  update dsp.drivers set games = '{lmu}' where id = d1;
  select games into g from dsp.drivers where id = d1;
  r := r || ((case when g = '{lmu}' then 'OK     ' else 'FALLITO' end) || ' 07 un gioco si può togliere a mano');

  select count(*) into n from dsp.drivers where 'f1' = any(games) and id in (d1, d2);
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 08 l''elenco F1 mostra solo chi gioca a F1');

  raise exception E'\n=== RISULTATO TEST GIOCHI DEI PILOTI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
