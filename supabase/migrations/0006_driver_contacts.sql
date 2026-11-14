-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0006 - CONTATTI PILOTI (RISERVATI)
-- Email e telefono dei piloti in una tabella separata, visibile e
-- modificabile SOLO dagli amministratori (regola RLS nel database):
-- un guest non li vede nemmeno se ha tutti i permessi sul modulo Piloti.
-- Nel registro operazioni resta scritto CHI ha modificato i contatti e
-- QUANDO, ma NON i valori (così email e telefoni non vengono copiati
-- in un punto leggibile da chi ha il permesso "Registro operazioni").
-- Questo file NON contiene dati personali. Si può rieseguire.
-- =====================================================================
create table if not exists dsp.driver_contacts (
  id          uuid primary key default gen_random_uuid(),
  driver_id   uuid not null unique references dsp.drivers(id) on delete cascade,
  email       text,
  phone       text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

alter table dsp.driver_contacts enable row level security;

drop policy if exists driver_contacts_select on dsp.driver_contacts;
drop policy if exists driver_contacts_insert on dsp.driver_contacts;
drop policy if exists driver_contacts_update on dsp.driver_contacts;
drop policy if exists driver_contacts_delete on dsp.driver_contacts;
create policy driver_contacts_select on dsp.driver_contacts for select to authenticated using (dsp.is_admin());
create policy driver_contacts_insert on dsp.driver_contacts for insert to authenticated with check (dsp.is_admin());
create policy driver_contacts_update on dsp.driver_contacts for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
create policy driver_contacts_delete on dsp.driver_contacts for delete to authenticated using (dsp.is_admin());

drop trigger if exists driver_contacts_touch on dsp.driver_contacts;
create trigger driver_contacts_touch before update on dsp.driver_contacts
  for each row execute function dsp.touch_row();

-- Registro operazioni SENZA valori
create or replace function dsp.audit_contact() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare
  v_actor  uuid;
  v_email  text;
  v_driver uuid;
  v_info   jsonb;
begin
  v_actor := coalesce(auth.uid(), nullif(current_setting('dsp.actor', true), '')::uuid);
  select email into v_email from dsp.profiles where id = v_actor;

  if tg_op = 'DELETE' then
    v_driver := old.driver_id;
    v_info := jsonb_build_object('nota', 'Contatti riservati eliminati (valori non registrati)');
  elsif tg_op = 'INSERT' then
    v_driver := new.driver_id;
    v_info := jsonb_build_object('nota', 'Contatti riservati inseriti (valori non registrati)');
  else
    v_driver := new.driver_id;
    v_info := jsonb_build_object(
      'nota', 'Contatti riservati modificati (valori non registrati)',
      'email_modificata', new.email is distinct from old.email,
      'telefono_modificato', new.phone is distinct from old.phone);
  end if;

  insert into dsp.audit_log (actor_id, actor_email, module, operation, table_name, row_id, new_value, reason)
  values (v_actor, v_email, 'drivers', tg_op, tg_table_name, v_driver::text, v_info,
          nullif(current_setting('dsp.reason', true), ''));
  return null;
end $$;

drop trigger if exists driver_contacts_audit on dsp.driver_contacts;
create trigger driver_contacts_audit after insert or update or delete on dsp.driver_contacts
  for each row execute function dsp.audit_contact();

revoke all on dsp.driver_contacts from public, anon, authenticated;
grant select, insert, update, delete on dsp.driver_contacts to authenticated;
grant all on dsp.driver_contacts to service_role;
revoke all on function dsp.audit_contact() from public, anon, authenticated;

-- Verifica immediata: deve uscire 1 riga con rls_attiva = true e regole = 4
select c.relname as tabella, c.relrowsecurity as rls_attiva,
       (select count(*) from pg_policies p where p.schemaname = 'dsp' and p.tablename = c.relname) as regole,
       (select count(*) from pg_policies p where p.schemaname = 'dsp' and p.tablename = c.relname
          and coalesce(p.qual, p.with_check) like '%is_admin%') as regole_solo_admin
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'dsp' and c.relname = 'driver_contacts';
