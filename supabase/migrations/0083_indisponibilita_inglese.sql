-- =====================================================================
-- 0083 – Messaggio delle indisponibilità su Discord: testo in inglese (richiesta DSP del 23/12/2026)
-- Lo vede solo chi preme il pulsante "English". Vuoto = testo inglese predefinito del bot. Solo una colonna in più.
-- Si può rieseguire.
-- =====================================================================
alter table dsp.availability_settings add column if not exists msg_intro_en text check (msg_intro_en is null or length(msg_intro_en) <= 1800);
grant update (msg_intro_en) on dsp.availability_settings to authenticated;
