-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0028 - Segnalazioni automatiche dal modulo
-- Le segnalazioni restano fatte come sempre dai piloti nel modulo Google
-- (quello già in uso). Ogni risposta nuova (nuova segnalazione o risposta a
-- una segnalazione) viene letta automaticamente e diventa una segnalazione
-- vera in Race Control, pronta per essere valutata dai giudici con l'AI
-- esattamente come oggi. Il modulo non cambia per i piloti.
-- =====================================================================

-- Dove si trova il foglio delle risposte di ogni categoria (vuoto = sync
-- spento per quella categoria: oggi solo F1 e F2 hanno un modulo).
alter table dsp.categories add column if not exists report_sheet_id text;
alter table dsp.categories add column if not exists report_sheet_gid text;

update dsp.categories set report_sheet_id = '1URalMfczGDus9zWwymHbmfoTAvnnr4BTWfMRt-wc3s0', report_sheet_gid = '1345403250' where code = 'F1';
update dsp.categories set report_sheet_id = '1FdmsxNw9zyu0JAWB1nydVVTNj-MD6YYHImGnOhDRKNk', report_sheet_gid = '824449590' where code = 'F2';

-- ID che il modulo genera per ogni risposta: serve a collegare una "Risposta
-- a Segnalazione" alla segnalazione originale. Il codice ufficiale (es.
-- F1-R5-003) lo assegna sempre e solo il database (dsp.report_code()).
alter table dsp.incident_reports add column if not exists external_id text;
create unique index if not exists incident_reports_external_id_key on dsp.incident_reports (external_id) where external_id is not null;

create table if not exists dsp.segnalazioni_settings (
  id                 int primary key default 1 check (id = 1),
  auto_import        boolean not null default true,
  last_import_at     timestamptz,
  last_import_result text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  version            integer not null default 1
);
insert into dsp.segnalazioni_settings (id) values (1) on conflict do nothing;

alter table dsp.segnalazioni_settings enable row level security;
drop policy if exists segnalazioni_settings_select on dsp.segnalazioni_settings;
create policy segnalazioni_settings_select on dsp.segnalazioni_settings for select to authenticated using (dsp.has_permission('race_control', 'view'));
drop policy if exists segnalazioni_settings_update on dsp.segnalazioni_settings;
create policy segnalazioni_settings_update on dsp.segnalazioni_settings for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.segnalazioni_settings from public, anon, authenticated;
grant select on dsp.segnalazioni_settings to authenticated;
grant update (auto_import) on dsp.segnalazioni_settings to authenticated;
grant all on dsp.segnalazioni_settings to service_role;
drop trigger if exists segnalazioni_settings_touch on dsp.segnalazioni_settings;
create trigger segnalazioni_settings_touch before update on dsp.segnalazioni_settings for each row execute function dsp.touch_row();
drop trigger if exists segnalazioni_settings_audit on dsp.segnalazioni_settings;
create trigger segnalazioni_settings_audit after update on dsp.segnalazioni_settings for each row
  when (auth.uid() is not null) execute function dsp.audit_row('race_control');

-- Controllo periodico ogni 10 minuti (riusa il codice interno già usato da Twitch/LMU).
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-segnalazioni';
select cron.schedule('dsp-segnalazioni', '*/10 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/segnalazioni-sync'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$job$);
