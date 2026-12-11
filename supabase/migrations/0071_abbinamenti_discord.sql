-- =====================================================================
-- 0071 – Proposte di abbinamento tra piloti dell'anagrafica e membri del server Discord
-- (richiesta DSP del 11/12/2026). Il bot (discord-bot, azione "members_match" dal database)
-- legge i membri del server e, per i piloti senza Discord, propone il membro più somigliante
-- (soprannome sul server, nome visualizzato, nome utente). Le proposte NON cambiano l'anagrafica:
-- si applicano solo dopo la conferma di un amministratore (discord_member_match_apply).
-- Rieseguibile.
-- =====================================================================
create table if not exists dsp.discord_member_matches (
  driver_id        uuid primary key references dsp.drivers(id) on delete cascade,
  discord_user_id  text not null check (discord_user_id ~ '^[0-9]{17,20}$'),
  discord_username text,
  discord_display  text,
  score            numeric(4,3) not null,
  matched_on       text,
  status           text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected')),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz
);
alter table dsp.discord_member_matches enable row level security;
drop policy if exists discord_member_matches_admin on dsp.discord_member_matches;
create policy discord_member_matches_admin on dsp.discord_member_matches
  for select to authenticated using (dsp.is_admin());
revoke all on dsp.discord_member_matches from public, anon;
grant select on dsp.discord_member_matches to authenticated;
grant select, insert, update, delete on dsp.discord_member_matches to service_role;  -- il bot scrive le proposte

-- Applica le proposte indicate (solo amministratori): scrive ID e utente Discord nei piloti che non li hanno.
create or replace function dsp.discord_member_match_apply(p_drivers uuid[])
returns integer
language plpgsql security definer set search_path = dsp, public
as $$
declare n integer := 0; m dsp.discord_member_matches;
begin
  if not dsp.is_admin() then raise exception 'Solo gli amministratori'; end if;
  for m in select * from dsp.discord_member_matches where driver_id = any(p_drivers) and status = 'proposed' loop
    if exists (select 1 from dsp.drivers where discord_user_id = m.discord_user_id and id <> m.driver_id) then continue; end if;
    update dsp.drivers
       set discord_user_id = coalesce(discord_user_id, m.discord_user_id),
           discord_username = coalesce(nullif(discord_username, ''), m.discord_username)
     where id = m.driver_id;
    update dsp.discord_member_matches set status = 'applied', decided_at = now() where driver_id = m.driver_id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function dsp.discord_member_match_apply(uuid[]) from public, anon;
grant execute on function dsp.discord_member_match_apply(uuid[]) to authenticated;
