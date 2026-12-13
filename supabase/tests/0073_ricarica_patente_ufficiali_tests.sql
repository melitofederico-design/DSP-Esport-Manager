-- =====================================================================
-- TEST RICARICA SOLO AI PILOTI UFFICIALI DELLA SEASON PRECEDENTE (migrazione 0073)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  s1 uuid; s2 uuid := gen_random_uuid(); ch uuid; ca uuid;
  d_uff uuid := gen_random_uuid(); d_wc uuid := gen_random_uuid(); d_nuovo uuid := gen_random_uuid(); d_max uuid := gen_random_uuid();
  b integer; n integer;
begin
  -- la Season precedente è l'ultima creata prima della nuova
  select id, championship_id into s1, ch from dsp.seasons order by created_at desc limit 1;
  select id into ca from dsp.categories order by code limit 1;
  insert into dsp.drivers (id, nickname, active) values (d_uff, 'ZZ_Ufficiale', true), (d_wc, 'ZZ_WildCard', true), (d_nuovo, 'ZZ_Nuovo', true), (d_max, 'ZZ_Pieno', true);
  insert into dsp.entries (season_id, category_id, driver_id, role) values (s1, ca, d_uff, 'official'), (s1, ca, d_wc, 'wild_card'), (s1, ca, d_max, 'official');
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at) values
    (d_uff, s1, 4, 'opening', 'prova', now() - interval '1 day'),
    (d_wc, s1, 4, 'opening', 'prova', now() - interval '1 day'),
    (d_nuovo, s1, 4, 'opening', 'prova', now() - interval '1 day'),
    (d_max, s1, 8, 'opening', 'prova', now() - interval '1 day');

  -- 1: stagione in bozza: niente
  insert into dsp.seasons (id, championship_id, name, status, created_at) values (s2, ch, 'ZZ Season di prova', 'draft', now() + interval '1 second');
  select count(*) into n from dsp.licence_movements where season_id = s2 and kind = 'recharge';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 1 stagione in bozza: nessuna ricarica');

  -- 2: diventa attiva: +1 al pilota ufficiale della Season precedente
  update dsp.seasons set status = 'active' where id = s2;
  select balance into b from dsp.licence_state(d_uff);
  r := r || ((case when b = 5 then 'OK     ' else 'FALLITO' end) || ' 2 ufficiale della Season precedente: +1 (4 -> ' || b || ')');

  -- 3: wild card e pilota non iscritto: niente
  select count(*) into n from dsp.licence_movements where driver_id in (d_wc, d_nuovo) and kind = 'recharge';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 3 wild card e non iscritti: nessuna ricarica');

  -- 4: mai oltre 8
  select balance into b from dsp.licence_state(d_max);
  r := r || ((case when b = 8 then 'OK     ' else 'FALLITO' end) || ' 4 a 8 punti resta 8');

  -- 5: riattivarla non la ripete
  update dsp.seasons set status = 'archived' where id = s2;
  update dsp.seasons set status = 'active' where id = s2;
  select count(*) into n from dsp.licence_movements where driver_id = d_uff and kind = 'recharge';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 5 una sola ricarica per stagione');

  select count(*) into n from dsp.licence_movements where season_id = s2 and kind = 'recharge';
  r := r || ('INFO    piloti ricaricati nella prova: ' || n);
  raise exception E'\n=== RISULTATO TEST RICARICA UFFICIALI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
