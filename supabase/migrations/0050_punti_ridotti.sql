-- =====================================================================
-- 0050 – Punti ridotti per una gara (50% / 75%), con i decimali
--
-- Ogni sessione ha un "fattore punti" (1 = punti pieni, 0,75, 0,5): si applica ai punti
-- della posizione e ai bonus (pole, giro veloce), non ai punti tolti/aggiunti dai giudici.
-- Con i decimali (es. 25 × 0,75 = 18,75) i punti diventano "numeric" in tutte le funzioni
-- che li restituiscono: per cambiare il tipo restituito vanno ricreate (drop + create),
-- con gli stessi permessi di prima. Nessun dato viene cancellato o modificato.
-- Si può rieseguire.
-- =====================================================================

alter table dsp.sessions add column if not exists points_factor numeric(4,3) not null default 1;
alter table dsp.sessions drop constraint if exists sessions_points_factor_check;
alter table dsp.sessions add constraint sessions_points_factor_check check (points_factor > 0 and points_factor <= 1);
comment on column dsp.sessions.points_factor is 'Fattore dei punti della sessione: 1 = pieni, 0.75 = 75%, 0.5 = 50%';

drop function if exists dsp.calc_session(uuid);
drop function if exists dsp.session_classification(uuid);
drop function if exists dsp.career_results(uuid);
drop function if exists dsp.career_totals(text);
drop function if exists dsp.driver_round_points(uuid, uuid);
drop function if exists dsp.driver_season_stats(uuid, uuid);
drop function if exists dsp.driver_standings(uuid, uuid);
drop function if exists dsp.standings_grid(uuid, uuid);
drop function if exists dsp.team_standings(uuid, uuid);

