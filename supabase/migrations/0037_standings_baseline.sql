-- Punti di partenza delle classifiche (piloti e scuderie) fino a un certo round.
-- Serve quando i round passati non hanno i risultati per sessione nel gestionale:
-- i punti vengono presi dalle classifiche ufficiali. Le sessioni dei round <= through_round
-- NON vengono più sommate (niente doppio conteggio); da through_round+1 si somma normalmente.

create table if not exists dsp.standings_baseline (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references dsp.seasons(id) on delete cascade,
  category_id uuid not null references dsp.categories(id) on delete cascade,
  driver_id uuid references dsp.drivers(id) on delete cascade,
  team_id uuid references dsp.teams(id) on delete cascade,
  points integer not null default 0,
  wins integer not null default 0,
  sort_order integer,
  through_round integer not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  constraint standings_baseline_one check ((driver_id is null) <> (team_id is null))
);
create unique index if not exists standings_baseline_driver_uq
  on dsp.standings_baseline (season_id, category_id, driver_id) where driver_id is not null;
create unique index if not exists standings_baseline_team_uq
  on dsp.standings_baseline (season_id, category_id, team_id) where team_id is not null;

alter table dsp.standings_baseline enable row level security;
create policy standings_baseline_select on dsp.standings_baseline for select
  using (dsp.has_permission('standings', 'view'));
create policy standings_baseline_insert on dsp.standings_baseline for insert
  with check (dsp.has_permission('standings', 'create'));
create policy standings_baseline_update on dsp.standings_baseline for update
  using (dsp.has_permission('standings', 'update')) with check (dsp.has_permission('standings', 'update'));
create policy standings_baseline_delete on dsp.standings_baseline for delete
  using (dsp.has_permission('standings', 'delete'));

create or replace function dsp.driver_standings(p_season uuid, p_category uuid)
 returns table(rank_position integer, driver_id uuid, nickname text, listed boolean, entry_role text, team_id uuid, race_number integer, points integer, wins integer, starts integer)
 language sql stable security definer
 set search_path to 'dsp', 'public'
as $function$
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
    from (select r.did, sum(r.pts)::integer as pts,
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

create or replace function dsp.team_standings(p_season uuid, p_category uuid)
 returns table(rank_position integer, team_id uuid, name text, short_name text, color text, points integer)
 language sql stable security definer
 set search_path to 'dsp', 'public'
as $function$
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
  tot as (select tid, sum(p)::integer as pts from pts group by tid),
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
