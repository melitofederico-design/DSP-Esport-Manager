-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0003 - DATI INIZIALI "DSP F1 26 - Season 1"
-- Giochi, campionato, stagione, categorie F1/F2, 11 team, circuiti, calendario.
-- Fonti: calendario ufficiale (CALENDARIO_F1.png) e classifiche F1/F2 forniti da DSP.
-- Nessun dato personale. Viene eseguita UNA SOLA VOLTA (registro dsp.seed_log):
-- rieseguirla non sovrascrive mai le modifiche fatte a mano dagli amministratori.
-- Tutto è modificabile dall'app.
-- =====================================================================
do $seed$
begin
  if exists (select 1 from dsp.seed_log where name = '0003_f1_26_struttura') then
    raise notice 'Dati 0003 già caricati: non faccio nulla.';
    return;
  end if;

  insert into dsp.games (code, name, sort_order) values
    ('f1', 'F1', 1),
    ('lmu', 'Le Mans Ultimate', 2)
  on conflict (code) do nothing;

  insert into dsp.championships (game_id, name, description)
  select g.id, 'DSP F1 26', 'Campionato DSP eSport Community per F1' from dsp.games g where g.code = 'f1'
  on conflict (game_id, name) do nothing;

  insert into dsp.seasons (championship_id, name, race_start_time, notes)
  select c.id, 'Season 1', '22:15', 'Inizio gara ore 22:15 (ora italiana). Diretta su twitch.tv/dsplivetv'
  from dsp.championships c where c.name = 'DSP F1 26'
  on conflict (championship_id, name) do nothing;

  insert into dsp.categories (championship_id, code, name, logo_key, sort_order)
  select c.id, v.code, v.name, v.logo, v.ord
  from dsp.championships c,
       (values ('F1','Formula 1','f1',1), ('F2','Formula 2','f2',2)) as v(code, name, logo, ord)
  where c.name = 'DSP F1 26'
  on conflict (championship_id, code) do nothing;

  insert into dsp.teams (game_id, name, short_name, color)
  select g.id, v.name, v.short, v.color
  from dsp.games g, (values
    ('Mercedes-AMG Petronas','Mercedes','#37bdad'),
    ('Oracle Red Bull Racing','Red Bull','#1c2362'),
    ('McLaren Mastercard','McLaren','#f58020'),
    ('Scuderia Ferrari HP','Ferrari','#ed1c24'),
    ('TGR Haas F1 Team','Haas','#f2f2f2'),
    ('Atlassian Williams F1 Team','Williams','#1597d3'),
    ('Visa Cash App Racing Bulls','Racing Bulls','#6692ff'),
    ('Aston Martin Aramco','Aston Martin','#206b63'),
    ('Audi Revolut F1 Team','Audi','#ff2d00'),
    ('BWT Alpine F1 Team','Alpine','#1e68cd'),
    ('Cadillac Formula 1 Team','Cadillac','#bfbfbf')
  ) as v(name, short, color)
  where g.code = 'f1'
  on conflict (game_id, name) do nothing;

  insert into dsp.circuits (name, country) values
    ('Jeddah','Arabia Saudita'),
    ('Madrid','Spagna'),
    ('Monza','Italia'),
    ('Doha','Qatar'),
    ('Zandvoort','Paesi Bassi'),
    ('Sao Paolo','Brasile'),
    ('Baku','Azerbaijan'),
    ('Melbourne','Australia'),
    ('Yas Marina','Abu Dhabi'),
    ('Suzuka','Giappone')
  on conflict (name) do nothing;

  -- Calendario comune a tutte le categorie (category_id vuoto). Le date delle gare F2, se diverse, si impostano dall'app.
  insert into dsp.events (season_id, round_number, kind, has_sprint, title, circuit_id, starts_on, ends_on, start_time, status, notes)
  select se.id, v.rnd, v.kind, v.spr, v.title, ci.id, v.d1::date, v.d2::date, v.t::time, v.st, v.notes
  from dsp.seasons se join dsp.championships ch on ch.id = se.championship_id and ch.name = 'DSP F1 26',
  (values
    (null::int,'test',false::boolean,'Pre Season Test 1',null,'2026-08-10','2026-09-13',null,'completed','Brazil | Time Trial. Date come stampate nel calendario ("10/08 - 13/09"): da verificare.'),
    (null::int,'test',false::boolean,'Pre Season Test 2',null,'2026-09-07','2026-09-13',null,'completed','UK | Multiplayer lobby'),
    (null::int,'break',false::boolean,'Break Week',null,'2026-09-14','2026-09-20',null,'completed',null),
    (null::int,'show',false::boolean,'Pre Season Show',null,'2026-09-21',null,'21:30','completed','Live su twitch.tv/dsplivetv (ora italiana)'),
    (1::int,'race',false::boolean,'Saudi Arabia','Jeddah','2026-09-28',null,'22:15','completed',null),
    (2::int,'race',false::boolean,'Spain','Madrid','2026-10-05',null,'22:15','completed',null),
    (3::int,'race',true::boolean,'Italy','Monza','2026-10-12',null,'22:15','completed','Weekend con Sprint Race'),
    (null::int,'break',false::boolean,'Break Week',null,'2026-10-19','2026-10-25',null,'completed',null),
    (4::int,'race',false::boolean,'Qatar','Doha','2026-10-26',null,'22:15','completed',null),
    (5::int,'race',false::boolean,'Netherlands','Zandvoort','2026-11-02',null,'22:15','completed',null),
    (6::int,'race',true::boolean,'Brazil','Sao Paolo','2026-11-09',null,'22:15','scheduled','Weekend con Sprint Race. Data già passata ma non presente nelle classifiche: confermare se disputata o rinviata.'),
    (null::int,'break',false::boolean,'Break Week',null,'2026-11-16','2026-11-22',null,'scheduled',null),
    (7::int,'race',false::boolean,'Azerbaijan','Baku','2026-11-23',null,'22:15','scheduled',null),
    (8::int,'race',false::boolean,'Australia','Melbourne','2026-11-30',null,'22:15','scheduled',null),
    (9::int,'race',false::boolean,'Abu Dhabi','Yas Marina','2026-12-07',null,'22:15','scheduled',null),
    (10::int,'race',false::boolean,'Japan','Suzuka','2026-12-14',null,'22:15','scheduled',null)
  ) as v(rnd, kind, spr, title, circ, d1, d2, t, st, notes)
  left join dsp.circuits ci on ci.name = v.circ
  where se.name = 'Season 1';

  insert into dsp.seed_log (name) values ('0003_f1_26_struttura');
end $seed$;
