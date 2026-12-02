-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0048 - STATISTICHE DI CARRIERA (fase A)
-- Progetto approvato dal proprietario il 02/12/2026 ("Vai con Fase A"), con le decisioni:
--   1) le schede carriera le vedono staff e piloti (chi ha "Classifiche → Vedi");
--   2) penalità e patente solo allo staff con "Penalità → Vedi" e al pilota interessato;
--   4) i risultati da wild card e sostituto contano, con il ruolo indicato a parte;
--   5) Le Mans Ultimate nella stessa scheda;  6) classifiche "di media" da almeno 5 gare (lo applica l'app).
-- Per non duplicare moduli: titoli e vittorie storiche restano nella Hall of Fame (qui si leggono
-- solo per la scheda del singolo pilota o team); le statistiche per stagione restano in driver_season_stats.
-- Contano solo i risultati UFFICIALI (sessioni con stato "official"). Calcoli con dsp.calc_session,
-- gli stessi di classifiche e statistiche. Solo lettura: nessun dato viene modificato. Si può eseguire più volte.
-- =====================================================================

-- ---------------------------------------------------------------- risultati ufficiali di un pilota (uso interno)
create or replace function dsp.career_results(p_driver uuid)
returns table (session_id uuid, kind text, season_id uuid, category_id uuid, starts_on date, event_title text, round_number integer,
               team_id uuid, role text, fpos integer, status text, points integer, grid integer,
               pole boolean, fastest_lap boolean, dotr boolean)
language sql stable security definer set search_path = dsp, public as $$
  select se.id, se.kind, ev.season_id, ev.category_id, ev.starts_on, ev.title, ev.round_number,
         res.team_id, res.role, c.final_position, c.status, c.points, res.grid,
         se.pole_driver_id = p_driver, se.fastest_lap_driver_id = p_driver, se.driver_of_the_race_id = p_driver
  from dsp.results res
  join dsp.sessions se on se.id = res.session_id and se.status = 'official'
  join dsp.events ev on ev.id = se.event_id
  cross join lateral dsp.calc_session(se.id) c
  where res.driver_id = p_driver and c.result_id = res.id
$$;
revoke all on function dsp.career_results(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- scheda carriera di un pilota
create or replace function dsp.driver_career(p_driver uuid) returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare
  out jsonb;
  show_discipline boolean;
begin
  if not dsp.has_permission('standings', 'view') then
    raise exception 'Serve il permesso Classifiche → Vedi' using errcode = '42501';
  end if;
  if not exists (select 1 from dsp.drivers where id = p_driver) then return null; end if;
  show_discipline := dsp.has_permission('penalties', 'view') or p_driver = dsp.my_driver_id();

  with r as (select * from dsp.career_results(p_driver))
  select jsonb_build_object(
    'driver', (select jsonb_build_object('id', d.id, 'nickname', d.nickname, 'active', d.active,
                 'aliases', coalesce((select jsonb_agg(a.alias order by a.alias) from dsp.driver_aliases a where a.driver_id = d.id), '[]'::jsonb))
               from dsp.drivers d where d.id = p_driver),

    -- palmarès (Hall of Fame: solo i titoli e le vittorie collegati a questo pilota)
    'titles', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'category', h.category_code, 'year', h.year,
                 'season_label', h.season_label, 'team', h.team_name, 'to_verify', h.status = 'to_verify') order by h.year, h.category_code, h.kind)
               from dsp.hof_titles h where p_driver = any(h.driver_ids)), '[]'::jsonb),
    'wins_history', coalesce((select jsonb_agg(jsonb_build_object('category', w.category_code, 'year', w.year, 'season_label', w.season_label, 'wins', w.wins) order by w.year, w.category_code)
               from dsp.hof_wins w where w.driver_id = p_driver and w.wins > 0), '[]'::jsonb),
    'wins_history_total', (select coalesce(sum(w.wins), 0) from dsp.hof_wins w where w.driver_id = p_driver),

    -- numeri dal 2026 (risultati ufficiali dell'app)
    'totals', (select jsonb_build_object(
        'races', count(*) filter (where kind = 'race' and status <> 'dnp'),
        'sprints', count(*) filter (where kind = 'sprint' and status <> 'dnp'),
        'wins', count(*) filter (where kind = 'race' and fpos = 1),
        'podiums', count(*) filter (where kind = 'race' and fpos <= 3),
        'top10', count(*) filter (where kind = 'race' and fpos <= 10),
        'poles', count(*) filter (where kind = 'race' and pole),
        'fastest_laps', count(*) filter (where kind = 'race' and fastest_lap),
        'dotr', count(*) filter (where dotr),
        'points', coalesce(sum(points), 0),
        'dnf', count(*) filter (where status = 'dnf'),
        'dnp', count(*) filter (where kind = 'race' and status = 'dnp'),
        'dsq', count(*) filter (where status = 'dsq'),
        'avg_finish', round(avg(fpos) filter (where kind = 'race'), 1),
        'avg_grid', round(avg(grid) filter (where kind = 'race' and status <> 'dnp'), 1),
        'positions_gained', coalesce(sum(grid - fpos) filter (where kind = 'race' and fpos is not null and grid is not null), 0),
        'as_official', count(*) filter (where kind = 'race' and status <> 'dnp' and role = 'official'),
        'as_wild_card', count(*) filter (where kind = 'race' and status <> 'dnp' and role = 'wild_card'),
        'as_substitute', count(*) filter (where kind = 'race' and status <> 'dnp' and role = 'substitute'),
        'first_race', min(starts_on) filter (where kind = 'race' and status <> 'dnp')
      ) from r),

    -- stagione per stagione (posizione finale dalla classifica ufficiale)
    'seasons', coalesce((
      select jsonb_agg(jsonb_build_object(
          'season', se.name, 'season_id', x.season_id, 'category', ca.code, 'category_id', x.category_id,
          'team', t.name, 'team_color', t.color,
          'races', x.races, 'wins', x.wins, 'podiums', x.podiums, 'points', x.points,
          'position', (select st.rank_position from dsp.driver_standings(x.season_id, x.category_id) st where st.driver_id = p_driver and st.listed))
        order by se.starts_on nulls last, se.name, ca.sort_order)
      from (
        select season_id, category_id,
               count(*) filter (where kind = 'race' and status <> 'dnp') races,
               count(*) filter (where kind = 'race' and fpos = 1) wins,
               count(*) filter (where kind = 'race' and fpos <= 3) podiums,
               coalesce(sum(points), 0) points,
               (array_agg(team_id order by starts_on desc) filter (where team_id is not null))[1] team_id
        from r group by season_id, category_id
      ) x
      join dsp.seasons se on se.id = x.season_id
      join dsp.categories ca on ca.id = x.category_id
      left join dsp.teams t on t.id = x.team_id
    ), '[]'::jsonb),

    -- Le Mans Ultimate (stessa scheda)
    'lmu', jsonb_build_object(
      'events', coalesce((
        select jsonb_agg(jsonb_build_object('event', e.name, 'date', e.race_day, 'crew', c.name, 'class', c.class, 'car_number', c.car_number,
                 'minutes', (select coalesce(sum(s.minutes), 0) from dsp.lmu_stints s where s.crew_id = c.id and s.driver_id = p_driver))
               order by e.race_day nulls last)
        from dsp.lmu_crew_members m join dsp.lmu_crews c on c.id = m.crew_id join dsp.lmu_events e on e.id = c.event_id
        where m.driver_id = p_driver), '[]'::jsonb),
      'minutes', (select coalesce(sum(s.minutes), 0) from dsp.lmu_stints s where s.driver_id = p_driver),
      'honours', coalesce((
        select jsonb_agg(jsonb_build_object('year', h.year, 'event', h.event_name, 'class', h.class, 'class_position', h.class_position, 'overall_position', h.overall_position) order by h.year)
        from dsp.lmu_honours h, dsp.drivers d
        where d.id = p_driver and (d.nickname = any(h.driver_names) or exists (select 1 from dsp.driver_aliases a where a.driver_id = d.id and a.alias = any(h.driver_names)))), '[]'::jsonb)
    ),

    -- penalità e patente: solo staff con "Penalità → Vedi" e il pilota stesso
    'discipline', case when show_discipline then (
      select jsonb_build_object(
        'decisions', count(*) filter (where dc.outcome <> 'no_action'),
        'time_penalties', count(*) filter (where coalesce(dc.time_penalty_seconds, 0) > 0),
        'position_penalties', count(*) filter (where coalesce(dc.position_penalty, 0) > 0),
        'warnings', count(*) filter (where dc.warning),
        'reprimands', count(*) filter (where dc.reprimand),
        'disqualifications', count(*) filter (where dc.disqualified),
        'licence_points_lost', coalesce(sum(dc.licence_points), 0),
        'licence_balance', (select ls.balance from dsp.licence_state(p_driver) ls),
        'licence_resets', (select ls.resets from dsp.licence_state(p_driver) ls))
      from dsp.decisions dc where dc.driver_id = p_driver and dc.status = 'active') else null end
  ) into out;
  return out;
