-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0010 - RACE CONTROL, PENALITÀ, PATENTE A PUNTI (Fase 4)
--
-- Regole applicate (regolamento DSP + scelte dello staff del 15/11/2026):
-- * Segnalazioni importate dal modulo dei piloti (o inserite a mano), con difese.
-- * Scadenze (tabella 7.3): segnalazione, difesa e responso entro le 23:59 del
--   1°, 2° e 3° giorno dopo la gara (F1 lun -> mar/mer/gio, F2 mer -> gio/ven/sab).
-- * La commissione decide fuori dall'app: un giudice registra la decisione finale.
--   Nessun ricorso; gli amministratori possono sempre correggere o annullare.
-- * Una decisione può contenere: secondi, posizioni di penalità, squalifica,
--   punti patente tolti, warning, reprimenda, partenza dall'ultima posizione
--   al prossimo GP, punti tolti dalla classifica piloti.
-- * Classifica finale: prima i secondi, poi le posizioni (7.5).
-- * 2 warning nella stagione = -1 punto patente (automatico). Conteggio per stagione.
-- * 2 reprimende = partenza dall'ultima posizione al prossimo GP; poi il conteggio riparte.
-- * Patente: massimo 8; a 0 scatta la squalifica per il GP successivo e la patente
--   riparte da 2 (9.2). Non va mai sotto zero.
-- * Modificare a mano i punti patente di un pilota crea una "rettifica manuale".
-- Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. SCADENZE PER CATEGORIA (giorni dopo la gara, alle 23:59)
-- ---------------------------------------------------------------------
alter table dsp.categories add column if not exists report_deadline_days  integer not null default 1;
alter table dsp.categories add column if not exists defense_deadline_days integer not null default 2;
alter table dsp.categories add column if not exists verdict_deadline_days integer not null default 3;

-- ---------------------------------------------------------------------
-- 2. TABELLE
-- ---------------------------------------------------------------------
create table if not exists dsp.incident_reports (
  id                  uuid primary key default gen_random_uuid(),
  code                text unique,                     -- es. F1-R5-003 (automatico)
  event_id            uuid not null references dsp.events(id) on delete restrict,
  session_kind        text not null default 'race' check (session_kind in ('race','sprint','qualifying','other')),
  reporter_driver_id  uuid references dsp.drivers(id) on delete set null,
  reporter_name       text,                            -- come scritto nel modulo
  involved_driver_ids uuid[] not null default '{}',
  involved_names      text,                            -- come scritto nel modulo
  lap                 text,
  corner              text,
  description         text,
  media_urls          text[] not null default '{}',
  submitted_at        timestamptz not null default now(),
  source              text not null default 'manual' check (source in ('manual','import')),
  import_key          text unique,                     -- evita doppioni quando si reimporta il modulo
  status              text not null default 'open' check (status in ('open','decided','dismissed')),
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             integer not null default 1
);
create index if not exists incident_reports_event_idx on dsp.incident_reports (event_id);

create table if not exists dsp.report_defenses (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references dsp.incident_reports(id) on delete cascade,
  driver_id     uuid references dsp.drivers(id) on delete set null,
  author_name   text,
  text          text,
  media_urls    text[] not null default '{}',
  submitted_at  timestamptz not null default now(),
  source        text not null default 'manual' check (source in ('manual','import')),
  import_key    text unique,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1
);
create index if not exists report_defenses_report_idx on dsp.report_defenses (report_id);

create table if not exists dsp.decisions (
  id                    uuid primary key default gen_random_uuid(),
  report_id             uuid references dsp.incident_reports(id) on delete set null,
  season_id             uuid not null references dsp.seasons(id) on delete restrict,
  category_id           uuid references dsp.categories(id) on delete restrict,
  event_id              uuid references dsp.events(id) on delete restrict,
  target_session_id     uuid references dsp.sessions(id) on delete set null,  -- gara su cui si applicano secondi/posizioni/squalifica
  driver_id             uuid not null references dsp.drivers(id) on delete restrict,
  outcome               text not null default 'sanction' check (outcome in ('sanction','no_action')),
  time_penalty_seconds  numeric check (time_penalty_seconds is null or time_penalty_seconds >= 0),
  position_penalty      integer check (position_penalty is null or position_penalty >= 0),
  disqualified          boolean not null default false,
  licence_points        integer check (licence_points is null or licence_points >= 0),  -- punti patente TOLTI
  warning               boolean not null default false,
  reprimand             boolean not null default false,
  back_of_grid_next     boolean not null default false,
  standings_points      integer,                -- punti tolti (negativi) o aggiunti alla classifica piloti
  reason                text,
  decided_by            uuid default auth.uid(),
  decided_at            timestamptz not null default clock_timestamp(),
  status                text not null default 'active' check (status in ('active','cancelled')),
  notes                 text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  version               integer not null default 1
);
create index if not exists decisions_driver_idx on dsp.decisions (driver_id, season_id);
create index if not exists decisions_report_idx on dsp.decisions (report_id);

