-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0030 - DATI PER L'IMMAGINE DELLA CLASSIFICA
--
-- Richiesta DSP del 24/11/2026: l'immagine esportata della classifica deve mostrare
-- gara per gara punti, piazzamenti, pole, giro veloce e warning di ogni pilota e team.
-- dsp.standings_grid restituisce una riga per ogni risultato (tutti i ruoli: i punti
-- dei team li contano tutti, come in team_standings), con gli stessi punti della classifica.
-- =====================================================================
create or replace function dsp.standings_grid(p_season uuid, p_category uuid)
returns table (
  driver_id uuid, team_id uuid, role text, event_id uuid, round_number integer, title text,
  starts_on date, kind text, final_position integer, status text, points integer,
  is_pole boolean, is_fastest boolean, warnings integer
)
language sql stable security definer set search_path = dsp, public as $$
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
$$;
revoke all on function dsp.standings_grid(uuid, uuid) from public, anon;
grant execute on function dsp.standings_grid(uuid, uuid) to authenticated;
