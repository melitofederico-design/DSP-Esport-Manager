-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0067 - PREFERENZE DELLE NOTIFICHE PUSH
--
-- Richiesta del proprietario (10/12/2026): nelle impostazioni dell'account ognuno sceglie a mano quali notifiche
-- ricevere. Per ogni utente le notifiche spente (muted_kinds); senza riga sono tutte accese.
-- dsp.push_recipients ora sa di che notifica si tratta (p_kind) e salta chi l'ha spenta.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

create table if not exists dsp.push_preferences (
  user_id      uuid primary key references dsp.profiles(id) on delete cascade,
  muted_kinds  text[] not null default '{}',
  updated_at   timestamptz not null default now()
);
alter table dsp.push_preferences enable row level security;
drop policy if exists push_preferences_select on dsp.push_preferences;
create policy push_preferences_select on dsp.push_preferences for select to authenticated using (user_id = auth.uid());
revoke all on dsp.push_preferences from public, anon, authenticated;
grant select on dsp.push_preferences to authenticated;
grant all on dsp.push_preferences to service_role;

-- Tipi di notifica che si possono spegnere (gli stessi dei trigger della 0066)
create or replace function dsp.push_kinds() returns text[]
language sql immutable as $$ select array['discord_link', 'driver_request'] $$;
revoke all on function dsp.push_kinds() from public, anon;
grant execute on function dsp.push_kinds() to authenticated, service_role;

-- Salva le notifiche spente di chi è collegato (solo tipi conosciuti)
create or replace function dsp.push_set_preferences(p_muted text[]) returns text[]
language plpgsql security definer set search_path = dsp, public as $$
declare v text[];
begin
  if auth.uid() is null or not exists (select 1 from dsp.profiles where id = auth.uid() and active) then
    raise exception 'Accesso richiesto';
  end if;
  select coalesce(array_agg(distinct k order by k), '{}') into v
    from unnest(coalesce(p_muted, '{}')) k where k = any (dsp.push_kinds());
  insert into dsp.push_preferences (user_id, muted_kinds) values (auth.uid(), v)
  on conflict (user_id) do update set muted_kinds = excluded.muted_kinds, updated_at = now();
  return v;
end $$;
revoke all on function dsp.push_set_preferences(text[]) from public, anon;
grant execute on function dsp.push_set_preferences(text[]) to authenticated;

-- Destinatari: amministratori attivi che non hanno spento questo tipo di notifica
drop function if exists dsp.push_recipients(text);
create or replace function dsp.push_recipients(p_audience text, p_kind text default null) returns setof uuid
language sql stable security definer set search_path = dsp, public as $$
  select p.id from dsp.profiles p
  left join dsp.push_preferences pp on pp.user_id = p.id
  where p.active and p_audience = 'admin' and p.role = 'admin'
    and (p_kind is null or not (p_kind = any (coalesce(pp.muted_kinds, '{}'))))
$$;
revoke all on function dsp.push_recipients(text, text) from public, anon, authenticated;
grant execute on function dsp.push_recipients(text, text) to service_role;

select to_regclass('dsp.push_preferences') is not null as preferenze;
