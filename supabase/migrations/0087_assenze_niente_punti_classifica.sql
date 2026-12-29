-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0087 - SUPERAMENTO DELLE ASSENZE: NIENTE PUNTI IN CLASSIFICA
--
-- Scelta DSP del 29/12/2026: chi supera le assenze consentite non riceve più la proposta di -10 punti in
-- classifica (non è scritta nei regolamenti). Resta un avviso per lo staff in Race Control → Assenze, come per
-- le più di 5 assenze. Nessun dato esistente viene modificato. Si può rieseguire.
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
           'staff_review', 'Superate le ' || lim.allowed || ' assenze consentite (' || a.absence_no || 'ª assenza, R' || a.round_number || ')',
           null, false, null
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

-- i test 0011 e 0065 girano anche prima di questa migrazione: da qui capiscono quale regola aspettarsi
comment on function dsp.absence_proposals(uuid, uuid) is 'Assenza non segnalata: solo 1 punto patente (0086); superamento: solo avviso (0087)';
