-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0040 - LIMITE DI CATEGORIA DEI GIUDICI
--
-- Le regole della 0027 ricavavano la categoria di una segnalazione con una
-- sottoquery su dsp.events (e, per difese, chat e suggerimenti IA, anche su
-- dsp.incident_reports) eseguita CON I PERMESSI DI CHI CHIAMA. Quando il
-- giudice non può leggere quelle righe la categoria risulta vuota, e
-- category_allowed(null) vale "nessun limite". Effetti (trovati dal test 0027):
-- - un giudice limitato SENZA il permesso "Calendario → Vedi" vedeva, creava e
--   modificava segnalazioni e difese di tutte le categorie;
-- - nella chat tra giudici un giudice limitato vedeva e scriveva anche nelle
--   segnalazioni delle altre categorie (la segnalazione gli è nascosta, quindi
--   la categoria risultava vuota), con o senza "Calendario".
--
-- Ora la categoria la ricavano due funzioni che leggono gare e segnalazioni
-- senza i limiti di chi chiama (restituiscono solo l'id della categoria), e le
-- regole sono le stesse di prima con queste funzioni al posto delle sottoquery.
-- Cambiano solo le regole di accesso: nessun dato viene modificato.
-- Si può eseguire più volte.
-- =====================================================================

create or replace function dsp.event_category(p_event uuid) returns uuid
language sql stable security definer set search_path = dsp, public as $$
  select category_id from dsp.events where id = p_event
$$;

create or replace function dsp.report_category(p_report uuid) returns uuid
language sql stable security definer set search_path = dsp, public as $$
  select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = p_report
$$;

revoke all on function dsp.event_category(uuid) from public, anon;
revoke all on function dsp.report_category(uuid) from public, anon;
grant execute on function dsp.event_category(uuid) to authenticated, service_role;
grant execute on function dsp.report_category(uuid) to authenticated, service_role;

-- ---------- segnalazioni
drop policy if exists incident_reports_select on dsp.incident_reports;
create policy incident_reports_select on dsp.incident_reports for select to authenticated
  using (dsp.has_permission('race_control', 'view') and dsp.category_allowed(dsp.event_category(incident_reports.event_id)));

drop policy if exists incident_reports_insert on dsp.incident_reports;
create policy incident_reports_insert on dsp.incident_reports for insert to authenticated
  with check (dsp.has_permission('race_control', 'create') and dsp.category_allowed(dsp.event_category(incident_reports.event_id)));

drop policy if exists incident_reports_update on dsp.incident_reports;
create policy incident_reports_update on dsp.incident_reports for update to authenticated
  using (dsp.has_permission('race_control', 'update') and dsp.category_allowed(dsp.event_category(incident_reports.event_id)))
  with check (dsp.has_permission('race_control', 'update') and dsp.category_allowed(dsp.event_category(incident_reports.event_id)));

drop policy if exists incident_reports_delete on dsp.incident_reports;
create policy incident_reports_delete on dsp.incident_reports for delete to authenticated
  using (dsp.has_permission('race_control', 'delete') and dsp.category_allowed(dsp.event_category(incident_reports.event_id)));

-- ---------- difese
drop policy if exists report_defenses_select on dsp.report_defenses;
create policy report_defenses_select on dsp.report_defenses for select to authenticated
  using (dsp.has_permission('race_control', 'view') and dsp.category_allowed(dsp.report_category(report_defenses.report_id)));

drop policy if exists report_defenses_insert on dsp.report_defenses;
create policy report_defenses_insert on dsp.report_defenses for insert to authenticated
  with check (dsp.has_permission('race_control', 'create') and dsp.category_allowed(dsp.report_category(report_defenses.report_id)));

drop policy if exists report_defenses_update on dsp.report_defenses;
create policy report_defenses_update on dsp.report_defenses for update to authenticated
  using (dsp.has_permission('race_control', 'update') and dsp.category_allowed(dsp.report_category(report_defenses.report_id)))
  with check (dsp.has_permission('race_control', 'update') and dsp.category_allowed(dsp.report_category(report_defenses.report_id)));

drop policy if exists report_defenses_delete on dsp.report_defenses;
create policy report_defenses_delete on dsp.report_defenses for delete to authenticated
  using (dsp.has_permission('race_control', 'delete') and dsp.category_allowed(dsp.report_category(report_defenses.report_id)));

-- ---------- chat tra giudici
drop policy if exists race_control_chat_select on dsp.race_control_chat;
create policy race_control_chat_select on dsp.race_control_chat for select to authenticated
  using (dsp.has_permission('race_control', 'view') and dsp.category_allowed(dsp.report_category(race_control_chat.report_id)));

drop policy if exists race_control_chat_insert on dsp.race_control_chat;
create policy race_control_chat_insert on dsp.race_control_chat for insert to authenticated
  with check (author_kind = 'staff' and dsp.has_permission('race_control', 'create')
              and dsp.category_allowed(dsp.report_category(race_control_chat.report_id)));

-- ---------- suggerimenti IA salvati
drop policy if exists race_control_ai_suggestions_select on dsp.race_control_ai_suggestions;
create policy race_control_ai_suggestions_select on dsp.race_control_ai_suggestions for select to authenticated
  using (dsp.has_permission('penalties', 'create') and dsp.category_allowed(dsp.report_category(race_control_ai_suggestions.report_id)));

-- Controllo: nessuna regola di queste tabelle deve più leggere events/incident_reports con una sottoquery
select count(*) as regole_con_sottoquery_rimaste
  from pg_policies
 where schemaname = 'dsp'
   and tablename in ('incident_reports', 'report_defenses', 'race_control_chat', 'race_control_ai_suggestions')
   and coalesce(qual, '') || coalesce(with_check, '') ~* 'select';
