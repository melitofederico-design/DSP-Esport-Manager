-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0086 - ASSENZE NON SEGNALATE: VALE LA TABELLA PENALITÀ
--
-- Scelta DSP del 29/12/2026:
-- 1) ogni assenza non segnalata vale 1 punto patente (Tabella Penalità 2.3). Dalla 2ª non c'è più l'ultima
--    posizione al GP successivo: le assenze recidive le valutano gli admin.
-- 2) l'indisponibilità si annulla entro le 20:00 del giorno di gara, come fa già il bot (Campionati 5.1 diceva 21:00).
-- Le sanzioni già registrate non cambiano. Si può rieseguire.
-- =====================================================================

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
           1 as lp, false as bog, null::integer as sp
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
revoke all on function dsp.absence_proposals(uuid, uuid) from public, anon;
grant execute on function dsp.absence_proposals(uuid, uuid) to authenticated;

create or replace function dsp.absence_auto_sanctions(p_event uuid)
returns table (driver_id uuid, nickname text, round_number integer, reason text,
               licence_points integer, back_of_grid_next boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare v_season uuid; v_cat uuid;
begin
  select e.season_id, e.category_id into v_season, v_cat from dsp.events e where e.id = p_event and e.kind = 'race'
    and e.starts_on >= date '2026-12-14';   -- regola in vigore da Suzuka (F1 14/12, F2 16/12)
  if v_season is null or v_cat is null then return; end if;
  -- chi non può registrare penalità in questa categoria: niente in automatico, restano le proposte
  if not (dsp.has_permission('penalties', 'create') and dsp.has_permission('race_control', 'view')
          and dsp.category_allowed(v_cat)) then return; end if;

  return query
  with p as (
    select * from dsp.absence_proposals(v_season, v_cat) x
    where x.event_id = p_event and x.kind in ('unannounced_first', 'unannounced_repeat')
  ),
  ins as (
    insert into dsp.decisions (season_id, category_id, event_id, driver_id, outcome, licence_points,
                               back_of_grid_next, standings_points, reason, source_key)
    select v_season, v_cat, p.event_id, p.driver_id, 'sanction', 1, false, null,
           'Assenza non segnalata entro le 20:00 (R' || p.round_number || ', ' || (c.prior + 1)
             || 'ª sanzionata della stagione) – registrata in automatico al caricamento dei risultati', p.source_key
    from p
    cross join lateral (
      select count(*)::integer as prior from dsp.decisions d
      where d.driver_id = p.driver_id and d.season_id = v_season and d.outcome = 'sanction' and d.status = 'active'
        and d.source_key like 'absence:%:unannounced') c
    on conflict do nothing
    returning decisions.driver_id, decisions.reason, decisions.licence_points, decisions.back_of_grid_next
  )
  select ins.driver_id, d.nickname, (select e.round_number from dsp.events e where e.id = p_event),
         ins.reason, ins.licence_points, ins.back_of_grid_next
  from ins join dsp.drivers d on d.id = ins.driver_id
  order by d.nickname;
end $$;
revoke all on function dsp.absence_auto_sanctions(uuid) from public, anon;
grant execute on function dsp.absence_auto_sanctions(uuid) to authenticated;

-- i test 0011 e 0065 girano anche prima di questa migrazione: da qui capiscono quale regola aspettarsi
comment on function dsp.absence_proposals(uuid, uuid) is 'Assenza non segnalata: solo 1 punto patente (0086)';

update dsp.regulations
set content = replace(content, 'cancellabile comunicandolo ai responsabili entro le 21:00.', 'cancellabile entro la stessa ora, dopo decide lo staff (aggiornamento del 29/12/2026).')
where key = 'campionati' and content like '%cancellabile comunicandolo ai responsabili entro le 21:00.%';
