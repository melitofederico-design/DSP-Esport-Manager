-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0031 - APK ANDROID NELLE VERSIONI
-- Ogni versione può avere, oltre all'installer Windows, il file APK per Android
-- (nello stesso spazio privato "aggiornamenti"). L'app Android chiede alla funzione
-- "aggiornamenti" con platform = "android" e riceve il link temporaneo dell'APK.
-- =====================================================================
alter table dsp.app_releases add column if not exists android_path text;
alter table dsp.app_releases add column if not exists android_size_bytes bigint;
