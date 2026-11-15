-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0008 - RISULTATI E CLASSIFICHE (Fase 3)
--
-- REGOLA BASE: la classifica non viene mai "scritta": è sempre calcolata da
--   risultato della gara (come nel PNG)  +  decisioni dei giudici (correzioni)
-- quindi una penalità o un ricorso accolto la aggiornano da soli, e il
-- risultato caricato non va mai rifatto.
--
-- Punteggi dal regolamento 1.6 (modificabili nella tabella scoring_rules):
--   Gara:   25-18-15-12-10-8-6-4-2-1, +1 pole, +1 giro veloce (solo se in TOP 10)
--   Sprint: 8-7-6-5-4-3-2-1, nessun punto bonus
--   I punti vanno solo a chi taglia il traguardo.
-- Ruolo del pilota nel singolo risultato:
--   official  = pilota ufficiale        -> punti pilota + punti team
--   wild_card = wild card (asterisco)   -> punti team; i punti pilota restano
--               accumulati ed entrano in classifica se ottiene il sedile (5.4.2)
--   substitute = sostituto              -> solo punti team
-- Pari merito tra piloti (6.2): più vittorie, più secondi posti, ecc.;
--   prima i risultati di Gara, poi quelli delle Sprint.
-- Nessun dato personale. Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABELLE
-- ---------------------------------------------------------------------
-- Nomi alternativi dei piloti (nei PNG lo stesso pilota compare con nomi diversi)
create table if not exists dsp.driver_aliases (
  id          uuid primary key default gen_random_uuid(),
  driver_id   uuid not null references dsp.drivers(id) on delete cascade,
  alias       text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);
create unique index if not exists driver_aliases_alias_uq on dsp.driver_aliases (lower(alias));

create table if not exists dsp.scoring_rules (
  id                  uuid primary key default gen_random_uuid(),
  season_id           uuid not null references dsp.seasons(id) on delete cascade,
  session_kind        text not null check (session_kind in ('race','sprint')),
  points              integer[] not null,          -- punti per posizione finale: 1°, 2°, 3°...
  pole_points         integer not null default 0,
  pole_top_n          integer,                     -- vuoto = nessuna condizione sul piazzamento
  fastest_lap_points  integer not null default 0,
  fastest_lap_top_n   integer,                     -- es. 10 = solo se arriva nei primi 10
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             integer not null default 1,
  unique (season_id, session_kind)
);

-- Una sessione con risultato: la Gara o la Sprint di un evento del calendario
create table if not exists dsp.sessions (
  id                     uuid primary key default gen_random_uuid(),
  event_id               uuid not null references dsp.events(id) on delete restrict,
  kind                   text not null check (kind in ('race','sprint')),
  status                 text not null default 'provisional' check (status in ('provisional','official')),
  winner_time            text,
  pole_driver_id         uuid references dsp.drivers(id) on delete restrict,
  pole_time              text,
  fastest_lap_driver_id  uuid references dsp.drivers(id) on delete restrict,
  fastest_lap_time       text,
  driver_of_the_race_id  uuid references dsp.drivers(id) on delete restrict,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  version                integer not null default 1,
  unique (event_id, kind)
);

create table if not exists dsp.results (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references dsp.sessions(id) on delete cascade,
  finish_order  integer not null check (finish_order > 0),   -- ordine delle righe nel risultato
  driver_id     uuid not null references dsp.drivers(id) on delete restrict,
  team_id       uuid references dsp.teams(id) on delete restrict,
  role          text not null default 'official' check (role in ('official','wild_card','substitute')),
  status        text not null default 'classified' check (status in ('classified','dnf','dnp','dsq')),
  gap_ms        bigint,                 -- distacco dal vincitore in millesimi (0 = vincitore)
  laps_behind   integer not null default 0,
  gap_text      text,                   -- testo come nel PNG (+6,348 / +1 Lap / DNF / DNP)
  grid          integer,
  pits          integer,
  game_penalty  text,                   -- penalità del gioco, già compresa nel distacco
  png_points    integer,                -- punti stampati nel PNG (bonus compresi), solo per controllo
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1,
  unique (session_id, driver_id)
);
create index if not exists results_session_idx on dsp.results (session_id, finish_order);

