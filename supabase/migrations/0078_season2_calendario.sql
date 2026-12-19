-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0078 - SEASON 2 (DSP F1 26, calendario fornito da DSP il 19/12/2026)
-- Circuiti nuovi, stagione "Season 2" in BOZZA (non attiva: quando lo staff la rende attiva parte la ricarica
-- della patente, migrazione 0073), punteggi come la Season 1, test, pause, show e 11 round per F1 (lunedì) e
-- F2 (mercoledì) alle 22:15. Sprint in Austria e Belgio. Aggiunge soltanto: si può rieseguire.
-- =====================================================================
do $s2$
declare ch uuid; s2 uuid; f1 uuid; f2 uuid; s1 uuid;
begin
  select id into ch from dsp.championships where name = 'DSP F1 26';
  if ch is null then raise notice 'Campionato DSP F1 26 assente: niente da fare.'; return; end if;
  select id into f1 from dsp.categories where championship_id = ch and code = 'F1';
  select id into f2 from dsp.categories where championship_id = ch and code = 'F2';
  select id into s1 from dsp.seasons where championship_id = ch and name = 'Season 1';

  -- circuiti (giri della gara reale, servono al calcolo dei giri)
  insert into dsp.circuits (name, country, race_laps)
  select v.n, v.c, v.l from (values
    ('Sakhir', 'Bahrain', 57), ('Marina Bay', 'Singapore', 62), ('Spielberg', 'Austria', 71),
    ('Imola', 'Italia', 63), ('Barcellona', 'Spagna', 66), ('Spa-Francorchamps', 'Belgio', 44),
    ('Silverstone', 'Gran Bretagna', 52), ('Budapest', 'Ungheria', 70), ('Las Vegas', 'Stati Uniti', 50),
    ('Austin', 'Stati Uniti', 56), ('Montreal', 'Canada', 70), ('Città del Messico', 'Messico', 71)
  ) v(n, c, l)
  where not exists (select 1 from dsp.circuits x where lower(x.name) = lower(v.n));

  insert into dsp.seasons (championship_id, name, status, starts_on, ends_on, race_start_time, notes)
  select ch, 'Season 2', 'draft', date '2026-12-19', date '2027-05-19', time '22:15',
         'Inizio gara ore 22:15 (ora italiana). Diretta su twitch.tv/dsplivetv. F1 25 - Season Pack 2026.'
  where not exists (select 1 from dsp.seasons where championship_id = ch and name = 'Season 2');
  select id into s2 from dsp.seasons where championship_id = ch and name = 'Season 2';

  -- punteggi: come la Season 1
  insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, pole_top_n, fastest_lap_points, fastest_lap_top_n)
  select s2, r.session_kind, r.points, r.pole_points, r.pole_top_n, r.fastest_lap_points, r.fastest_lap_top_n
  from dsp.scoring_rules r where r.season_id = s1
    and not exists (select 1 from dsp.scoring_rules x where x.season_id = s2 and x.session_kind = r.session_kind);

  -- test, pause e show (per tutte le categorie)
  insert into dsp.events (season_id, category_id, kind, title, starts_on, ends_on, start_time, notes)
  select s2, null, v.k, v.t, v.s, v.e, v.h, v.n from (values
    ('test', 'Pre Season Test 1', date '2026-12-19', date '2027-01-22', null::time, 'Messico | Time Trial'),
    ('test', 'Pre Season Test 2', date '2027-01-18', date '2027-01-22', null, 'Pista da definire | Multiplayer lobby'),
    ('break', 'Break Week', date '2027-01-25', date '2027-01-31', null, null),
    ('show', 'Pre Season Show', date '2027-02-01', null, time '21:30', 'Live su twitch.tv/dsplivetv (ora italiana)'),
    ('break', 'Break Week', date '2027-03-01', date '2027-03-07', null, null),
    ('break', 'Break Week', date '2027-03-22', date '2027-03-28', null, null),
    ('break', 'Break Week', date '2027-04-26', date '2027-05-02', null, null)
  ) v(k, t, s, e, h, n)
  where not exists (select 1 from dsp.events x where x.season_id = s2 and x.kind = v.k and x.starts_on = v.s);

  -- gare: F1 il lunedì (primo giorno della settimana di gara), F2 il mercoledì
  insert into dsp.events (season_id, category_id, round_number, kind, has_sprint, title, circuit_id, starts_on, start_time)
  select s2, c.cat, v.r, 'race', v.sprint, v.t, (select id from dsp.circuits where lower(name) = lower(v.circ)),
         v.d + c.off, time '22:15'
  from (values
    (1, 'Bahrain', 'Sakhir', date '2027-02-08', false), (2, 'Singapore', 'Marina Bay', date '2027-02-15', false),
    (3, 'Austria', 'Spielberg', date '2027-02-22', true), (4, 'Italy', 'Imola', date '2027-03-08', false),
    (5, 'Spain', 'Barcellona', date '2027-03-15', false), (6, 'Belgium', 'Spa-Francorchamps', date '2027-04-05', true),
    (7, 'Great Britain', 'Silverstone', date '2027-04-12', false), (8, 'Hungary', 'Budapest', date '2027-04-19', false),
    (9, 'Nevada (U.S.A.)', 'Las Vegas', date '2027-05-03', false), (10, 'Texas (U.S.A.)', 'Austin', date '2027-05-10', false),
    (11, 'Canada', 'Montreal', date '2027-05-17', false)
  ) v(r, t, circ, d, sprint)
  cross join (values (f1, 0), (f2, 2)) c(cat, off)
  where c.cat is not null
    and not exists (select 1 from dsp.events x where x.season_id = s2 and x.category_id = c.cat and x.round_number = v.r and x.kind = 'race');
end $s2$;