create table if not exists dsp.licence_movements (
  id           uuid primary key default gen_random_uuid(),
  driver_id    uuid not null references dsp.drivers(id) on delete cascade,
  season_id    uuid references dsp.seasons(id) on delete set null,
  delta        integer not null,
  kind         text not null check (kind in ('opening','decision','warnings','recharge','manual')),
  decision_id  uuid references dsp.decisions(id) on delete cascade,
  reason       text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default clock_timestamp(),   -- conta l'ordine: il saldo si calcola in sequenza
  updated_at   timestamptz not null default now(),
  version      integer not null default 1
);
create index if not exists licence_movements_driver_idx on dsp.licence_movements (driver_id, created_at);

-- Le decisioni dei giudici diventano correzioni del risultato (secondi, posizioni, squalifica)
alter table dsp.result_adjustments add column if not exists positions integer;
alter table dsp.result_adjustments add column if not exists decision_id uuid references dsp.decisions(id) on delete cascade;
alter table dsp.result_adjustments drop constraint if exists result_adjustments_kind_check;
alter table dsp.result_adjustments add constraint result_adjustments_kind_check
  check (kind in ('time_penalty','disqualification','points','position_penalty'));

-- ---------------------------------------------------------------------
-- 3. VERSIONE, REGISTRO OPERAZIONI, RLS
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select * from (values
      ('incident_reports',  'race_control'),
      ('report_defenses',   'race_control'),
      ('decisions',         'penalties'),
      ('licence_movements', 'licenses')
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
-- 4. CODICE AUTOMATICO DELLE SEGNALAZIONI (F1-R5-001)
-- ---------------------------------------------------------------------
create or replace function dsp.report_code() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare v_prefix text; n integer;
begin
  if new.code is null or new.code = '' then
    select coalesce(c.code, 'GEN') || '-R' || coalesce(e.round_number::text, '0') into v_prefix
    from dsp.events e left join dsp.categories c on c.id = e.category_id where e.id = new.event_id;
    select count(*) + 1 into n from dsp.incident_reports where event_id = new.event_id;
    loop
      new.code := v_prefix || '-' || lpad(n::text, 3, '0');
      exit when not exists (select 1 from dsp.incident_reports where code = new.code);
      n := n + 1;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists incident_reports_code on dsp.incident_reports;
create trigger incident_reports_code before insert on dsp.incident_reports
  for each row execute function dsp.report_code();

-- ---------------------------------------------------------------------
-- 5. PATENTE A PUNTI: saldo calcolato dai movimenti
-- ---------------------------------------------------------------------
create or replace function dsp.licence_state(p_driver uuid)
returns table (balance integer, resets integer, last_reset_at timestamptz)
language plpgsql stable security definer set search_path = dsp, public as $$
declare m record; b integer := 0; z integer := 0; zt timestamptz := null; started boolean := false;
begin
  for m in select * from dsp.licence_movements where driver_id = p_driver order by created_at, id loop
    started := true;
    b := least(8, b + m.delta);
    if b <= 0 then            -- 9.2: patente azzerata -> squalifica al GP successivo, si riparte da 2
      z := z + 1; zt := m.created_at; b := 2;
    end if;
  end loop;
  if not started then
    return query select null::integer, 0, null::timestamptz;
  else
    return query select b, z, zt;
  end if;
end $$;

-- Aggiorna il valore mostrato nell'anagrafica piloti (drivers.licence_points)
create or replace function dsp.refresh_licence(p_driver uuid) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare v integer;
begin
  select balance into v from dsp.licence_state(p_driver);
  perform set_config('dsp.licence_sync', '1', true);
  update dsp.drivers set licence_points = v where id = p_driver and licence_points is distinct from v;
  perform set_config('dsp.licence_sync', '', true);
end $$;

create or replace function dsp.licence_movement_changed() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform dsp.refresh_licence(old.driver_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform dsp.refresh_licence(new.driver_id); end if;
  return null;
end $$;
drop trigger if exists licence_movements_refresh on dsp.licence_movements;
create trigger licence_movements_refresh after insert or update or delete on dsp.licence_movements
  for each row execute function dsp.licence_movement_changed();

-- Se un amministratore cambia a mano i punti patente nell'anagrafica, diventa una rettifica manuale
create or replace function dsp.driver_licence_edited() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare cur integer;
begin
  if coalesce(current_setting('dsp.licence_sync', true), '') = '1' then return null; end if;
  if new.licence_points is null or new.licence_points is not distinct from old.licence_points then return null; end if;
  select balance into cur from dsp.licence_state(new.id);
  insert into dsp.licence_movements (driver_id, delta, kind, reason)
  values (new.id, new.licence_points - coalesce(cur, 0), case when cur is null then 'opening' else 'manual' end,
          'Modifica manuale dei punti patente dall''anagrafica');
  return null;
end $$;
drop trigger if exists drivers_licence_edit on dsp.drivers;
create trigger drivers_licence_edit after update of licence_points on dsp.drivers
  for each row execute function dsp.driver_licence_edited();

-- ---------------------------------------------------------------------
-- 6. UNA DECISIONE AGGIORNA DA SOLA RISULTATO, PATENTE E WARNING
-- ---------------------------------------------------------------------
create or replace function dsp.decision_fill() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.event_id is not null then
    select e.season_id, coalesce(new.category_id, e.category_id) into new.season_id, new.category_id
    from dsp.events e where e.id = new.event_id;
  end if;
  return new;
end $$;
drop trigger if exists decisions_fill on dsp.decisions;
create trigger decisions_fill before insert or update on dsp.decisions
  for each row execute function dsp.decision_fill();

create or replace function dsp.sync_warnings(p_driver uuid, p_season uuid) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare n integer; i integer;
begin
  delete from dsp.licence_movements where driver_id = p_driver and season_id = p_season and kind = 'warnings';
  select count(*) into n from dsp.decisions
  where driver_id = p_driver and season_id = p_season and status = 'active' and outcome = 'sanction' and warning;
  for i in 1 .. (n / 2) loop
    insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at)
    select p_driver, p_season, -1, 'warnings', 'Raggiunti 2 warning (' || (i * 2) || '° warning della stagione)',
           (select decided_at from dsp.decisions
            where driver_id = p_driver and season_id = p_season and status = 'active' and outcome = 'sanction' and warning
            order by decided_at, id offset (i * 2 - 1) limit 1);
  end loop;
end $$;

create or replace function dsp.sync_decision() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare d dsp.decisions; v_result uuid;
begin
  if tg_op in ('UPDATE','DELETE') then
    delete from dsp.result_adjustments where decision_id = old.id;
    delete from dsp.licence_movements where decision_id = old.id;
  end if;

  if tg_op in ('INSERT','UPDATE') then
    d := new;
    if d.status = 'active' and d.outcome = 'sanction' then
      if d.target_session_id is not null then
        select r.id into v_result from dsp.results r where r.session_id = d.target_session_id and r.driver_id = d.driver_id;
        if v_result is not null then
          if coalesce(d.time_penalty_seconds, 0) > 0 then
            insert into dsp.result_adjustments (result_id, kind, seconds, reason, decision_id)
            values (v_result, 'time_penalty', d.time_penalty_seconds, d.reason, d.id);
          end if;
          if coalesce(d.position_penalty, 0) > 0 then
            insert into dsp.result_adjustments (result_id, kind, positions, reason, decision_id)
            values (v_result, 'position_penalty', d.position_penalty, d.reason, d.id);
          end if;
          if d.disqualified then
            insert into dsp.result_adjustments (result_id, kind, reason, decision_id)
            values (v_result, 'disqualification', d.reason, d.id);
          end if;
        end if;
      end if;
      if coalesce(d.licence_points, 0) > 0 then
        insert into dsp.licence_movements (driver_id, season_id, delta, kind, decision_id, reason, created_at)
        values (d.driver_id, d.season_id, -d.licence_points, 'decision', d.id, d.reason, d.decided_at);
      end if;
    end if;
    perform dsp.sync_warnings(new.driver_id, new.season_id);
  end if;

  if tg_op in ('UPDATE','DELETE') then
    if tg_op = 'DELETE' or old.driver_id <> new.driver_id or old.season_id <> new.season_id then
      perform dsp.sync_warnings(old.driver_id, old.season_id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists decisions_sync on dsp.decisions;
create trigger decisions_sync after insert or update or delete on dsp.decisions
  for each row execute function dsp.sync_decision();

-- Se il risultato viene caricato DOPO la decisione, la decisione si applica comunque
create or replace function dsp.results_apply_decisions() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  update dsp.decisions set updated_at = now()
  where target_session_id = new.session_id and driver_id = new.driver_id and status = 'active'
    and not exists (select 1 from dsp.result_adjustments a where a.decision_id = dsp.decisions.id);
  return null;
end $$;
drop trigger if exists results_apply_decisions on dsp.results;
create trigger results_apply_decisions after insert on dsp.results
  for each row execute function dsp.results_apply_decisions();

-- ---------------------------------------------------------------------
-- 7. CALCOLO DELLA SESSIONE: prima i secondi, poi le posizioni di penalità (7.5)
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
      (case when k.fpos is not null then coalesce(rule.points[k.fpos], 0) else 0 end)::integer as base_pts,
      (case when k.fpos is not null and s.pole_driver_id = k.did
                 and (rule.pole_top_n is null or k.fpos <= rule.pole_top_n)
            then coalesce(rule.pole_points, 0) else 0 end
       + case when k.fpos is not null and s.fastest_lap_driver_id = k.did
                 and (rule.fastest_lap_top_n is null or k.fpos <= rule.fastest_lap_top_n)
            then coalesce(rule.fastest_lap_points, 0) else 0 end)::integer as bonus_pts
  ) p
$$;

-- Classifica piloti: aggiunge i punti tolti/aggiunti dai giudici sulla classifica (es. -10 per assenze)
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
  tot as (
    select coalesce(a.did, pen.did) as did,
           coalesce(a.pts, 0) + coalesce(pen.pts, 0) as pts,
           coalesce(a.wins, 0) as wins, coalesce(a.starts, 0) as starts
    from (select r.did, sum(r.pts)::integer as pts,
                 (count(*) filter (where r.kind = 'race' and r.fpos = 1))::integer as wins,
                 (count(*) filter (where r.st <> 'dnp'))::integer as starts
          from res r group by r.did) a
    full join pen on pen.did = a.did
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

-- ---------------------------------------------------------------------
-- 8. QUADRO PATENTI DELLA STAGIONE (pagina "Patenti a punti")
-- ---------------------------------------------------------------------
create or replace function dsp.licence_overview(p_season uuid)
returns table (
  driver_id uuid, nickname text, balance integer, resets integer, last_reset_at timestamptz,
  warnings integer, warnings_pending integer, reprimands integer, reprimands_pending integer,
  back_of_grid integer, licence_lost integer
)
language sql stable security definer set search_path = dsp, public as $$
  with drv as (
    select distinct e.driver_id as did from dsp.entries e where e.season_id = p_season and e.driver_id is not null
    union
    select d.driver_id from dsp.decisions d where d.season_id = p_season
    union
    select m.driver_id from dsp.licence_movements m where m.season_id = p_season
  ),
  dec as (
    select d.driver_id as did,
           (count(*) filter (where d.warning))::integer as w,
           (count(*) filter (where d.reprimand))::integer as r,
           (count(*) filter (where d.back_of_grid_next))::integer as bog,
           coalesce(sum(d.licence_points), 0)::integer as lp
    from dsp.decisions d
    where d.season_id = p_season and d.status = 'active' and d.outcome = 'sanction'
    group by d.driver_id
  )
  select v.did, dr.nickname, st.balance, st.resets, st.last_reset_at,
         coalesce(dec.w, 0), coalesce(dec.w, 0) % 2,
         coalesce(dec.r, 0), coalesce(dec.r, 0) % 2,
         coalesce(dec.bog, 0) + coalesce(dec.r, 0) / 2,
         coalesce(dec.lp, 0) + coalesce(dec.w, 0) / 2
  from drv v
  join dsp.drivers dr on dr.id = v.did
  left join dec on dec.did = v.did
  cross join lateral dsp.licence_state(v.did) st
  where dsp.has_permission('licenses', 'view')
  order by st.balance nulls last, dr.nickname
$$;

-- ---------------------------------------------------------------------
-- 9. PRIVILEGI
-- ---------------------------------------------------------------------
revoke all on dsp.incident_reports, dsp.report_defenses, dsp.decisions, dsp.licence_movements from public, anon, authenticated;
grant select, insert, update, delete on dsp.incident_reports, dsp.report_defenses, dsp.decisions, dsp.licence_movements to authenticated;
grant all on dsp.incident_reports, dsp.report_defenses, dsp.decisions, dsp.licence_movements to service_role;

revoke all on function dsp.report_code() from public, anon, authenticated;
revoke all on function dsp.licence_state(uuid) from public, anon, authenticated;
revoke all on function dsp.refresh_licence(uuid) from public, anon, authenticated;
revoke all on function dsp.licence_movement_changed() from public, anon, authenticated;
revoke all on function dsp.driver_licence_edited() from public, anon, authenticated;
revoke all on function dsp.decision_fill() from public, anon, authenticated;
revoke all on function dsp.sync_warnings(uuid, uuid) from public, anon, authenticated;
revoke all on function dsp.sync_decision() from public, anon, authenticated;
revoke all on function dsp.results_apply_decisions() from public, anon, authenticated;
revoke all on function dsp.calc_session(uuid) from public, anon, authenticated;
revoke all on function dsp.licence_overview(uuid) from public, anon;
grant execute on function dsp.licence_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 10. DATI DI PARTENZA (una sola volta)
--  * saldo patente attuale = punti PP delle classifiche DSP (già in anagrafica)
--  * reprimende già presenti nelle classifiche dopo il Round 5
-- ---------------------------------------------------------------------
do $seed$
declare v_season uuid; v_f1 uuid; v_f2 uuid;
begin
  if exists (select 1 from dsp.seed_log where name = '0010_race_control') then
    raise notice 'Dati 0010 già caricati: non faccio nulla.';
    return;
  end if;

  perform set_config('dsp.licence_sync', '1', true);
  insert into dsp.licence_movements (driver_id, delta, kind, reason, created_at)
  select d.id, d.licence_points, 'opening', 'Saldo iniziale dalle classifiche DSP dopo il Round 5', '2026-11-15 00:00:00+01'
  from dsp.drivers d where d.licence_points is not null;
  perform set_config('dsp.licence_sync', '', true);

  select se.id into v_season from dsp.seasons se join dsp.championships ch on ch.id = se.championship_id
  where ch.name = 'DSP F1 26' and se.name = 'Season 1';
  select id into v_f1 from dsp.categories c where c.code = 'F1' and c.championship_id = (select championship_id from dsp.seasons where id = v_season);
  select id into v_f2 from dsp.categories c where c.code = 'F2' and c.championship_id = (select championship_id from dsp.seasons where id = v_season);

  if v_season is not null then
    insert into dsp.decisions (season_id, category_id, driver_id, reprimand, reason, decided_by, decided_at)
    select v_season, v.cat, d.id, true,
           'Reprimenda presente nella classifica DSP dopo il Round 5 (colonna R), importata', null, '2026-11-15 00:00:00+01'
    from (values ('DSP_RickyRDV', v_f1), ('Bietto1898', v_f2), ('DSP KODO017', v_f2)) as v(nick, cat)
    join dsp.drivers d on d.nickname = v.nick;
  end if;

  insert into dsp.seed_log (name) values ('0010_race_control');
end $seed$;

-- Riepilogo da controllare
select (select count(*) from dsp.licence_movements where kind = 'opening') as saldi_iniziali,
       (select count(*) from dsp.decisions where reprimand) as reprimende_importate,
       (select count(*) from dsp.drivers d
        where d.licence_points is distinct from (select balance from dsp.licence_state(d.id))) as patenti_non_allineate;