-- Correzioni decise dai giudici dopo la gara (la Fase 4 le collegherà ai giudizi)
create table if not exists dsp.result_adjustments (
  id          uuid primary key default gen_random_uuid(),
  result_id   uuid not null references dsp.results(id) on delete cascade,
  kind        text not null check (kind in ('time_penalty','disqualification','points')),
  seconds     numeric,                  -- per time_penalty
  points      integer,                  -- per points: negativo = punti tolti
  reason      text,
  active      boolean not null default true,   -- false = annullata (es. ricorso accolto)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);
create index if not exists result_adjustments_result_idx on dsp.result_adjustments (result_id);

-- ---------------------------------------------------------------------
-- 2. VERSIONE, REGISTRO OPERAZIONI, RLS
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select * from (values
      ('driver_aliases',     'drivers'),
      ('scoring_rules',      'championships'),
      ('sessions',           'results'),
      ('results',            'results'),
      ('result_adjustments', 'penalties')
    ) as v(t, m)
  loop
    execute format('alter table dsp.%I enable row level security', r.t);
    execute format('drop trigger if exists %I on dsp.%I', r.t || '_touch', r.t);
    execute format('create trigger %I before update on dsp.%I for each row execute function dsp.touch_row()', r.t || '_touch', r.t);
    execute format('drop trigger if exists %I on dsp.%I', r.t || '_audit', r.t);
    execute format('create trigger %I after insert or update or delete on dsp.%I for each row execute function dsp.audit_row(%L)', r.t || '_audit', r.t, r.m);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_select', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_insert', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_update', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_delete', r.t);
    execute format('create policy %I on dsp.%I for select to authenticated using (dsp.has_permission(%L, ''view''))', r.t || '_select', r.t, r.m);
    execute format('create policy %I on dsp.%I for insert to authenticated with check (dsp.has_permission(%L, ''create''))', r.t || '_insert', r.t, r.m);
    execute format('create policy %I on dsp.%I for update to authenticated using (dsp.has_permission(%L, ''update'')) with check (dsp.has_permission(%L, ''update''))', r.t || '_update', r.t, r.m, r.m);
    execute format('create policy %I on dsp.%I for delete to authenticated using (dsp.has_permission(%L, ''delete''))', r.t || '_delete', r.t, r.m);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. RISULTATI UFFICIALI: li tocca solo chi ha il permesso "Approva" sui Risultati
--    (gli amministratori sempre). Le correzioni dei giudici restano sempre possibili.
-- ---------------------------------------------------------------------
create or replace function dsp.guard_official() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare v_session uuid; v_official boolean := false;
begin
  if auth.uid() is not null and not dsp.has_permission('results', 'approve') then
    if tg_table_name = 'sessions' then
      if tg_op = 'INSERT' then v_official := (new.status = 'official');
      elsif tg_op = 'UPDATE' then v_official := (old.status = 'official' or new.status = 'official');
      else v_official := (old.status = 'official');
      end if;
    else
      if tg_op = 'DELETE' then v_session := old.session_id; else v_session := new.session_id; end if;
      select (s.status = 'official') into v_official from dsp.sessions s where s.id = v_session;
    end if;
    if coalesce(v_official, false) then
      raise exception 'Risultato ufficiale: serve il permesso "Approva" sui Risultati per modificarlo';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists sessions_guard on dsp.sessions;
create trigger sessions_guard before insert or update or delete on dsp.sessions
  for each row execute function dsp.guard_official();
drop trigger if exists results_guard on dsp.results;
create trigger results_guard before insert or update or delete on dsp.results
  for each row execute function dsp.guard_official();

