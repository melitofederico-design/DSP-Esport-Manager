-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0029 - PUNTI GARA PER GARA + SESSIONE SU RICHIESTA
--
-- Richieste DSP del 24/11/2026:
--  1) "classifica piloti che mostri aggiornamenti gara per gara": nuova funzione
--     dsp.driver_round_points, usata dalla pagina Classifiche per mostrare i punti
--     di ogni pilota appuntamento per appuntamento (stessi punti della classifica:
--     risultati + penalità dei giudici applicate, solo piloti ufficiali e wild card).
--  2) "in race control mi fa scegliere solo R5 come pista su cui applicare le
--     penalità": finora si poteva scegliere solo una gara con un risultato già
--     caricato (cioè una sessione già esistente). Ora si può scegliere qualsiasi
--     gara del calendario: dsp.ensure_session crea la sessione (vuota, provvisoria)
--     se manca, e la penalità si applica da sola appena il risultato viene caricato
--     (trigger results_apply_decisions, già esistente dalla migrazione 0010).
-- =====================================================================

-- 1. Punti di ogni pilota in ogni gara (Gara e Sprint separate)
create or replace function dsp.driver_round_points(p_season uuid, p_category uuid)
returns table (
  driver_id uuid, event_id uuid, round_number integer, title text, starts_on date,
  kind text, final_position integer, status text, points integer, role text
)
language sql stable security definer set search_path = dsp, public as $$
  select c.driver_id, ev.id, ev.round_number, ev.title, ev.starts_on,
         se.kind, c.final_position, c.status, c.points, c.role
  from dsp.sessions se
  join dsp.events ev on ev.id = se.event_id
  cross join lateral dsp.calc_session(se.id) c
  where ev.season_id = p_season and ev.category_id = p_category
    and c.role in ('official', 'wild_card')
    and dsp.has_permission('standings', 'view')
  order by ev.starts_on, se.kind
$$;
revoke all on function dsp.driver_round_points(uuid, uuid) from public, anon;
grant execute on function dsp.driver_round_points(uuid, uuid) to authenticated;

-- 2. Sessione (Gara o Sprint) di un evento: la crea vuota se non esiste ancora.
--    Serve a poter scegliere una gara per una penalità anche prima che il PNG sia caricato.
create or replace function dsp.ensure_session(p_event uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = dsp, public as $$
declare v uuid; v_cat uuid;
begin
  if not (dsp.has_permission('penalties', 'create') or dsp.has_permission('results', 'create')) then
    raise exception 'Permesso mancante per registrare una decisione su questa gara' using errcode = '42501';
  end if;
  if p_kind not in ('race', 'sprint') then
    raise exception 'Tipo di sessione non valido: %', p_kind;
  end if;
  select e.category_id into v_cat from dsp.events e where e.id = p_event and e.kind = 'race';
  if not found then
    raise exception 'Gara non trovata';
  end if;
  if not dsp.category_allowed(v_cat) then
    raise exception 'Categoria non abilitata per questo account' using errcode = '42501';
  end if;
  select s.id into v from dsp.sessions s where s.event_id = p_event and s.kind = p_kind;
  if v is null then
    insert into dsp.sessions (event_id, kind) values (p_event, p_kind)
    on conflict (event_id, kind) do nothing returning id into v;
    if v is null then
      select s.id into v from dsp.sessions s where s.event_id = p_event and s.kind = p_kind;
    end if;
  end if;
  return v;
end $$;
revoke all on function dsp.ensure_session(uuid, text) from public, anon;
grant execute on function dsp.ensure_session(uuid, text) to authenticated;