end $$;
revoke all on function dsp.driver_career(uuid) from public, anon;
grant execute on function dsp.driver_career(uuid) to authenticated;

-- ---------------------------------------------------------------- totali di carriera di tutti i piloti (record di sempre)
-- p_category: codice categoria (F1, F2…) oppure null = tutte. Solo numeri dal 2026: titoli e vittorie storiche
-- restano nella Hall of Fame.
create or replace function dsp.career_totals(p_category text default null)
returns table (driver_id uuid, nickname text, races integer, wins integer, podiums integer, top10 integer, poles integer,
               fastest_laps integer, dotr integer, points integer, dnf integer, avg_finish numeric, positions_gained integer, seasons integer)
language sql stable security definer set search_path = dsp, public as $$
  with r as (
    select res.driver_id did, se.kind, ev.season_id, c.final_position fpos, c.status, c.points, res.grid,
           se.pole_driver_id = res.driver_id pole, se.fastest_lap_driver_id = res.driver_id fl, se.driver_of_the_race_id = res.driver_id dotr
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    cross join lateral dsp.calc_session(se.id) c
    join dsp.results res on res.id = c.result_id
    where se.status = 'official' and (p_category is null or ca.code = p_category)
  )
  select r.did, d.nickname,
    (count(*) filter (where kind = 'race' and status <> 'dnp'))::integer,
    (count(*) filter (where kind = 'race' and fpos = 1))::integer,
    (count(*) filter (where kind = 'race' and fpos <= 3))::integer,
    (count(*) filter (where kind = 'race' and fpos <= 10))::integer,
    (count(*) filter (where kind = 'race' and pole))::integer,
    (count(*) filter (where kind = 'race' and fl))::integer,
    (count(*) filter (where dotr))::integer,
    coalesce(sum(points), 0)::integer,
    (count(*) filter (where status = 'dnf'))::integer,
    round(avg(fpos) filter (where kind = 'race'), 1),
    coalesce(sum(grid - fpos) filter (where kind = 'race' and fpos is not null and grid is not null), 0)::integer,
    (count(distinct season_id))::integer
  from r join dsp.drivers d on d.id = r.did
  where dsp.has_permission('standings', 'view')
  group by r.did, d.nickname
