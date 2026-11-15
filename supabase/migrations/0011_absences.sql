-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0011 - INDISPONIBILITÀ E ASSENZE
--
-- Regole (scelte dello staff del 15/11/2026: "segui il regolamento più aggiornato"):
-- * Regolamento 1.3: ogni pilota deve fare almeno il 70% del campionato
--   (Season 1, 10 gare: 3 assenze consentite). Assenze consentite = 30% dei GP
--   della categoria, arrotondato per difetto.
-- * Regolamento 5.1: l'indisponibilità va segnalata entro le 20:00 del giorno di gara.
-- * Un'assenza si conta per GP (Sprint e Gara dello stesso round = 1 assenza).
-- * Assente = pilota ufficiale iscritto che in un GP già caricato risulta DNP
--   (o non compare) in tutte le sessioni.
-- * Il gestionale PROPONE le sanzioni, un giudice le conferma o le scarta:
--     - assenza non segnalata (1ª volta): 1 punto patente        (tabella penalità)
--     - assenza non segnalata (dalla 2ª): 1 punto patente + ultima posizione al GP successivo
--     - superate le assenze consentite: -10 punti in classifica piloti (tabella penalità)
--     - oltre 5 assenze: valutazione dello staff (nessuna sanzione automatica)
-- Si può rieseguire.
-- =====================================================================

create table if not exists dsp.availability (
  id           uuid primary key default gen_random_uuid(),
  driver_id    uuid not null references dsp.drivers(id) on delete cascade,
  event_id     uuid not null references dsp.events(id) on delete cascade,
  declared_at  timestamptz not null default clock_timestamp(),   -- quando il pilota l'ha segnata nel canale
  status       text not null default 'unavailable' check (status in ('unavailable','withdrawn')),  -- withdrawn = poi ha corso
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1,
  unique (driver_id, event_id)
);

-- Collega una decisione alla proposta da cui nasce (così la proposta sparisce dopo la scelta)
alter table dsp.decisions add column if not exists source_key text;
create unique index if not exists decisions_source_key_uq on dsp.decisions (source_key) where source_key is not null;

alter table dsp.availability enable row level security;
drop trigger if exists availability_touch on dsp.availability;
create trigger availability_touch before update on dsp.availability for each row execute function dsp.touch_row();
drop trigger if exists availability_audit on dsp.availability;
create trigger availability_audit after insert or update or delete on dsp.availability for each row execute function dsp.audit_row('race_control');
drop policy if exists availability_select on dsp.availability;
drop policy if exists availability_insert on dsp.availability;
drop policy if exists availability_update on dsp.availability;
drop policy if exists availability_delete on dsp.availability;
create policy availability_select on dsp.availability for select to authenticated using (dsp.has_permission('race_control', 'view'));
create policy availability_insert on dsp.availability for insert to authenticated with check (dsp.has_permission('race_control', 'create'));
create policy availability_update on dsp.availability for update to authenticated using (dsp.has_permission('race_control', 'update')) with check (dsp.has_permission('race_control', 'update'));
create policy availability_delete on dsp.availability for delete to authenticated using (dsp.has_permission('race_control', 'delete'));

-- ---------------------------------------------------------------------
-- Assenze di ogni pilota ufficiale nei GP già caricati
-- ---------------------------------------------------------------------
create or replace function dsp.absence_list(p_season uuid, p_category uuid)
returns table (driver_id uuid, nickname text, event_id uuid, round_number integer, starts_on date,
               announced boolean, absence_no integer, unannounced_no integer)
