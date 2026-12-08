-- =====================================================================
-- 0061 – Statistiche: giri completati e nuovi totali (stagione e di sempre)
-- Richiesta del proprietario (08/12/2026): punti di sempre, giri completati in stagione e di sempre
-- e statistiche dello stesso genere. "Di sempre" = gare ufficiali caricate nell'app (dal 2026).
-- * sessions.total_laps: giri della gara (scritti dallo staff in Risultati di gara).
-- * results.laps_done: giri di un pilota scritti a mano (serve per i ritirati o per correggere).
--   Giri di un pilota = laps_done se scritto, altrimenti (se classificato) giri della gara - giri di ritardo.
-- * dsp.driver_extra_stats: totali in più per pilota, per stagione/categoria o di sempre.
-- Solo colonne nuove vuote e funzioni in lettura: nessun dato esistente modificato. Si può rieseguire.
-- =====================================================================
alter table dsp.sessions add column if not exists total_laps integer;
alter table dsp.sessions drop constraint if exists sessions_total_laps_check;
alter table dsp.sessions add constraint sessions_total_laps_check check (total_laps is null or total_laps between 1 and 500);
alter table dsp.results add column if not exists laps_done integer;
alter table dsp.results drop constraint if exists results_laps_done_check;
alter table dsp.results add constraint results_laps_done_check check (laps_done is null or laps_done between 0 and 500);

-- giri completati da un pilota in una sessione (null = non si sa)
create or replace function dsp.result_laps(p_total integer, p_status text, p_laps_behind integer, p_laps_done integer)
returns integer language sql immutable as $$
  select coalesce(p_laps_done,
    case when p_status = 'classified' and p_total is not null then greatest(p_total - coalesce(p_laps_behind, 0), 0) end)
$$;
revoke all on function dsp.result_laps(integer, text, integer, integer) from public, anon;
grant execute on function dsp.result_laps(integer, text, integer, integer) to authenticated;

-- totali in più per pilota: p_season (null = tutte), categoria per id o per codice (null = tutte)
create or replace function dsp.driver_extra_stats(p_season uuid default null, p_category_id uuid default null, p_category_code text default null)
returns table (driver_id uuid, nickname text, starts integer, finishes integer, points_finishes integer, points numeric,
               points_per_race numeric, laps integer, laps_sessions integer, best_finish integer, best_grid integer,
               front_rows integer, sprint_wins integer, sprint_podiums integer, hat_tricks integer)
language sql stable security definer set search_path = dsp, public as $$
  with r as (
    select res.driver_id did, se.kind, c.final_position fpos, c.status, c.points, res.grid,
           dsp.result_laps(se.total_laps, res.status, res.laps_behind, res.laps_done) laps,
           se.pole_driver_id = res.driver_id pole, se.fastest_lap_driver_id = res.driver_id fl
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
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