-- ---------------------------------------------------------------------
-- 4. CALCOLO DELLA CLASSIFICA DI UNA SESSIONE (uso interno)
-- ---------------------------------------------------------------------
create or replace function dsp.calc_session(p_session uuid)
returns table (
  result_id uuid, session_id uuid, driver_id uuid, team_id uuid, role text,
  finish_order integer, final_position integer, status text, penalty_seconds numeric,
  base_points integer, bonus_points integer, adjustment_points integer, points integer, png_points integer
)
language sql stable security definer set search_path = dsp, public as $$
  with s as (
    select se.id, se.kind, se.pole_driver_id, se.fastest_lap_driver_id, ev.season_id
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
           coalesce(bool_or(a.kind = 'disqualification'), false) as dsq,
           coalesce(sum(a.points) filter (where a.kind = 'points'), 0)::integer as pts
    from dsp.result_adjustments a join dsp.results r0 on r0.id = a.result_id
    where a.active and r0.session_id = p_session
    group by a.result_id
  ),
  base as (
    select r.id as rid, r.session_id as sid, r.driver_id as did, r.team_id as tid, r.role as rrole,
           r.finish_order as ord, r.laps_behind as laps, r.png_points as png,
           coalesce(adj.secs, 0) as secs, coalesce(adj.pts, 0) as adj_pts,
           case when coalesce(adj.dsq, false) then 'dsq' else r.status end as fstatus,
           -- distacco "a salire": senza penalità l'ordine finale coincide sempre con quello caricato
           max(coalesce(r.gap_ms, 0)) over (partition by r.laps_behind order by r.finish_order
                                            rows between unbounded preceding and current row) as eff_gap
    from dsp.results r left join adj on adj.rid = r.id
    where r.session_id = p_session
  ),
  ranked as (
    select b.*,
           case when b.fstatus = 'classified' then
             (row_number() over (partition by (b.fstatus = 'classified')
                                 order by b.laps, b.eff_gap + b.secs * 1000, b.ord))::integer
           end as fpos
    from base b
  )
  select k.rid, k.sid, k.did, k.tid, k.rrole, k.ord, k.fpos, k.fstatus, k.secs,
         p.base_pts, p.bonus_pts, k.adj_pts, p.base_pts + p.bonus_pts + k.adj_pts, k.png
  from ranked k
  cross join s
  left join rule on true
  cross join lateral (
    select
      (case when k.fpos is not null then coalesce(rule.points[k.fpos], 0) else 0 end)::integer as base_pts,
      (case when k.fpos is not null and s.pole_driver_id = k.did
                 and (rule.pole_top_n is null or k.fpos <= rule.pole_top_n)
            then coalesce(rule.pole_points, 0) else 0 end
       + case when k.fpos is not null and s.fastest_lap_driver_id = k.did
                 and (rule.fastest_lap_top_n is null or k.fpos <= rule.fastest_lap_top_n)
            then coalesce(rule.fastest_lap_points, 0) else 0 end)::integer as bonus_pts
  ) p
$$;

-- ---------------------------------------------------------------------
-- 5. FUNZIONI USATE DALL'APP (controllano i permessi)
-- ---------------------------------------------------------------------
create or replace function dsp.session_classification(p_session uuid)
returns table (
  result_id uuid, session_id uuid, driver_id uuid, team_id uuid, role text,
  finish_order integer, final_position integer, status text, penalty_seconds numeric,
  base_points integer, bonus_points integer, adjustment_points integer, points integer, png_points integer
)
language sql stable security definer set search_path = dsp, public as $$
  select c.* from dsp.calc_session(p_session) c
  where dsp.has_permission('results', 'view')
  order by c.final_position nulls last, c.finish_order
$$;

