-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0026 - CORREZIONE PERMESSI race_control_chat
--
-- Trovato il 23/11/2026 mentre si indagava "la chat con l'IA non va":
-- la migrazione 0023 (tabella race_control_chat, v0.18.7) aveva creato la
-- tabella, le policy RLS e i trigger, ma NON le concessioni di base
-- (grant select/insert/update/delete) per i ruoli "authenticated" e
-- "service_role" — uniche righe dimenticate rispetto allo schema usato da
-- tutte le altre tabelle del progetto. Risultato: ogni messaggio in chat
-- (semplice o "chiedi all'IA") falliva subito con "permission denied for
-- table race_control_chat", prima ancora di arrivare alle policy RLS.
-- Il file della migrazione 0023 era inoltre mancante dal repository (mai
-- committato): ricostruito nello stesso momento, con le concessioni già
-- incluse per chi parte da zero da qui in avanti. Questa migrazione 0026
-- applica la correzione anche su chi aveva già la 0023 (senza concessioni).
-- =====================================================================

revoke all on dsp.race_control_chat from public, anon;
grant select, insert, update, delete on dsp.race_control_chat to authenticated;
grant all on dsp.race_control_chat to service_role;
