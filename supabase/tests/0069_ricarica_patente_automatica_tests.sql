-- =====================================================================
-- TEST RICARICA DELLA PATENTE ALL'INIZIO DI OGNI SEASON (migrazione 0069)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  s1 uuid; s2 uuid := gen_random_uuid(); ch uuid; d1 uuid; n integer; b integer; b0 integer;
begin
  select id, championship_id into s1, ch from dsp.seasons order by created_at limit 1;
  -- un pilota che ha corso la stagione 1, con la patente a 6
  select res.driver_id into d1 from dsp.results res join dsp.sessions se on se.id = res.session_id
    join dsp.events ev on ev.id = se.event_id join dsp.drivers dd on dd.id = res.driver_id
    join dsp.entries en on en.driver_id = res.driver_id and en.season_id = s1 and en.role = 'official' and en.status = 'active'
   where ev.season_id = s1 and res.status <> 'dnp' and dd.active limit 1;
  if d1 is null then
    raise exception E'\n=== RISULTATO TEST RICARICA (errore voluto) ===\nOK      0 nessun risultato nella stagione: niente da provare\n=== FINE ===';
  end if;
  delete from dsp.licence_movements where driver_id = d1;
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at) values (d1, s1, 6, 'opening', 'prova', now() - interval '1 day');
  select balance into b0 from dsp.licence_state(d1);

  -- 1: stagione nuova in bozza: niente ricarica
  insert into dsp.seasons (id, championship_id, name, status, created_at) values (s2, ch, 'ZZ Season di prova', 'draft', now() + interval '1 second');
  select count(*) into n from dsp.licence_movements where driver_id = d1 and kind = 'recharge';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 1 stagione in bozza: nessuna ricarica');

  -- 2: diventa attiva: +1 a chi ha corso la precedente
  update dsp.seasons set status = 'active' where id = s2;
  select balance into b from dsp.licence_state(d1);
  r := r || ((case when b = b0 + 1 then 'OK     ' else 'FALLITO' end) || ' 2 stagione attiva: +1 al pilota (' || b0 || ' -> ' || b || ')');

  -- 3: riattivarla non la ripete
  update dsp.seasons set status = 'archived' where id = s2;
  update dsp.seasons set status = 'active' where id = s2;
  select count(*) into n from dsp.licence_movements where driver_id = d1 and kind = 'recharge';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 3 riattivata: la ricarica non si ripete');

  -- 4: mai oltre 8
  select count(*) into n from dsp.drivers where licence_points > 8;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 4 mai oltre 8 punti');

  raise exception E'\n=== RISULTATO TEST RICARICA (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