create or replace function dsp.driver_standings(p_season uuid, p_category uuid)
returns table (
  rank_position integer, driver_id uuid, nickname text, listed boolean, entry_role text,
  team_id uuid, race_number integer, points integer, wins integer, starts integer
)
language sql stable security definer set search_path = dsp, public as $$
  with sess as (
    select se.id, se.kind
    from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
  ),
  res as (   -- i sostituti non portano punti pilota
    select c.driver_id as did, c.points as pts, c.final_position as fpos, c.status as st, x.kind
    from sess x cross join lateral dsp.calc_session(x.id) c
    where c.role in ('official', 'wild_card')
  ),
  tot as (
    select r.did, sum(r.pts)::integer as pts,
           (count(*) filter (where r.kind = 'race' and r.fpos = 1))::integer as wins,
           (count(*) filter (where r.st <> 'dnp'))::integer as starts
    from res r group by r.did
  ),
  cb as (   -- conteggio dei piazzamenti per il pari merito (6.2)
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
           coalesce(ent.erole = 'official', false) as listed
    from ent full join tot on tot.did = ent.did
  )
  select case when a.listed then
           (row_number() over (partition by a.listed
                               order by a.pts desc, cb.race_cb desc nulls last, cb.sprint_cb desc nulls last, d.nickname))::integer
         end,
         a.did, d.nickname, a.listed, a.erole, a.tid, a.num, a.pts, a.wins, a.starts
  from allr a
  join dsp.drivers d on d.id = a.did
  left join cb on cb.did = a.did
  where dsp.has_permission('standings', 'view')
  order by a.listed desc, a.pts desc, cb.race_cb desc nulls last, cb.sprint_cb desc nulls last, d.nickname
$$;

create or replace function dsp.team_standings(p_season uuid, p_category uuid)
returns table (rank_position integer, team_id uuid, name text, short_name text, color text, points integer)
language sql stable security definer set search_path = dsp, public as $$
  with sess as (
    select se.id
    from dsp.sessions se join dsp.events ev on ev.id = se.event_id
    where ev.season_id = p_season and ev.category_id = p_category
  ),
  tot as (   -- ogni risultato porta punti alla vettura con cui è stato ottenuto
    select c.team_id as tid, sum(c.points)::integer as pts
    from sess x cross join lateral dsp.calc_session(x.id) c
    where c.team_id is not null group by c.team_id
  ),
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
$$;

-- ---------------------------------------------------------------------
-- 6. PRIVILEGI
-- ---------------------------------------------------------------------
revoke all on dsp.driver_aliases, dsp.scoring_rules, dsp.sessions, dsp.results, dsp.result_adjustments
  from public, anon, authenticated;
grant select, insert, update, delete
  on dsp.driver_aliases, dsp.scoring_rules, dsp.sessions, dsp.results, dsp.result_adjustments to authenticated;
grant all on dsp.driver_aliases, dsp.scoring_rules, dsp.sessions, dsp.results, dsp.result_adjustments to service_role;

revoke all on function dsp.guard_official() from public, anon, authenticated;
revoke all on function dsp.calc_session(uuid) from public, anon, authenticated;
revoke all on function dsp.session_classification(uuid) from public, anon;
revoke all on function dsp.driver_standings(uuid, uuid) from public, anon;
revoke all on function dsp.team_standings(uuid, uuid) from public, anon;
grant execute on function dsp.session_classification(uuid) to authenticated;
grant execute on function dsp.driver_standings(uuid, uuid) to authenticated;
grant execute on function dsp.team_standings(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. PUNTEGGI DEL REGOLAMENTO per tutte le stagioni esistenti (non sovrascrive)
-- ---------------------------------------------------------------------
insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, pole_top_n, fastest_lap_points, fastest_lap_top_n)
select s.id, 'race', array[25,18,15,12,10,8,6,4,2,1], 1, null, 1, 10 from dsp.seasons s
on conflict (season_id, session_kind) do nothing;
insert into dsp.scoring_rules (season_id, session_kind, points, pole_points, pole_top_n, fastest_lap_points, fastest_lap_top_n)
select s.id, 'sprint', array[8,7,6,5,4,3,2,1], 0, null, 0, null from dsp.seasons s
on conflict (season_id, session_kind) do nothing;

-- Fine migrazione 0008
