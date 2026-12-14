-- =====================================================================
-- TEST GIOCO DEI PILOTI DA RISULTATI E HALL OF FAME (migrazione 0076)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid(); d3 uuid := gen_random_uuid();
  ev uuid; s1 uuid; got text[];
begin
  insert into dsp.drivers (id, nickname, active) values (d1, 'ZZ_GiocoRis', true), (d2, 'ZZ_GiocoHofW', true), (d3, 'ZZ_GiocoHofT', true);
  select e.id into ev from dsp.events e join dsp.seasons se on se.id = e.season_id join dsp.championships c on c.id = se.championship_id
    join dsp.games g on g.id = c.game_id where g.code = 'f1' limit 1;
  insert into dsp.sessions (event_id, kind) values (ev, 'sprint') returning id into s1;

  -- 1: entra nei risultati di una gara F1 → F1
  insert into dsp.results (session_id, finish_order, driver_id, role, status) values (s1, 1, d1, 'substitute', 'classified');
  select games into got from dsp.drivers where id = d1;
  r := r || ((case when got = array['f1'] then 'OK     ' else 'FALLITO' end) || ' 1 risultato F1: gioco F1 aggiunto');

  -- 2: vittorie in Hall of Fame → F1
  insert into dsp.hof_wins (category_code, year, driver_name, driver_id, wins) values ('F3', 2019, 'ZZ', d2, 1);
  select games into got from dsp.drivers where id = d2;
  r := r || ((case when got = array['f1'] then 'OK     ' else 'FALLITO' end) || ' 2 Hall of Fame (vittorie): gioco F1 aggiunto');

  -- 3: titolo in Hall of Fame → F1; un gioco già presente resta
  update dsp.drivers set games = array['lmu'] where id = d3;
  insert into dsp.hof_titles (kind, category_code, year, driver_names, driver_ids) values ('driver', 'F2', 2020, array['ZZ'], array[d3]);
  select games into got from dsp.drivers where id = d3;
  r := r || ((case when got = array['f1','lmu'] then 'OK     ' else 'FALLITO' end) || ' 3 Hall of Fame (titoli): F1 aggiunto, LMU resta');

  -- 4: nessun doppione
  insert into dsp.hof_wins (category_code, year, driver_name, driver_id, wins) values ('F2', 2021, 'ZZ', d3, 2);
  select games into got from dsp.drivers where id = d3;
  r := r || ((case when got = array['f1','lmu'] then 'OK     ' else 'FALLITO' end) || ' 4 nessun gioco doppio');

  raise exception E'\n=== RISULTATO TEST GIOCO DA RISULTATI E HALL OF FAME (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
