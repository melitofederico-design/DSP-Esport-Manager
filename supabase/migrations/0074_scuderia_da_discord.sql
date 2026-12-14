-- =====================================================================
-- 0074 – Scuderia indicata dal pilota su Discord (scelta DSP del 14/12/2026)
-- Quando un pilota segna l'assenza dal bot e il sistema non sa per quale scuderia corre, la indica lui:
-- - pilota nuovo (non in anagrafica): la scuderia scelta resta nella richiesta (typed_team_id) e lo staff la
--   vede quando la conferma;
-- - pilota ufficiale con l'iscrizione senza scuderia: la scelta va nell'iscrizione, solo se è ancora vuota
--   (una scuderia già assegnata dallo staff non si cambia mai da Discord).
-- =====================================================================
alter table dsp.discord_link_requests add column if not exists typed_team_id uuid references dsp.teams(id) on delete set null;
create index if not exists discord_link_requests_typed_team_idx on dsp.discord_link_requests (typed_team_id);

create or replace function dsp.discord_entry_set_team(p_event uuid, p_driver uuid, p_team uuid)
returns text language plpgsql security definer set search_path = dsp, public as $$
declare e dsp.events;
begin
  select * into e from dsp.events where id = p_event;
  if e.id is null then return 'Gara non trovata.'; end if;
  if not exists (select 1 from dsp.teams where id = p_team) then return 'Scuderia non trovata.'; end if;
  update dsp.entries en set team_id = p_team
   where en.driver_id = p_driver and en.season_id = e.season_id and en.category_id = e.category_id
     and en.role = 'official' and en.status = 'active' and en.team_id is null;
  if not found then return 'La tua scuderia è già indicata: per cambiarla scrivi allo staff.'; end if;
  return null;
end $$;

revoke all on function dsp.discord_entry_set_team(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function dsp.discord_entry_set_team(uuid, uuid, uuid) to service_role;
