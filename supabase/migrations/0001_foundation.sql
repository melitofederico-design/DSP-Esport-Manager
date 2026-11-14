-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0001 - FONDAMENTA (Fase 1)
-- Crea lo schema separato "dsp": NON tocca né cancella le tabelle esistenti
-- nello schema "public" (seasons, drivers, ecc. della versione 0.2).
-- Contenuto: profili, permessi individuali, registro operazioni, RLS.
-- Si può rieseguire senza danni (idempotente).
-- =====================================================================

create schema if not exists dsp;

-- ---------------------------------------------------------------------
-- 1. TABELLE
-- ---------------------------------------------------------------------
create table if not exists dsp.profiles (
  id                   uuid primary key references auth.users(id) on delete cascade,
  email                text not null,
  display_name         text not null default '',
  role                 text not null default 'guest' check (role in ('admin','guest')),
  active               boolean not null default false,   -- un nuovo utente NON ha accesso finché un admin non lo attiva
  must_change_password boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  version              integer not null default 1         -- controllo modifiche concorrenti
);

create table if not exists dsp.permissions (
  user_id    uuid not null references dsp.profiles(id) on delete cascade,
  module     text not null check (module in (
               'championships','categories','drivers','teams','calendar','results',
               'standings','race_control','penalties','appeals','licenses',
               'regulations','exports','audit')),
  action     text not null check (action in ('view','create','update','delete','approve')),
  granted_by uuid,
  granted_at timestamptz not null default now(),
  primary key (user_id, module, action)
);

create table if not exists dsp.audit_log (
  id              bigint generated always as identity primary key,
  at              timestamptz not null default now(),
  actor_id        uuid,
  actor_email     text,
  module          text not null,
  championship_id uuid,
  operation       text not null,
  table_name      text,
  row_id          text,
  old_value       jsonb,
  new_value       jsonb,
  reason          text
);
create index if not exists audit_log_at_idx on dsp.audit_log (at desc);

-- ---------------------------------------------------------------------
-- 2. FUNZIONI DI SUPPORTO PER I PERMESSI (usate dalle policy RLS)
-- ---------------------------------------------------------------------
create or replace function dsp.is_admin() returns boolean
language sql stable security definer set search_path = dsp, public as $$
  select exists (select 1 from dsp.profiles p
                 where p.id = auth.uid() and p.role = 'admin' and p.active);
$$;

create or replace function dsp.has_permission(p_module text, p_action text) returns boolean
language sql stable security definer set search_path = dsp, public as $$
  select exists (
    select 1 from dsp.profiles p
    where p.id = auth.uid() and p.active
      and (p.role = 'admin'
           or exists (select 1 from dsp.permissions x
                      where x.user_id = p.id and x.module = p_module and x.action = p_action)));
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGER: versione/aggiornamento riga, regole sugli amministratori
-- ---------------------------------------------------------------------
create or replace function dsp.touch_row() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end $$;

drop trigger if exists profiles_touch on dsp.profiles;
create trigger profiles_touch before update on dsp.profiles
  for each row execute function dsp.touch_row();

-- Massimo 5 amministratori; non si può eliminare/disattivare l'ultimo admin attivo.
create or replace function dsp.enforce_admin_rules() returns trigger
language plpgsql as $$
begin
  perform pg_advisory_xact_lock(727001);  -- evita race tra due modifiche simultanee

  if tg_op in ('INSERT','UPDATE') and new.role = 'admin'
     and (tg_op = 'INSERT' or old.role <> 'admin') then
    if (select count(*) from dsp.profiles where role = 'admin' and id <> new.id) >= 5 then
      raise exception 'Limite di 5 amministratori raggiunto';
    end if;
  end if;

  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and (new.role <> 'admin' or not new.active)) then
    if old.role = 'admin' and old.active then
      if not exists (select 1 from dsp.profiles
                     where role = 'admin' and active and id <> old.id) then
        raise exception 'Impossibile rimuovere o disattivare l''ultimo amministratore attivo';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists profiles_admin_rules on dsp.profiles;
create trigger profiles_admin_rules before insert or update or delete on dsp.profiles
  for each row execute function dsp.enforce_admin_rules();

-- ---------------------------------------------------------------------
-- 4. REGISTRO OPERAZIONI (solo aggiunta, mai modificabile)
-- ---------------------------------------------------------------------
create or replace function dsp.audit_row() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare
  v_actor uuid;
  v_email text;
  v_row   jsonb;
begin
  v_actor := coalesce(auth.uid(), nullif(current_setting('dsp.actor', true), '')::uuid);
  select email into v_email from dsp.profiles where id = v_actor;
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  insert into dsp.audit_log (actor_id, actor_email, module, operation, table_name,
                             row_id, old_value, new_value, reason)
  values (v_actor, v_email, tg_argv[0], tg_op, tg_table_name,
          coalesce(v_row->>'id', v_row->>'user_id'),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          nullif(current_setting('dsp.reason', true), ''));
  return null;
end $$;

drop trigger if exists profiles_audit on dsp.profiles;
create trigger profiles_audit after insert or update or delete on dsp.profiles
  for each row execute function dsp.audit_row('users');

drop trigger if exists permissions_audit on dsp.permissions;
create trigger permissions_audit after insert or update or delete on dsp.permissions
  for each row execute function dsp.audit_row('users');

create or replace function dsp.audit_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'Il registro operazioni non può essere modificato o cancellato';
end $$;

drop trigger if exists audit_no_change on dsp.audit_log;
create trigger audit_no_change before update or delete on dsp.audit_log
  for each row execute function dsp.audit_immutable();

drop trigger if exists audit_no_truncate on dsp.audit_log;
create trigger audit_no_truncate before truncate on dsp.audit_log
  for each statement execute function dsp.audit_immutable();

