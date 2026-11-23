-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0023 - CHAT TRA GIUDICI IN RACE CONTROL
--
-- Video e chat in Race Control (v0.18.7, 17/11/2026, richiesta DSP):
-- nuova chat persistente tra giudici su ogni segnalazione. Messaggi
-- semplici tra staff, oppure una domanda girata all'IA ("Invia e chiedi
-- all'IA"), che risponde nella stessa conversazione vedendo tutta la
-- cronologia. L'IA non scrive mai di sua iniziativa.
--
-- NOTA (23/11/2026): questo file è stato ricostruito a posteriori.
-- La migrazione era stata applicata correttamente al database il
-- 17/11/2026, ma il file non era mai stato salvato nel repository, e le
-- concessioni di base (grant select/insert/update/delete) per i ruoli
-- "authenticated" e "service_role" erano state dimenticate — l'unica
-- differenza rispetto allo schema usato dalle altre tabelle del
-- progetto. Questo ha reso la chat inutilizzabile (errore "permission
-- denied for table race_control_chat") finché non è stato scoperto e
-- corretto con la migrazione 0026. Qui sotto il contenuto ricostruito
-- fedelmente da quanto risultava già applicato sul database reale,
-- comprese le concessioni che in origine mancavano.
-- =====================================================================

create table if not exists dsp.race_control_chat (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references dsp.incident_reports(id) on delete cascade,
  author_kind   text not null default 'staff' check (author_kind in ('staff','ai')),
  author_id     uuid,
  author_name   text,
  message       text not null,
  ai_model      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       integer not null default 1
);
create index if not exists race_control_chat_report_idx on dsp.race_control_chat (report_id, created_at);

alter table dsp.race_control_chat enable row level security;

drop trigger if exists race_control_chat_touch on dsp.race_control_chat;
create trigger race_control_chat_touch before update on dsp.race_control_chat
  for each row execute function dsp.touch_row();

drop trigger if exists race_control_chat_audit on dsp.race_control_chat;
create trigger race_control_chat_audit after insert or update or delete on dsp.race_control_chat
  for each row execute function dsp.audit_row('race_control');

-- Lettura: chi ha il permesso di vedere Race Control.
drop policy if exists race_control_chat_select on dsp.race_control_chat;
create policy race_control_chat_select on dsp.race_control_chat for select to authenticated
  using (dsp.has_permission('race_control', 'view'));

-- Scrittura diretta dall'app: solo messaggi dello staff (author_kind='staff'),
-- con il permesso Race Control -> Crea. Le righe 'ai' le scrive solo la
-- funzione server race-control-ai, con la chiave di servizio.
drop policy if exists race_control_chat_insert on dsp.race_control_chat;
create policy race_control_chat_insert on dsp.race_control_chat for insert to authenticated
  with check (author_kind = 'staff' and dsp.has_permission('race_control', 'create'));

-- Nessun aggiornamento o cancellazione dall'app: i messaggi restano come scritti.

revoke all on dsp.race_control_chat from public, anon;
grant select, insert, update, delete on dsp.race_control_chat to authenticated;
grant all on dsp.race_control_chat to service_role;
