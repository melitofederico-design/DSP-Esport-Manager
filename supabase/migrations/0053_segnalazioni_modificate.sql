-- =====================================================================
-- 0053 – Segnalazioni modificate nel modulo: aggiornamento automatico
--
-- Se il pilota modifica la sua risposta nel modulo Google dopo l'importazione,
-- "segnalazioni-sync" aggiorna la segnalazione nell'app, ma solo se nessuno l'ha
-- toccata nell'app (né modifiche, né decisioni, ancora aperta). Per saperlo si
-- ricorda la versione della riga scritta dal modulo: form_version. Vuoto = la
-- versione 1 dell'importazione. Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

alter table dsp.incident_reports add column if not exists form_version integer;
comment on column dsp.incident_reports.form_version is 'Versione della riga scritta per ultima dal modulo Google (vuoto = 1): se uguale a version nessuno l''ha modificata nell''app';