$$;
revoke all on function dsp.career_totals(text) from public, anon;
grant execute on function dsp.career_totals(text) to authenticated;

-- ---------------------------------------------------------------- scheda carriera di un team
create or replace function dsp.team_career(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare
  out jsonb;
begin
  if not dsp.has_permission('standings', 'view') then
    raise exception 'Serve il permesso Classifiche → Vedi' using errcode = '42501';
  end if;
  if not exists (select 1 from dsp.teams where id = p_team) then return null; end if;

  with t as (select * from dsp.teams where id = p_team),
  r as (
    select res.driver_id did, se.kind, ev.season_id, ev.category_id, c.final_position fpos, c.status, c.points
    from dsp.results res
    join dsp.sessions se on se.id = res.session_id and se.status = 'official'
    join dsp.events ev on ev.id = se.event_id
    cross join lateral dsp.calc_session(se.id) c
    where res.team_id = p_team and c.result_id = res.id
  )
  select jsonb_build_object(
    'team', (select jsonb_build_object('id', id, 'name', name, 'short_name', short_name, 'color', color) from t),
    -- titoli dalla Hall of Fame: il nome della scuderia storica coincide con il nome o il nome breve del team
    'titles', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'category', h.category_code, 'year', h.year,
                 'season_label', h.season_label, 'drivers', h.driver_names) order by h.year, h.category_code, h.kind)
               from dsp.hof_titles h, t
               where lower(trim(h.team_name)) in (lower(trim(t.name)), lower(trim(coalesce(t.short_name, t.name))))), '[]'::jsonb),
    'totals', (select jsonb_build_object(
        'races', count(*) filter (where kind = 'race' and status <> 'dnp'),
        'wins', count(*) filter (where kind = 'race' and fpos = 1),
        'podiums', count(*) filter (where kind = 'race' and fpos <= 3),
        'points', coalesce(sum(points), 0)) from r),
    'seasons', coalesce((
      select jsonb_agg(jsonb_build_object('season', se.name, 'category', ca.code, 'points', x.points, 'wins', x.wins, 'podiums', x.podiums,
               'position', (select ts.rank_position from dsp.team_standings(x.season_id, x.category_id) ts where ts.team_id = p_team))
             order by se.starts_on nulls last, se.name, ca.sort_order)
      from (select season_id, category_id, coalesce(sum(points), 0) points,
                   count(*) filter (where kind = 'race' and fpos = 1) wins, count(*) filter (where kind = 'race' and fpos <= 3) podiums
            from r group by season_id, category_id) x
      join dsp.seasons se on se.id = x.season_id join dsp.categories ca on ca.id = x.category_id), '[]'::jsonb),
    'drivers', coalesce((
      select jsonb_agg(jsonb_build_object('driver_id', y.did, 'nickname', d.nickname, 'races', y.races, 'points', y.points, 'wins', y.wins) order by y.points desc, d.nickname)
      from (select did, count(*) filter (where kind = 'race' and status <> 'dnp') races, coalesce(sum(points), 0) points,
                   count(*) filter (where kind = 'race' and fpos = 1) wins from r group by did) y
      join dsp.drivers d on d.id = y.did), '[]'::jsonb)
  ) into out;
  return out;
