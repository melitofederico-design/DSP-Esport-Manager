-- =====================================================================
-- TEST PATENTE SECONDO LA TABELLA PENALITÀ (migrazione 0072)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  s1 uuid; s2 uuid := gen_random_uuid(); ch uuid;
  d_att uuid := gen_random_uuid(); d_off uuid := gen_random_uuid(); d_max uuid := gen_random_uuid();
  b integer; z integer; n integer;
begin
  select id, championship_id into s1, ch from dsp.seasons order by created_at limit 1;
  insert into dsp.drivers (id, nickname, active) values (d_att, 'ZZ_Attivo', true), (d_off, 'ZZ_NonAttivo', false), (d_max, 'ZZ_Pieno', true);
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at) values
    (d_att, s1, 4, 'opening', 'prova', now() - interval '1 day'),
    (d_off, s1, 4, 'opening', 'prova', now() - interval '1 day'),
    (d_max, s1, 8, 'opening', 'prova', now() - interval '1 day');

  -- 1: a 0 punti si riparte da 3
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at) values (d_att, s1, -4, 'manual', 'prova', now() - interval '1 hour');
  select balance, resets into b, z from dsp.licence_state(d_att);
  r := r || ((case when b = 3 and z = 1 then 'OK     ' else 'FALLITO' end) || ' 1 patente azzerata: sospensione e ripartenza da 3 (' || b || ')');

  -- 2-3 valgono solo fino alla 0073 (poi la ricarica va ai soli ufficiali della Season precedente: test 0073)
  if position('official' in pg_get_functiondef('dsp.licence_recharge_run(uuid,boolean)'::regprocedure)) > 0 then
    insert into dsp.seasons (id, championship_id, name, status, created_at) values (s2, ch, 'ZZ Season di prova', 'active', now() + interval '1 second');
    raise exception E'\n=== RISULTATO TEST PATENTE TABELLA PENALITÀ (errore voluto: i dati di prova sono stati annullati) ===\n%\nOK      2-5 sostituiti dal test 0073\n=== FINE ===',
      array_to_string(r, E'\n');
  end if;
  -- 2: nuova stagione attiva: +1 a ogni pilota attivo, anche senza gare corse
  insert into dsp.seasons (id, championship_id, name, status, created_at) values (s2, ch, 'ZZ Season di prova', 'active', now() + interval '1 second');
  select balance into b from dsp.licence_state(d_att);
  r := r || ((case when b = 4 then 'OK     ' else 'FALLITO' end) || ' 2 pilota attivo senza gare: +1 a inizio stagione (3 -> ' || b || ')');

  -- 3: pilota non attivo: niente ricarica
  select count(*) into n from dsp.licence_movements where driver_id = d_off and kind = 'recharge';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 3 pilota non attivo: nessuna ricarica');

  -- 4: mai oltre 8
  select balance into b from dsp.licence_state(d_max);
  r := r || ((case when b = 8 then 'OK     ' else 'FALLITO' end) || ' 4 a 8 punti resta 8');

  -- 5: registrata sulla stagione che inizia, una volta sola
  update dsp.seasons set status = 'archived' where id = s2;
  update dsp.seasons set status = 'active' where id = s2;
  select count(*) into n from dsp.licence_movements where driver_id = d_att and kind = 'recharge' and season_id = s2;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 5 ricarica sulla nuova stagione, una volta sola');

  raise exception E'\n=== RISULTATO TEST PATENTE TABELLA PENALITÀ (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
