-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0027 - GIUDICI PER CATEGORIA (Race Control)
--
-- Richiesta DSP (23/11/2026): poter creare account "giudice" per singola
-- categoria (es. giudice F1, giudice F2, giudice F3...), ognuno dei quali
-- vede e gestisce SOLO le segnalazioni, difese, decisioni e chat di Race
-- Control della propria categoria.
--
-- Non cambia i permessi esistenti (view/create/update/delete sui moduli
-- race_control/penalties restano esattamente come oggi): aggiunge solo un
-- filtro PER CATEGORIA sopra quei permessi, con questa regola:
-- * Un utente SENZA righe in judge_categories vede/gestisce TUTTE le
--   categorie, esattamente come prima di questa migrazione. Nessuna
--   modifica per chi oggi usa Race Control senza restrizioni (compreso
--   chi fa già tutto da un unico account "giudice generale").
-- * Un utente CON una o più righe è limitato a quelle categorie.
-- * Gli amministratori non sono MAI limitati da questa tabella, qualunque
--   cosa contenga (coerente con "gli amministratori possono sempre
--   modificare a mano qualsiasi dato").
--
-- Le scritture su judge_categories passano solo dalla funzione server
-- admin-users (service_role), esattamente come per dsp.permissions: non
-- c'è una policy di insert/update/delete per "authenticated".
-- =====================================================================

create table if not exists dsp.judge_categories (
  user_id     uuid not null references dsp.profiles(id) on delete cascade,
  category_id uuid not null references dsp.categories(id) on delete cascade,
  granted_by  uuid,
  granted_at  timestamptz not null default now(),
  primary key (user_id, category_id)
);

alter table dsp.judge_categories enable row level security;

drop policy if exists judge_categories_select on dsp.judge_categories;
create policy judge_categories_select on dsp.judge_categories for select to authenticated
  using (user_id = auth.uid() or dsp.is_admin());

drop trigger if exists judge_categories_audit on dsp.judge_categories;
create trigger judge_categories_audit after insert or update or delete on dsp.judge_categories
  for each row execute function dsp.audit_row('users');

revoke all on dsp.judge_categories from public, anon;
grant select on dsp.judge_categories to authenticated;
grant all on dsp.judge_categories to service_role;

-- ---------------------------------------------------------------------
-- Funzione di controllo: true se l'utente corrente può vedere/gestire
-- questa categoria. Usata nelle policy RLS qui sotto e dalla funzione
-- server race-control-ai (che gira con service_role e quindi non passa
-- dalle policy: deve controllare da sé, chiamandola come "caller").
-- ---------------------------------------------------------------------
create or replace function dsp.category_allowed(p_category uuid) returns boolean
language sql stable security definer set search_path = dsp, public as $$
  select
    dsp.is_admin()
    or p_category is null
    or not exists (select 1 from dsp.judge_categories where user_id = auth.uid())
    or exists (select 1 from dsp.judge_categories where user_id = auth.uid() and category_id = p_category)
$$;

revoke all on function dsp.category_allowed(uuid) from public, anon;
grant execute on function dsp.category_allowed(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Scrittura da amministratore (stesso schema di dsp.admin_set_permissions)
-- ---------------------------------------------------------------------
create or replace function dsp.admin_set_judge_categories(
  p_actor uuid, p_target uuid, p_categories jsonb, p_reason text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
begin
  if not exists (select 1 from dsp.profiles where id = p_actor and role = 'admin' and active) then
    raise exception 'Azione riservata agli amministratori';
  end if;
  perform set_config('dsp.actor', p_actor::text, true);
  perform set_config('dsp.reason', coalesce(p_reason, ''), true);

  delete from dsp.judge_categories jc
   where jc.user_id = p_target
     and not exists (select 1 from jsonb_array_elements_text(p_categories) as x(category_id)
                     where x.category_id = jc.category_id::text);

  insert into dsp.judge_categories (user_id, category_id, granted_by)
  select p_target, x.category_id::uuid, p_actor
    from jsonb_array_elements_text(p_categories) as x(category_id)
  on conflict do nothing;
end $$;

grant execute on function dsp.admin_set_judge_categories(uuid, uuid, jsonb, text) to service_role;

-- ---------------------------------------------------------------------
-- Applica il filtro per categoria alle policy esistenti di Race Control
-- (stessi permessi di prima: view/create/update/delete su race_control e
-- penalties; qui si aggiunge solo "and dsp.category_allowed(...)").
-- ---------------------------------------------------------------------

-- incident_reports: la categoria viene dalla gara (event_id -> events.category_id)
drop policy if exists incident_reports_select on dsp.incident_reports;
create policy incident_reports_select on dsp.incident_reports for select to authenticated
  using (dsp.has_permission('race_control', 'view')
         and dsp.category_allowed((select e.category_id from dsp.events e where e.id = incident_reports.event_id)));

drop policy if exists incident_reports_insert on dsp.incident_reports;
create policy incident_reports_insert on dsp.incident_reports for insert to authenticated
  with check (dsp.has_permission('race_control', 'create')
              and dsp.category_allowed((select e.category_id from dsp.events e where e.id = incident_reports.event_id)));

drop policy if exists incident_reports_update on dsp.incident_reports;
create policy incident_reports_update on dsp.incident_reports for update to authenticated
  using (dsp.has_permission('race_control', 'update')
         and dsp.category_allowed((select e.category_id from dsp.events e where e.id = incident_reports.event_id)))
  with check (dsp.has_permission('race_control', 'update')
              and dsp.category_allowed((select e.category_id from dsp.events e where e.id = incident_reports.event_id)));

drop policy if exists incident_reports_delete on dsp.incident_reports;
create policy incident_reports_delete on dsp.incident_reports for delete to authenticated
  using (dsp.has_permission('race_control', 'delete')
         and dsp.category_allowed((select e.category_id from dsp.events e where e.id = incident_reports.event_id)));

-- report_defenses: la categoria viene dalla segnalazione collegata
drop policy if exists report_defenses_select on dsp.report_defenses;
create policy report_defenses_select on dsp.report_defenses for select to authenticated
  using (dsp.has_permission('race_control', 'view')
         and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = report_defenses.report_id)));

drop policy if exists report_defenses_insert on dsp.report_defenses;
create policy report_defenses_insert on dsp.report_defenses for insert to authenticated
  with check (dsp.has_permission('race_control', 'create')
              and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = report_defenses.report_id)));