end $$;
revoke all on function dsp.team_career(uuid) from public, anon;
grant execute on function dsp.team_career(uuid) to authenticated;

-- ---------------------------------------------------------------- elenchi per scegliere pilota o team
-- (chi vede le classifiche può non avere il permesso di leggere anagrafica piloti e team)
create or replace function dsp.career_drivers() returns table (driver_id uuid, nickname text, active boolean)
language sql stable security definer set search_path = dsp, public as $$
  select d.id, d.nickname, d.active from dsp.drivers d
  where dsp.has_permission('standings', 'view')
    and (exists (select 1 from dsp.results r join dsp.sessions s on s.id = r.session_id and s.status = 'official' where r.driver_id = d.id)
      or exists (select 1 from dsp.hof_wins w where w.driver_id = d.id)
      or exists (select 1 from dsp.hof_titles h where d.id = any(h.driver_ids))
      or exists (select 1 from dsp.lmu_crew_members m where m.driver_id = d.id))
  order by d.nickname
$$;
revoke all on function dsp.career_drivers() from public, anon;
grant execute on function dsp.career_drivers() to authenticated;

create or replace function dsp.career_teams() returns table (team_id uuid, name text, color text)
language sql stable security definer set search_path = dsp, public as $$
  select t.id, t.name, t.color from dsp.teams t
  where dsp.has_permission('standings', 'view')
    and exists (select 1 from dsp.results r join dsp.sessions s on s.id = r.session_id and s.status = 'official' where r.team_id = t.id)
  order by t.name
$$;
revoke all on function dsp.career_teams() from public, anon;
grant execute on function dsp.career_teams() to authenticated;
