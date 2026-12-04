-- =====================================================================
-- 0052 – Messaggio privato su Discord ai piloti segnalati
--
-- Quando arriva una segnalazione, il bot Discord di DSP scrive in privato ai piloti
-- indicati come coinvolti: c'è una segnalazione su di loro e possono inviare la loro
-- versione. Non dice mai chi ha segnalato.
-- - drivers.discord_user_id: numero dell'utente Discord (Discord → Copia ID utente);
-- - segnalazioni_settings.discord_dm: interruttore, spento finché il bot non è pronto;
-- - incident_reports.discord_dm_at / discord_dm_result: quando e con che esito è stato scritto.
-- I messaggi li manda la funzione "segnalazioni-sync" (ogni 10 minuti) con il token del bot
-- (secret DISCORD_BOT_TOKEN su Supabase). Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

alter table dsp.drivers add column if not exists discord_user_id text;
do $$ begin
  alter table dsp.drivers add constraint drivers_discord_user_id_check check (discord_user_id is null or discord_user_id ~ '^[0-9]{17,20}$');
exception when duplicate_object then null; end $$;
comment on column dsp.drivers.discord_user_id is 'ID utente Discord (17-20 cifre) per i messaggi privati del bot DSP';

alter table dsp.segnalazioni_settings add column if not exists discord_dm boolean not null default false;
grant update (auto_import, discord_dm) on dsp.segnalazioni_settings to authenticated;

alter table dsp.incident_reports add column if not exists discord_dm_at timestamptz;
alter table dsp.incident_reports add column if not exists discord_dm_result text;
