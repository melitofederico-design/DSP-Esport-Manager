-- =====================================================================
-- 0075 – Piattaforma indicata dal pilota su Discord (scelta DSP del 14/12/2026)
-- Come la scuderia (0074): quando un pilota usa i pulsanti del bot e il sistema non sa da quale piattaforma
-- gioca, la indica lui:
-- - pilota nuovo (non in anagrafica): la scelta resta nella richiesta (typed_platform) e lo staff la vede;
-- - pilota collegato senza piattaforma in anagrafica: la scelta va nella sua scheda, solo se è ancora vuota
--   (una piattaforma già indicata non si cambia mai da Discord).
-- =====================================================================
alter table dsp.discord_link_requests add column if not exists typed_platform text;
do $$ begin
  alter table dsp.discord_link_requests add constraint discord_link_requests_typed_platform_chk
    check (typed_platform is null or typed_platform in ('PC', 'PlayStation', 'Xbox'));
exception when duplicate_object then null; end $$;

create or replace function dsp.discord_driver_set_platform(p_driver uuid, p_platform text)
returns text language plpgsql security definer set search_path = dsp, public as $$
begin
  if p_platform is null or p_platform not in ('PC', 'PlayStation', 'Xbox') then return 'Piattaforma non valida.'; end if;
  update dsp.drivers set platform = p_platform, updated_at = now() where id = p_driver and platform is null;
  if not found then return 'La tua piattaforma è già indicata: per cambiarla scrivi allo staff.'; end if;
  return null;
end $$;

revoke all on function dsp.discord_driver_set_platform(uuid, text) from public, anon, authenticated;
grant execute on function dsp.discord_driver_set_platform(uuid, text) to service_role;