language sql stable security definer set search_path = dsp, public as $$
  with ev as (   -- GP con almeno un risultato caricato
    select e.* from dsp.events e
    where e.season_id = p_season and e.category_id = p_category and e.kind = 'race'
      and exists (select 1 from dsp.sessions s join dsp.results r on r.session_id = s.id where s.event_id = e.id)
  ),
  ent as (
    select e.driver_id from dsp.entries e
    where e.season_id = p_season and e.category_id = p_category and e.driver_id is not null
      and e.role = 'official' and e.status = 'active'
  ),
  abs as (
    select ent.driver_id, ev.id as event_id, ev.round_number, ev.starts_on,
           exists (select 1 from dsp.availability a
                   where a.driver_id = ent.driver_id and a.event_id = ev.id and a.status = 'unavailable'
                     and a.declared_at <= (ev.starts_on::timestamp + time '20:00') at time zone 'Europe/Rome') as announced
    from ent cross join ev
    where not exists (
      select 1 from dsp.sessions s join dsp.results r on r.session_id = s.id
      where s.event_id = ev.id and r.driver_id = ent.driver_id and r.status <> 'dnp')
  )
  select a.driver_id, d.nickname, a.event_id, a.round_number, a.starts_on, a.announced,
         (row_number() over (partition by a.driver_id order by a.starts_on))::integer,
         case when not a.announced then
           (row_number() over (partition by a.driver_id, a.announced order by a.starts_on))::integer end
  from abs a join dsp.drivers d on d.id = a.driver_id
  where dsp.has_permission('race_control', 'view')
  order by d.nickname, a.starts_on
$$;

-- ---------------------------------------------------------------------
-- Sanzioni proposte (non ancora confermate né scartate)
-- ---------------------------------------------------------------------
create or replace function dsp.absence_proposals(p_season uuid, p_category uuid)
returns table (source_key text, driver_id uuid, nickname text, event_id uuid, round_number integer,
               kind text, description text, licence_points integer, back_of_grid_next boolean, standings_points integer,
               allowed integer)
language sql stable security definer set search_path = dsp, public as $$
  with lim as (
    select floor(count(*) * 0.3)::integer as allowed
    from dsp.events e where e.season_id = p_season and e.category_id = p_category and e.kind = 'race'
  ),
  a as (select * from dsp.absence_list(p_season, p_category)),
  p as (
    select 'absence:' || a.event_id || ':' || a.driver_id || ':unannounced' as k, a.driver_id, a.nickname, a.event_id, a.round_number,
           case when a.unannounced_no = 1 then 'unannounced_first' else 'unannounced_repeat' end as kind,
           'Assenza non segnalata entro le 20:00 (R' || a.round_number || ', ' || a.unannounced_no || 'ª della stagione)' as descr,
           1 as lp, (a.unannounced_no > 1) as bog, null::integer as sp
    from a where not a.announced
    union all
    select 'absence:' || a.event_id || ':' || a.driver_id || ':over_limit', a.driver_id, a.nickname, a.event_id, a.round_number,
           'over_limit', 'Superate le ' || lim.allowed || ' assenze consentite (' || a.absence_no || 'ª assenza, R' || a.round_number || ')',
           null, false, -10
    from a cross join lim where a.absence_no = lim.allowed + 1
    union all
    select 'absence:' || a.event_id || ':' || a.driver_id || ':review', a.driver_id, a.nickname, a.event_id, a.round_number,
           'staff_review', 'Più di 5 assenze: valutazione dello staff (' || a.absence_no || 'ª assenza, R' || a.round_number || ')',
           null, false, null
    from a where a.absence_no = 6
  )
  select p.k, p.driver_id, p.nickname, p.event_id, p.round_number, p.kind, p.descr, p.lp, p.bog, p.sp, (select allowed from lim)
  from p
  where not exists (select 1 from dsp.decisions d where d.source_key = p.k)
    and dsp.has_permission('race_control', 'view')
  order by p.round_number, p.nickname
$$;

revoke all on dsp.availability from public, anon, authenticated;
grant select, insert, update, delete on dsp.availability to authenticated;
grant all on dsp.availability to service_role;
revoke all on function dsp.absence_list(uuid, uuid) from public, anon;
revoke all on function dsp.absence_proposals(uuid, uuid) from public, anon;
grant execute on function dsp.absence_list(uuid, uuid) to authenticated;
grant execute on function dsp.absence_proposals(uuid, uuid) to authenticated;

-- Riepilogo
select to_regclass('dsp.availability') is not null as tabella_indisponibilita,
       (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'dsp' and p.proname in ('absence_list','absence_proposals')) as funzioni;