drop policy if exists report_defenses_update on dsp.report_defenses;
create policy report_defenses_update on dsp.report_defenses for update to authenticated
  using (dsp.has_permission('race_control', 'update')
         and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = report_defenses.report_id)))
  with check (dsp.has_permission('race_control', 'update')
              and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = report_defenses.report_id)));

drop policy if exists report_defenses_delete on dsp.report_defenses;
create policy report_defenses_delete on dsp.report_defenses for delete to authenticated
  using (dsp.has_permission('race_control', 'delete')
         and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = report_defenses.report_id)));

-- decisions: ha già una colonna category_id diretta (riempita in automatico dal trigger esistente)
drop policy if exists decisions_select on dsp.decisions;
create policy decisions_select on dsp.decisions for select to authenticated
  using (dsp.has_permission('penalties', 'view') and dsp.category_allowed(decisions.category_id));

drop policy if exists decisions_insert on dsp.decisions;
create policy decisions_insert on dsp.decisions for insert to authenticated
  with check (dsp.has_permission('penalties', 'create') and dsp.category_allowed(decisions.category_id));

drop policy if exists decisions_update on dsp.decisions;
create policy decisions_update on dsp.decisions for update to authenticated
  using (dsp.has_permission('penalties', 'update') and dsp.category_allowed(decisions.category_id))
  with check (dsp.has_permission('penalties', 'update') and dsp.category_allowed(decisions.category_id));

drop policy if exists decisions_delete on dsp.decisions;
create policy decisions_delete on dsp.decisions for delete to authenticated
  using (dsp.has_permission('penalties', 'delete') and dsp.category_allowed(decisions.category_id));

-- race_control_chat: la categoria viene dalla segnalazione collegata (come report_defenses)
drop policy if exists race_control_chat_select on dsp.race_control_chat;
create policy race_control_chat_select on dsp.race_control_chat for select to authenticated
  using (dsp.has_permission('race_control', 'view')
         and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = race_control_chat.report_id)));

drop policy if exists race_control_chat_insert on dsp.race_control_chat;
create policy race_control_chat_insert on dsp.race_control_chat for insert to authenticated
  with check (author_kind = 'staff' and dsp.has_permission('race_control', 'create')
              and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = race_control_chat.report_id)));

-- race_control_ai_suggestions: solo lettura per authenticated (le righe le scrive la funzione
-- server con service_role); stessa categoria della segnalazione collegata.
drop policy if exists race_control_ai_suggestions_select on dsp.race_control_ai_suggestions;
create policy race_control_ai_suggestions_select on dsp.race_control_ai_suggestions for select to authenticated
  using (dsp.has_permission('penalties', 'create')
         and dsp.category_allowed((select e.category_id from dsp.incident_reports ir join dsp.events e on e.id = ir.event_id where ir.id = race_control_ai_suggestions.report_id)));

-- Fine migrazione 0027