-- ---------------------------------------------------------------------
-- 5. NUOVI UTENTI: profilo automatico, SENZA accesso finché non attivato
-- ---------------------------------------------------------------------
create or replace function dsp.handle_new_user() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  insert into dsp.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data->>'display_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function dsp.handle_new_user();

-- Profili per eventuali utenti già presenti in Authentication (inattivi finché non attivati)
insert into dsp.profiles (id, email)
select id, coalesce(email, '') from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 6. PRIMO AMMINISTRATORE (funziona una sola volta, solo dal SQL Editor)
-- ---------------------------------------------------------------------
create or replace function dsp.bootstrap_first_admin(p_email text) returns text
language plpgsql security definer set search_path = dsp, public as $$
declare v_id uuid;
begin
  if exists (select 1 from dsp.profiles where role = 'admin') then
    raise exception 'Esiste già un amministratore: procedura non consentita';
  end if;
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then
    raise exception 'Utente % non trovato in Authentication > Users', p_email;
  end if;
  insert into dsp.profiles (id, email, role, active)
  values (v_id, p_email, 'admin', true)
  on conflict (id) do update set role = 'admin', active = true;
  return 'OK: ' || p_email || ' è ora amministratore';
end $$;

-- ---------------------------------------------------------------------
-- 7. OPERAZIONI PRIVILEGIATE (solo service_role, cioè la funzione server)
-- ---------------------------------------------------------------------
create or replace function dsp.admin_apply_profile(
  p_actor uuid, p_target uuid, p_role text, p_active boolean,
  p_display_name text, p_must_change boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
begin
  if not exists (select 1 from dsp.profiles where id = p_actor and role = 'admin' and active) then
    raise exception 'Azione riservata agli amministratori';
  end if;
  perform set_config('dsp.actor', p_actor::text, true);
  perform set_config('dsp.reason', coalesce(p_reason, ''), true);
  update dsp.profiles
     set role = coalesce(p_role, role),
         active = coalesce(p_active, active),
         display_name = coalesce(p_display_name, display_name),
         must_change_password = coalesce(p_must_change, must_change_password)
   where id = p_target;
  if not found then raise exception 'Profilo non trovato'; end if;
end $$;

create or replace function dsp.admin_set_permissions(
  p_actor uuid, p_target uuid, p_perms jsonb, p_reason text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
begin
  if not exists (select 1 from dsp.profiles where id = p_actor and role = 'admin' and active) then
    raise exception 'Azione riservata agli amministratori';
  end if;
  perform set_config('dsp.actor', p_actor::text, true);
  perform set_config('dsp.reason', coalesce(p_reason, ''), true);

  delete from dsp.permissions pm
   where pm.user_id = p_target
     and not exists (select 1 from jsonb_to_recordset(p_perms) as x(module text, action text)
                     where x.module = pm.module and x.action = pm.action);

  insert into dsp.permissions (user_id, module, action, granted_by)
  select p_target, x.module, x.action, p_actor
    from jsonb_to_recordset(p_perms) as x(module text, action text)
  on conflict do nothing;
end $$;

create or replace function dsp.admin_log(
  p_actor uuid, p_module text, p_operation text, p_row_id text, p_reason text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
begin
  if not exists (select 1 from dsp.profiles where id = p_actor and role = 'admin' and active) then
    raise exception 'Azione riservata agli amministratori';
  end if;
  insert into dsp.audit_log (actor_id, actor_email, module, operation, row_id, reason)
  select p_actor, email, p_module, p_operation, p_row_id, p_reason from dsp.profiles where id = p_actor;
end $$;

-- Dopo il cambio password forzato, l'utente toglie da solo il blocco (solo su se stesso)
create or replace function dsp.clear_must_change_password() returns void
language sql security definer set search_path = dsp, public as $$
  update dsp.profiles set must_change_password = false where id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table dsp.profiles    enable row level security;
alter table dsp.permissions enable row level security;
alter table dsp.audit_log   enable row level security;

drop policy if exists profiles_select on dsp.profiles;
create policy profiles_select on dsp.profiles for select to authenticated
  using (id = auth.uid() or dsp.is_admin());

drop policy if exists permissions_select on dsp.permissions;
create policy permissions_select on dsp.permissions for select to authenticated
  using (user_id = auth.uid() or dsp.is_admin());

drop policy if exists audit_select on dsp.audit_log;
create policy audit_select on dsp.audit_log for select to authenticated
  using (dsp.has_permission('audit', 'view'));

-- NESSUNA policy di insert/update/delete per "authenticated": le scritture
-- passano solo dalla funzione server (service_role) e dai trigger.

-- ---------------------------------------------------------------------
-- 9. PRIVILEGI
-- ---------------------------------------------------------------------
revoke all on schema dsp from public, anon;
revoke all on all tables in schema dsp from public, anon, authenticated;
revoke all on all functions in schema dsp from public, anon, authenticated;

grant usage on schema dsp to authenticated, service_role;
grant select on dsp.profiles, dsp.permissions, dsp.audit_log to authenticated;
grant all on all tables in schema dsp to service_role;
grant usage, select on all sequences in schema dsp to service_role;

grant execute on function dsp.is_admin() to authenticated;
grant execute on function dsp.has_permission(text, text) to authenticated;
grant execute on function dsp.clear_must_change_password() to authenticated;
grant execute on function dsp.admin_apply_profile(uuid, uuid, text, boolean, text, boolean, text) to service_role;
grant execute on function dsp.admin_set_permissions(uuid, uuid, jsonb, text) to service_role;
grant execute on function dsp.admin_log(uuid, text, text, text, text) to service_role;

-- Fine migrazione 0001