CREATE OR REPLACE FUNCTION dsp.calc_session(p_session uuid)
 RETURNS TABLE(result_id uuid, session_id uuid, driver_id uuid, team_id uuid, role text, finish_order integer, final_position integer, status text, penalty_seconds numeric, base_points numeric, bonus_points numeric, adjustment_points integer, points numeric, png_points integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  with s as (
    select se.id, se.kind, se.pole_driver_id, se.fastest_lap_driver_id, ev.season_id,
           coalesce(se.points_factor, 1) as factor
    from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where se.id = p_session
  ),
  rule as (
    select sr.points, sr.pole_points, sr.pole_top_n, sr.fastest_lap_points, sr.fastest_lap_top_n
    from dsp.scoring_rules sr join s on sr.season_id = s.season_id and sr.session_kind = s.kind
  ),
  adj as (
    select a.result_id as rid,
           coalesce(sum(a.seconds) filter (where a.kind = 'time_penalty'), 0) as secs,
           coalesce(sum(a.positions) filter (where a.kind = 'position_penalty'), 0)::integer as pos,
           coalesce(bool_or(a.kind = 'disqualification'), false) as dsq,
           coalesce(sum(a.points) filter (where a.kind = 'points'), 0)::integer as pts
    from dsp.result_adjustments a join dsp.results r0 on r0.id = a.result_id
    where a.active and r0.session_id = p_session
    group by a.result_id
  ),
  base as (
    select r.id as rid, r.session_id as sid, r.driver_id as did, r.team_id as tid, r.role as rrole,
           r.finish_order as ord, r.laps_behind as laps, r.png_points as png,
           coalesce(adj.secs, 0) as secs, coalesce(adj.pos, 0) as pos, coalesce(adj.pts, 0) as adj_pts,
           case when coalesce(adj.dsq, false) then 'dsq' else r.status end as fstatus,
           max(coalesce(r.gap_ms, 0)) over (partition by r.laps_behind order by r.finish_order
                                            rows between unbounded preceding and current row) as eff_gap
    from dsp.results r left join adj on adj.rid = r.id
    where r.session_id = p_session
  ),
  timed as (
    select b.*,
           row_number() over (partition by (b.fstatus = 'classified')
                              order by b.laps, b.eff_gap + b.secs * 1000, b.ord) as tr
    from base b
  ),
  ranked as (
    select t.*,
           case when t.fstatus = 'classified' then
             (row_number() over (partition by (t.fstatus = 'classified')
                                 order by t.tr + t.pos, (t.pos > 0), t.tr))::integer
           end as fpos
    from timed t
  )
  select k.rid, k.sid, k.did, k.tid, k.rrole, k.ord, k.fpos, k.fstatus, k.secs,
         p.base_pts, p.bonus_pts, k.adj_pts, p.base_pts + p.bonus_pts + k.adj_pts, k.png
  from ranked k
  cross join s
  left join rule on true
  cross join lateral (
    select
      trim_scale(round((case when k.fpos is not null then coalesce(rule.points[k.fpos], 0) else 0 end) * s.factor, 2)) as base_pts,
      trim_scale(round((case when k.fpos is not null and s.pole_driver_id = k.did
                 and (rule.pole_top_n is null or k.fpos <= rule.pole_top_n)
            then coalesce(rule.pole_points, 0) else 0 end
       + case when k.fpos is not null and s.fastest_lap_driver_id = k.did
                 and (rule.fastest_lap_top_n is null or k.fpos <= rule.fastest_lap_top_n)
            then coalesce(rule.fastest_lap_points, 0) else 0 end) * s.factor, 2)) as bonus_pts
  ) p
$function$;
revoke all on function dsp.calc_session(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION dsp.session_classification(p_session uuid)
 RETURNS TABLE(result_id uuid, session_id uuid, driver_id uuid, team_id uuid, role text, finish_order integer, final_position integer, status text, penalty_seconds numeric, base_points numeric, bonus_points numeric, adjustment_points integer, points numeric, png_points integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  select c.* from dsp.calc_session(p_session) c
  where dsp.has_permission('results', 'view')
  order by c.final_position nulls last, c.finish_order
$function$;
revoke all on function dsp.session_classification(uuid) from public, anon;
grant execute on function dsp.session_classification(uuid) to authenticated;

CREATE OR REPLACE FUNCTION dsp.career_results(p_driver uuid)
 RETURNS TABLE(session_id uuid, kind text, season_id uuid, category_id uuid, starts_on date, event_title text, round_number integer, team_id uuid, role text, fpos integer, status text, points numeric, grid integer, pole boolean, fastest_lap boolean, dotr boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  select se.id, se.kind, ev.season_id, ev.category_id, ev.starts_on, ev.title, ev.round_number,
         res.team_id, res.role, c.final_position, c.status, c.points, res.grid,
         se.pole_driver_id = p_driver, se.fastest_lap_driver_id = p_driver, se.driver_of_the_race_id = p_driver
  from dsp.results res
  join dsp.sessions se on se.id = res.session_id and se.status = 'official'
  join dsp.events ev on ev.id = se.event_id
  cross join lateral dsp.calc_session(se.id) c
  where res.driver_id = p_driver and c.result_id = res.id
$function$;
revoke all on function dsp.career_results(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION dsp.career_totals(p_category text DEFAULT NULL::text)
 RETURNS TABLE(driver_id uuid, nickname text, races integer, wins integer, podiums integer, top10 integer, poles integer, fastest_laps integer, dotr integer, points numeric, dnf integer, avg_finish numeric, positions_gained integer, seasons integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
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
    coalesce(sum(points), 0),
    (count(*) filter (where status = 'dnf'))::integer,
    round(avg(fpos) filter (where kind = 'race'), 1),
    coalesce(sum(grid - fpos) filter (where kind = 'race' and fpos is not null and grid is not null), 0)::integer,
    (count(distinct season_id))::integer
  from r join dsp.drivers d on d.id = r.did
  where dsp.has_permission('standings', 'view')
  group by r.did, d.nickname
$function$;
revoke all on function dsp.career_totals(text) from public, anon;
grant execute on function dsp.career_totals(text) to authenticated;

CREATE OR REPLACE FUNCTION dsp.driver_round_points(p_season uuid, p_category uuid)
 RETURNS TABLE(driver_id uuid, event_id uuid, round_number integer, title text, starts_on date, kind text, final_position integer, status text, points numeric, role text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  select c.driver_id, ev.id, ev.round_number, ev.title, ev.starts_on,
         se.kind, c.final_position, c.status, c.points, c.role
  from dsp.sessions se
  join dsp.events ev on ev.id = se.event_id
  cross join lateral dsp.calc_session(se.id) c
  where ev.season_id = p_season and ev.category_id = p_category
    and c.role in ('official', 'wild_card')
    and dsp.has_permission('standings', 'view')
  order by ev.starts_on, se.kind
$function$;
revoke all on function dsp.driver_round_points(uuid, uuid) from public, anon;
grant execute on function dsp.driver_round_points(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION dsp.driver_season_stats(p_season uuid, p_category uuid)
 RETURNS TABLE(driver_id uuid, nickname text, races integer, sprints integer, wins integer, podiums integer, top10 integer, poles integer, fastest_laps integer, driver_of_the_race integer, dnf integer, dnp integer, dsq integer, avg_finish numeric, avg_grid numeric, positions_gained integer, points numeric, judge_penalties integer, game_penalties integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  with sess as (
    select se.* from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
  ),
  r as (
    select x.id as sid, x.kind, x.pole_driver_id, x.fastest_lap_driver_id, x.driver_of_the_race_id,
           c.driver_id as did, c.final_position as fpos, c.status as st, c.points as pts,
           res.grid, res.game_penalty,
           (select count(*) from dsp.result_adjustments a where a.result_id = c.result_id and a.active)::integer as adj
    from sess x
    cross join lateral dsp.calc_session(x.id) c
    join dsp.results res on res.id = c.result_id
  )
  select r.did, d.nickname,
    (count(*) filter (where r.kind = 'race' and r.st <> 'dnp'))::integer,
    (count(*) filter (where r.kind = 'sprint' and r.st <> 'dnp'))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos = 1))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos <= 3))::integer,
    (count(*) filter (where r.kind = 'race' and r.fpos <= 10))::integer,
    (count(*) filter (where r.kind = 'race' and r.pole_driver_id = r.did))::integer,
    (count(*) filter (where r.kind = 'race' and r.fastest_lap_driver_id = r.did))::integer,
    (count(*) filter (where r.driver_of_the_race_id = r.did))::integer,
    (count(*) filter (where r.st = 'dnf'))::integer,
    (count(*) filter (where r.st = 'dnp'))::integer,
    (count(*) filter (where r.st = 'dsq'))::integer,
    round(avg(r.fpos) filter (where r.kind = 'race'), 1),
    round(avg(r.grid) filter (where r.kind = 'race' and r.st <> 'dnp'), 1),
    (sum(r.grid - r.fpos) filter (where r.kind = 'race' and r.fpos is not null and r.grid is not null))::integer,
    sum(r.pts),
    sum(r.adj)::integer,
    (count(*) filter (where r.game_penalty is not null and r.game_penalty <> ''))::integer
  from r join dsp.drivers d on d.id = r.did
  where dsp.has_permission('standings', 'view')
  group by r.did, d.nickname
  order by sum(r.pts) desc, d.nickname
$function$;
revoke all on function dsp.driver_season_stats(uuid, uuid) from public, anon;
grant execute on function dsp.driver_season_stats(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION dsp.driver_standings(p_season uuid, p_category uuid)
 RETURNS TABLE(rank_position integer, driver_id uuid, nickname text, listed boolean, entry_role text, team_id uuid, race_number integer, points numeric, wins integer, starts integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  with cut as (
    select coalesce(max(b.through_round), 0) as r
    from dsp.standings_baseline b where b.season_id = p_season and b.category_id = p_category
  ),
  base as (
    select b.driver_id as did, b.points as pts, b.wins as w, b.sort_order as so
    from dsp.standings_baseline b
    where b.season_id = p_season and b.category_id = p_category and b.driver_id is not null
  ),
  sess as (
    select se.id, se.kind
    from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
      and ev.round_number > (select r from cut)
  ),
  res as (
    select c.driver_id as did, c.points as pts, c.final_position as fpos, c.status as st, x.kind
    from sess x cross join lateral dsp.calc_session(x.id) c
    where c.role in ('official', 'wild_card')
  ),
  pen as (
    select d.driver_id as did, sum(d.standings_points)::integer as pts
    from dsp.decisions d
    where d.season_id = p_season and d.category_id = p_category and d.status = 'active'
      and d.outcome = 'sanction' and coalesce(d.standings_points, 0) <> 0
    group by d.driver_id
  ),
  tot0 as (
    select coalesce(a.did, pen.did) as did,
           coalesce(a.pts, 0) + coalesce(pen.pts, 0) as pts,
           coalesce(a.wins, 0) as wins, coalesce(a.starts, 0) as starts
    from (select r.did, sum(r.pts) as pts,
                 (count(*) filter (where r.kind = 'race' and r.fpos = 1))::integer as wins,
                 (count(*) filter (where r.st <> 'dnp'))::integer as starts
          from res r group by r.did) a
    full join pen on pen.did = a.did
  ),
  tot as (
    select coalesce(t.did, base.did) as did,
           coalesce(t.pts, 0) + coalesce(base.pts, 0) as pts,
           coalesce(t.wins, 0) + coalesce(base.w, 0) as wins,
           coalesce(t.starts, 0) as starts,
           base.so as so
    from tot0 t full join base on base.did = t.did
  ),
  cb as (
    select d.did,
           (select array_agg(coalesce(q.n, 0) order by g.g)
              from generate_series(1, 40) as g(g)
              left join (select r2.fpos, count(*) as n from res r2
                         where r2.did = d.did and r2.kind = 'race' and r2.fpos is not null group by r2.fpos) q on q.fpos = g.g) as race_cb,
           (select array_agg(coalesce(q.n, 0) order by g.g)
              from generate_series(1, 40) as g(g)
              left join (select r2.fpos, count(*) as n from res r2
                         where r2.did = d.did and r2.kind = 'sprint' and r2.fpos is not null group by r2.fpos) q on q.fpos = g.g) as sprint_cb
    from (select distinct res.did from res) d
  ),
  ent as (
    select distinct on (e.driver_id) e.driver_id as did, e.role as erole, e.team_id as tid, e.race_number as num
    from dsp.entries e
    where e.season_id = p_season and e.category_id = p_category
      and e.driver_id is not null and e.status <> 'withdrawn'
    order by e.driver_id, e.created_at desc
  ),
  allr as (
    select coalesce(ent.did, tot.did) as did, ent.erole, ent.tid, ent.num,
           coalesce(tot.pts, 0) as pts, coalesce(tot.wins, 0) as wins, coalesce(tot.starts, 0) as starts,
           tot.so as so,
           coalesce(ent.erole = 'official', false) as listed
    from ent full join tot on tot.did = ent.did
  )
  select case when a.listed then
           (row_number() over (partition by a.listed
                               order by a.pts desc, a.so nulls last, cb.race_cb desc nulls last, cb.sprint_cb desc nulls last, d.nickname))::integer
         end,
         a.did, d.nickname, a.listed, a.erole, a.tid, a.num, a.pts, a.wins, a.starts
  from allr a
  join dsp.drivers d on d.id = a.did
  left join cb on cb.did = a.did
  where dsp.has_permission('standings', 'view')
  order by a.listed desc, a.pts desc, a.so nulls last, cb.race_cb desc nulls last, cb.sprint_cb desc nulls last, d.nickname
$function$;
revoke all on function dsp.driver_standings(uuid, uuid) from public, anon;
grant execute on function dsp.driver_standings(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION dsp.standings_grid(p_season uuid, p_category uuid)
 RETURNS TABLE(driver_id uuid, team_id uuid, role text, event_id uuid, round_number integer, title text, starts_on date, kind text, final_position integer, status text, points numeric, is_pole boolean, is_fastest boolean, warnings integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  select c.driver_id, c.team_id, c.role, ev.id, ev.round_number, ev.title, ev.starts_on, se.kind,
         c.final_position, c.status, c.points,
         (se.pole_driver_id = c.driver_id), (se.fastest_lap_driver_id = c.driver_id),
         (select count(*)::integer from dsp.decisions d
           where d.driver_id = c.driver_id and d.status = 'active' and d.outcome = 'sanction' and d.warning
             and (d.target_session_id = se.id or (d.target_session_id is null and d.event_id = ev.id and se.kind = 'race')))
  from dsp.sessions se
  join dsp.events ev on ev.id = se.event_id
  cross join lateral dsp.calc_session(se.id) c
  where ev.season_id = p_season and ev.category_id = p_category
    and dsp.has_permission('standings', 'view')
  order by ev.starts_on, se.kind
$function$;
revoke all on function dsp.standings_grid(uuid, uuid) from public, anon;
grant execute on function dsp.standings_grid(uuid, uuid) to authenticated;

CREATE OR REPLACE FUNCTION dsp.team_standings(p_season uuid, p_category uuid)
 RETURNS TABLE(rank_position integer, team_id uuid, name text, short_name text, color text, points numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  with cut as (
    select coalesce(max(b.through_round), 0) as r
    from dsp.standings_baseline b where b.season_id = p_season and b.category_id = p_category
  ),
  sess as (
    select se.id
    from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
      and ev.round_number > (select r from cut)
  ),
  pts as (   -- ogni risultato porta punti alla vettura con cui è stato ottenuto
    select c.team_id as tid, c.points as p
    from sess x cross join lateral dsp.calc_session(x.id) c
    where c.team_id is not null
    union all
    select b.team_id, b.points
    from dsp.standings_baseline b
    where b.season_id = p_season and b.category_id = p_category and b.team_id is not null
  ),
  tot as (select tid, sum(p) as pts from pts group by tid),
  tm as (
    select e.team_id as tid from dsp.entries e
    where e.season_id = p_season and e.category_id = p_category and e.team_id is not null
    union
    select tot.tid from tot
  )
  select (rank() over (order by coalesce(tot.pts, 0) desc))::integer, t.id, t.name, t.short_name, t.color, coalesce(tot.pts, 0)
  from tm join dsp.teams t on t.id = tm.tid left join tot on tot.tid = tm.tid
  where dsp.has_permission('standings', 'view')
  order by 1, t.name
$function$;
revoke all on function dsp.team_standings(uuid, uuid) from public, anon;
grant execute on function dsp.team_standings(uuid, uuid) to authenticated;

-- stesso tipo restituito: basta sostituirla (il confronto con i punti del PNG salta le gare a punti ridotti)
CREATE OR REPLACE FUNCTION dsp.data_consistency_checks()
 RETURNS TABLE(check_key text, severity text, detail text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'dsp', 'public'
AS $function$
  with pts as (
    select ca.code as category_code, ev.round_number, ev.title as event_title, se.kind as session_kind,
           d.nickname, c.base_points, c.bonus_points, c.adjustment_points, c.png_points, c.finish_order, c.status
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    cross join lateral dsp.calc_session(se.id) c
    join dsp.drivers d on d.id = c.driver_id
    where coalesce(se.points_factor, 1) = 1   -- punti ridotti (50%/75%): il PNG del gioco mostra quelli pieni
  ),
  png_mismatch as (
    select 'png_points'::text as check_key, 'warning'::text as severity,
      format('%s R%s %s (%s) – %s: punti calcolati %s, punti nel PNG %s',
             category_code, round_number, event_title, session_kind, nickname,
             base_points + bonus_points, png_points) as detail
    from pts
    where png_points is not null and adjustment_points = 0 and base_points + bonus_points <> png_points
      -- lettura impossibile per la posizione (errore dell'OCR): non si confronta
      -- (limite largo: anche i vecchi PNG DSP con i bonus pole a qualunque posizione e giro veloce nei primi 10)
      and png_points <= case when status <> 'classified' then 1
                             else coalesce((array[25,18,15,12,10,8,6,4,2,1])[finish_order], 0) + 1 + case when finish_order <= 10 then 1 else 0 end end
  ),
  licence as (
    select d.id, d.nickname, d.licence_points as stored, ls.balance as computed
    from dsp.drivers d
    join lateral dsp.licence_state(d.id) ls on true
    where ls.balance is not null
  ),
  licence_mismatch as (
    select 'licence_drift'::text, 'warning'::text,
      format('%s: in anagrafica %s punti patente, ricalcolato dai movimenti %s', nickname, stored, computed)
    from licence
    where stored is distinct from computed
  ),
  hof_verify as (
    select 'hof_to_verify'::text, 'warning'::text,
      format('%s %s %s%s – %s: titolo segnato "da verificare"%s',
             category_code, case when kind = 'driver' then 'piloti' else 'costruttori' end, year,
             coalesce(' ' || season_label, ''),
             coalesce(team_name, array_to_string(driver_names, ', ')),
             coalesce(' (' || notes || ')', ''))
    from dsp.hof_titles
    where status = 'to_verify'
  ),
  hof_orphan as (
    select 'hof_orphan_driver'::text, 'warning'::text,
      format('%s %s %s%s – %s: collegato a un pilota non più presente in anagrafica',
             h.category_code, case when h.kind = 'driver' then 'piloti' else 'costruttori' end, h.year,
             coalesce(' ' || h.season_label, ''), coalesce(h.team_name, array_to_string(h.driver_names, ', ')))
    from dsp.hof_titles h
    cross join lateral unnest(h.driver_ids) as did
    where did is not null and not exists (select 1 from dsp.drivers dd where dd.id = did)
  ),
  -- risultati con il distacco, in ordine di arrivo, con il tempo del vincitore della stessa sessione
  gaps as (
    select ca.code as category_code, ev.round_number, ev.title as event_title, se.kind as session_kind,
           d.nickname, r.finish_order, r.status, r.gap_ms, r.laps_behind, r.gap_text,
           first_value(dsp.time_text_ms(r.gap_text)) over w as winner_ms,
           first_value(r.finish_order) over w as first_order,
           max(r.gap_ms) filter (where r.status = 'classified' and coalesce(r.laps_behind, 0) = 0 and r.gap_ms > 0)
             over (partition by se.id order by r.finish_order rows between unbounded preceding and 1 preceding) as prev_max_gap
    from dsp.results r
    join dsp.sessions se on se.id = r.session_id
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    join dsp.drivers d on d.id = r.driver_id
    window w as (partition by se.id order by r.finish_order)
  ),
  gap_over_race as (
    select 'gap_over_race'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s (%s°): distacco %s più lungo di tutta la gara (vincitore %s)',
             category_code, round_number, event_title, session_kind, nickname, finish_order, gap_text,
             to_char((winner_ms || ' milliseconds')::interval, 'HH24:MI:SS'))
    from gaps
    where finish_order <> first_order and status = 'classified' and gap_ms > 0 and winner_ms > 0 and gap_ms > winner_ms
  ),
  gap_order as (
    select 'gap_order'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s (%s°): distacco %s più piccolo di quello di chi è arrivato davanti',
             category_code, round_number, event_title, session_kind, nickname, finish_order, gap_text)
    from gaps
    where finish_order <> first_order and status = 'classified' and coalesce(laps_behind, 0) = 0
      and gap_ms > 0 and prev_max_gap is not null and gap_ms < prev_max_gap
  ),
  winner_short as (
    select 'winner_time_short'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s: tempo del vincitore %s, troppo breve per una %s',
             category_code, round_number, event_title, session_kind, nickname, gap_text,
             case when session_kind = 'sprint' then 'sprint' else 'gara' end)
    from gaps
    where finish_order = first_order and winner_ms is not null
      and winner_ms < case when session_kind = 'sprint' then 5 else 10 end * 60000
  ),
  past_scheduled as (
    select 'event_past_scheduled'::text, 'warning'::text,
      format('%s R%s %s del %s: ancora "In programma"', coalesce(ca.code, 'Tutte'), ev.round_number, ev.title, to_char(ev.starts_on, 'DD/MM/YYYY'))
    from dsp.events ev left join dsp.categories ca on ca.id = ev.category_id
    where ev.kind = 'race' and ev.status = 'scheduled' and coalesce(ev.ends_on, ev.starts_on) < current_date - 2
  ),
  completed_empty as (
    select 'completed_no_results'::text, 'warning'::text,
      format('%s R%s %s del %s: "Disputata" ma senza il risultato della gara', coalesce(ca.code, 'Tutte'), ev.round_number, ev.title, to_char(ev.starts_on, 'DD/MM/YYYY'))
    from dsp.events ev left join dsp.categories ca on ca.id = ev.category_id
    where ev.kind = 'race' and ev.status = 'completed' and ev.category_id is not null
      and not exists (select 1 from dsp.sessions s where s.event_id = ev.id and s.kind = 'race')
  )
  select * from (
    select * from png_mismatch
    union all select * from licence_mismatch
    union all select * from hof_verify
    union all select * from hof_orphan
    union all select * from gap_over_race
    union all select * from gap_order
    union all select * from winner_short
    union all select * from past_scheduled
    union all select * from completed_empty
  ) z
  where dsp.has_permission('standings', 'view')
$function$;
