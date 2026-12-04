-- =====================================================================
-- TEST MESSAGGI PRIVATI DISCORD (migrazione 0052)
-- Da eseguire nel SQL Editor DOPO la migrazione 0052.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  d1 uuid; ok boolean;
begin
  insert into dsp.drivers (nickname) values ('ZZ_DC1') returning id into d1;

  -- 1 ID Discord valido accettato
  update dsp.drivers set discord_user_id = '123456789012345678' where id = d1;
  r := r || ((case when (select discord_user_id from dsp.drivers where id = d1) = '123456789012345678' then 'OK     ' else 'FALLITO' end) || ' 1 ID Discord valido accettato');

  -- 2 nome utente al posto del numero rifiutato
  ok := false;
  begin update dsp.drivers set discord_user_id = 'pilota#1234' where id = d1; exception when check_violation then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 testo non numerico rifiutato');

  -- 3 interruttore spento di partenza
  r := r || ((case when (select discord_dm = false from dsp.segnalazioni_settings where id = 1) then 'OK     ' else 'FALLITO' end) || ' 3 messaggi privati spenti di partenza');

  -- 4 lo staff non amministratore non può cambiare l'interruttore (permesso di colonna sì, politica solo admin)
  ok := has_column_privilege('authenticated', 'dsp.segnalazioni_settings', 'discord_dm', 'update')
    and not has_column_privilege('anon', 'dsp.segnalazioni_settings', 'discord_dm', 'update')
    and not has_column_privilege('authenticated', 'dsp.segnalazioni_settings', 'last_import_result', 'update');
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 permessi sulle colonne delle impostazioni');

  raise exception E'\n=== RISULTATO TEST MESSAGGI DISCORD (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
