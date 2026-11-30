-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0043 - PULIZIA E VELOCITÀ DEL DATABASE
-- Dai controlli di Supabase (30/11/2026):
-- 1. le funzioni dei trigger (scattano da sole al salvataggio) non devono essere
--    richiamabili dall'esterno: si toglie a tutti il permesso di chiamarle
--    (i trigger continuano a funzionare: Postgres non lo controlla quando scattano);
-- 2. le funzioni senza search_path fisso ne ricevono uno vuoto (usano solo nomi completi);
-- 3. un indice per ogni collegamento tra tabelle (chiave esterna) che non lo ha:
--    classifiche, statistiche e cancellazioni restano veloci anche con molte stagioni;
-- 4. le regole di accesso che ricalcolavano "chi sei" a ogni riga lo fanno una volta sola
--    (stesso risultato: chi vedeva cosa non cambia);
-- 5. via le vecchie tabelle e funzioni della prima versione dell'app nello schema "public":
--    tutte vuote (tranne l'elenco fisso dei moduli, sostituito da dsp) e non più usate.
--    Approvato dal proprietario il 30/11/2026 ("pulisci tutto ciò che è superfluo").
-- Nessun dato dell'app (schema dsp) viene modificato. Si può eseguire più volte.
-- =====================================================================

-- 1. funzioni dei trigger: nessuno le chiama direttamente
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'dsp' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- 2. search_path fisso
alter function dsp.audit_immutable() set search_path = '';
alter function dsp.touch_row() set search_path = '';
alter function dsp.enforce_admin_rules() set search_path = '';
alter function dsp.version_key(text) set search_path = '';

-- 3. indici sui collegamenti tra tabelle (solo dove manca un indice che inizi con quelle colonne)
do $$
declare
  fk record; cols text; idx text;
begin
  for fk in
    select c.conrelid, c.conkey, t.relname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace s on s.oid = t.relnamespace
     where c.contype = 'f' and s.nspname = 'dsp'
       and not exists (
         select 1 from pg_index i
          where i.indrelid = c.conrelid
            and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey)
  loop
    select string_agg(quote_ident(a.attname), ', ' order by k.n),
           string_agg(a.attname, '_' order by k.n)
      into cols, idx
      from unnest(fk.conkey) with ordinality k(attnum, n)
      join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = k.attnum;
    idx := left(fk.relname || '_' || idx || '_fk_idx', 63);
    execute format('create index if not exists %I on dsp.%I (%s)', idx, fk.relname, cols);
  end loop;
end $$;

-- 4. regole di accesso: auth.uid() calcolato una volta per richiesta
alter policy profiles_select on dsp.profiles
  using (id = (select auth.uid()) or dsp.is_admin());
alter policy permissions_select on dsp.permissions
  using (user_id = (select auth.uid()) or dsp.is_admin());
alter policy judge_categories_select on dsp.judge_categories
  using (user_id = (select auth.uid()) or dsp.is_admin());
alter policy driver_requests_select on dsp.driver_requests
  using (profile_id = (select auth.uid()) or dsp.has_permission('drivers', 'update'));

-- 5. vecchio schema public della prima versione (non creato da queste migrazioni: sul database
--    di prova non esiste, per questo tutto è "if exists")
drop table if exists
  public.race_results, public.penalties, public.driver_registrations, public.events,
  public.user_permissions, public.user_profiles, public.audit_logs, public.profiles,
  public.drivers, public.teams, public.circuits, public.categories, public.seasons,
  public.app_modules
  cascade;
drop function if exists public.admin_create_profile(uuid, text, text, text);
drop function if exists public.admin_delete_profile(uuid, text);
drop function if exists public.admin_log_event(text, text, text, text);
drop function if exists public.admin_set_role(uuid, text, text);
drop function if exists public.bootstrap_first_admin(text);
drop function if exists public.audit_logs_immutable();
drop function if exists public.audit_row_change();
drop function if exists public.profiles_guard();
drop function if exists public.race_results_guard();
drop function if exists public.touch_row();
drop function if exists public.has_permission(text, text);
drop function if exists public.is_admin();
