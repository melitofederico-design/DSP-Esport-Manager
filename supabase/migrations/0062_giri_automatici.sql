-- =====================================================================
-- 0062 – Giri della gara calcolati in automatico
-- Regolamento DSP: le gare sono al 50% della lunghezza di quelle reali. Quindi i giri di una Gara
-- si ricavano dai giri della gara vera del circuito: arrotondati per eccesso, come fa il gioco
-- (es. Monza 53 → 27). I giri scritti a mano dallo staff (sessions.total_laps) restano prioritari.
-- * circuits.race_laps: giri della gara vera (si modificano in Calendario → Circuiti).
-- * championships.race_length_pct: lunghezza delle gare in % (50 per tutti i campionati attuali).
-- * dsp.session_total_laps: giri della sessione (scritti a mano, altrimenti calcolati; Sprint solo a mano).
-- I giri dei circuiti si scrivono solo dove la colonna nuova è ancora vuota: nessun dato esistente cambia.
-- =====================================================================
alter table dsp.circuits add column if not exists race_laps integer;
alter table dsp.circuits drop constraint if exists circuits_race_laps_check;
alter table dsp.circuits add constraint circuits_race_laps_check check (race_laps is null or race_laps between 1 and 300);
alter table dsp.championships add column if not exists race_length_pct integer not null default 50;
alter table dsp.championships drop constraint if exists championships_race_length_pct_check;
alter table dsp.championships add constraint championships_race_length_pct_check check (race_length_pct between 1 and 100);

-- giri delle gare vere (calendario F1) per i circuiti già presenti
update dsp.circuits c set race_laps = v.laps
from (values ('baku', 51), ('doha', 57), ('lusail', 57), ('jeddah', 50), ('madrid', 57), ('melbourne', 58),
             ('monza', 53), ('sao paolo', 71), ('sao paulo', 71), ('interlagos', 71), ('suzuka', 53),
             ('yas marina', 58), ('abu dhabi', 58), ('zandvoort', 72), ('sakhir', 57), ('bahrain', 57),
             ('shanghai', 56), ('miami', 57), ('imola', 63), ('monaco', 78), ('barcellona', 66), ('barcelona', 66),
             ('montreal', 70), ('spielberg', 71), ('silverstone', 52), ('spa', 44), ('spa-francorchamps', 44),
             ('hungaroring', 70), ('budapest', 70), ('singapore', 62), ('austin', 56), ('citta del messico', 71),
             ('mexico city', 71), ('las vegas', 50)) v(name, laps)
where lower(c.name) = v.name and c.race_laps is null;

-- giri di una sessione: scritti a mano, altrimenti (solo Gara) giri reali × lunghezza %, per eccesso
create or replace function dsp.auto_laps(p_kind text, p_real_laps integer, p_pct integer)
returns integer language sql immutable as $$
  select case when p_kind = 'race' and p_real_laps is not null and p_pct is not null
              then ceil(p_real_laps * p_pct / 100.0)::integer end
$$;
revoke all on function dsp.auto_laps(text, integer, integer) from public, anon;
grant execute on function dsp.auto_laps(text, integer, integer) to authenticated;

create or replace function dsp.session_total_laps(p_session uuid)
returns integer language sql stable security definer set search_path = dsp, public as $$
  select coalesce(se.total_laps, dsp.auto_laps(se.kind, ci.race_laps, ch.race_length_pct))
  from dsp.sessions se
  join dsp.events ev on ev.id = se.event_id
  join dsp.seasons sn on sn.id = ev.season_id
  join dsp.championships ch on ch.id = sn.championship_id
  left join dsp.circuits ci on ci.id = ev.circuit_id
  where se.id = p_session
$$;
revoke all on function dsp.session_total_laps(uuid) from public, anon;
grant execute on function dsp.session_total_laps(uuid) to authenticated;

-- statistiche: come la 0061, ma con i giri calcolati quando non sono scritti a mano
create or replace function dsp.driver_extra_stats(p_season uuid default null, p_category_id uuid default null, p_category_code text default null)
returns table (driver_id uuid, nickname text, starts integer, finishes integer, points_finishes integer, points numeric,
               points_per_race numeric, laps integer, laps_sessions integer, best_finish integer, best_grid integer,
               front_rows integer, sprint_wins integer, sprint_podiums integer, hat_tricks integer)
language sql stable security definer set search_path = dsp, public as $$
  with r as (
    select res.driver_id did, se.kind, c.final_position fpos, c.status, c.points, res.grid,
           dsp.result_laps(coalesce(se.total_laps, dsp.auto_laps(se.kind, ci.race_laps, ch.race_length_pct)),
                           res.status, res.laps_behind, res.laps_done) laps,
           se.pole_driver_id = res.driver_id pole, se.fastest_lap_driver_id = res.driver_id fl
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    join dsp.seasons sn on sn.id = ev.season_id
    join dsp.championships ch on ch.id = sn.championship_id
    left join dsp.circuits ci on ci.id = ev.circuit_id
    cross join lateral dsp.calc_session(se.id) c
    join dsp.results res on res.id = c.result_id
    where se.status = 'official'
      and (p_season is null or ev.season_id = p_season)
      and (p_category_id is null or ev.category_id = p_category_id)
      and (p_category_code is null or ca.code = p_category_code)
  )
  select r.did, d.nickname,
    (count(*) filter (where kind = 'race' and status <> 'dnp'))::integer,
    (count(*) filter (where kind = 'race' and status = 'classified'))::integer,
    (count(*) filter (where kind = 'race' and points > 0))::integer,
    coalesce(sum(points), 0)::numeric,
    case when count(*) filter (where kind = 'race' and status <> 'dnp') > 0
         then round(coalesce(sum(points), 0)::numeric / count(*) filter (where kind = 'race' and status <> 'dnp'), 2) end,
    coalesce(sum(laps), 0)::integer,
    (count(*) filter (where laps is not null))::integer,
    min(fpos) filter (where kind = 'race'),
    min(grid) filter (where kind = 'race' and status <> 'dnp' and grid > 0),
    (count(*) filter (where kind = 'race' and status <> 'dnp' and grid between 1 and 2))::integer,
    (count(*) filter (where kind = 'sprint' and fpos = 1))::integer,
    (count(*) filter (where kind = 'sprint' and fpos <= 3))::integer,
    (count(*) filter (where kind = 'race' and fpos = 1 and pole and fl))::integer
  from r join dsp.drivers d on d.id = r.did
  where dsp.has_permission('standings', 'view')
  group by r.did, d.nickname
$$;
revoke all on function dsp.driver_extra_stats(uuid, uuid, text) from public, anon;
grant execute on function dsp.driver_extra_stats(uuid, uuid, text) to authenticated;
