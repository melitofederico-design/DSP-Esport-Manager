-- =====================================================================
-- 0051 – Gioco della diretta Twitch
--
-- Ogni gioco dell'app (F1, Le Mans Ultimate…) può avere la sua categoria Twitch
-- (id e nome come li dà Twitch, es. "F1 25"). Prima di una gara la funzione "twitch"
-- imposta insieme al titolo anche il gioco della diretta; dalla pagina Twitch
-- si può cercare e impostare il gioco anche a mano. Vuoto = il gioco non si cambia.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

alter table dsp.games add column if not exists twitch_game_id text;
alter table dsp.games add column if not exists twitch_game_name text;
comment on column dsp.games.twitch_game_id is 'Categoria Twitch (id di Helix) da impostare nella diretta delle gare di questo gioco';
comment on column dsp.games.twitch_game_name is 'Nome della categoria Twitch, solo da mostrare';
