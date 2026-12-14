-- =====================================================================
-- TEST PIATTAFORMA INDICATA DA DISCORD (migrazione 0075)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  d uuid := gen_random_uuid(); msg text; got text;
begin
  insert into dsp.drivers (id, nickname, active) values (d, 'ZZ_SenzaPiattaforma', true);

  -- 1: piattaforma vuota: la scelta del pilota viene salvata
  msg := dsp.discord_driver_set_platform(d, 'PlayStation');
  select platform into got from dsp.drivers where id = d;
  r := r || ((case when msg is null and got = 'PlayStation' then 'OK     ' else 'FALLITO' end) || ' 1 piattaforma scelta salvata in anagrafica');

  -- 2: già indicata: non cambia
  msg := dsp.discord_driver_set_platform(d, 'PC');
  select platform into got from dsp.drivers where id = d;
  r := r || ((case when msg is not null and got = 'PlayStation' then 'OK     ' else 'FALLITO' end) || ' 2 piattaforma già indicata: non si cambia da Discord');

  -- 3: valore non ammesso
  update dsp.drivers set platform = null where id = d;
  msg := dsp.discord_driver_set_platform(d, 'Switch');
  select platform into got from dsp.drivers where id = d;
  r := r || ((case when msg is not null and got is null then 'OK     ' else 'FALLITO' end) || ' 3 piattaforma non valida rifiutata');

  -- 4: la richiesta Discord accetta solo PC, PlayStation, Xbox
  begin
    insert into dsp.discord_link_requests (discord_user_id, typed_nickname, typed_platform) values ('123456789012345678', 'ZZ', 'Switch');
    r := r || ('FALLITO 4 la richiesta accetta solo le piattaforme ammesse'::text);
  exception when check_violation then
    r := r || ('OK      4 la richiesta accetta solo le piattaforme ammesse'::text);
  end;

  -- 5: funzione riservata al bot
  r := r || ((case when not has_function_privilege('anon', 'dsp.discord_driver_set_platform(uuid,text)', 'execute')
                     and not has_function_privilege('authenticated', 'dsp.discord_driver_set_platform(uuid,text)', 'execute') then 'OK     ' else 'FALLITO' end) || ' 5 funzione riservata al bot');

  raise exception E'\n=== RISULTATO TEST PIATTAFORMA DA DISCORD (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
