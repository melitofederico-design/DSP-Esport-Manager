-- =====================================================================
-- TEST GIOCO DELLA DIRETTA TWITCH (migrazione 0051)
-- Da eseguire nel SQL Editor DOPO la migrazione 0051.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gs uuid := gen_random_uuid(); gm uuid; ok boolean; n int;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into dsp.games (code, name) values ('zz-tw', 'ZZ Gioco Twitch') returning id into gm;

  -- 1 colonne nuove, vuote per i giochi esistenti
  r := r || ((case when (select twitch_game_id is null and twitch_game_name is null from dsp.games where id = gm) then 'OK     ' else 'FALLITO' end) || ' 1 categoria Twitch vuota di partenza');

  -- 2 un amministratore la imposta
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  update dsp.games set twitch_game_id = '12345', twitch_game_name = 'ZZ 25' where id = gm;
  get diagnostics n = row_count;
  execute 'reset role';
  r := r || ((case when n = 1 and (select twitch_game_name from dsp.games where id = gm) = 'ZZ 25' then 'OK     ' else 'FALLITO' end) || ' 2 l''amministratore imposta la categoria');

  -- 3 uno staff senza permessi sui campionati non la cambia
  insert into auth.users (id, aud, role, email) values (gs, 'authenticated', 'authenticated', gs::text || '@test.local');
  update dsp.profiles set active = true where id = gs;
  perform set_config('request.jwt.claims', json_build_object('sub', gs, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gs::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin
    update dsp.games set twitch_game_id = '999' where id = gm;
    get diagnostics n = row_count;
    ok := n = 0;
  exception when insufficient_privilege then ok := true;
  end;
  execute 'reset role';
  r := r || ((case when ok and (select twitch_game_id from dsp.games where id = gm) = '12345' then 'OK     ' else 'FALLITO' end) || ' 3 senza permessi non si cambia');

  raise exception E'\n=== RISULTATO TEST GIOCO DELLA DIRETTA TWITCH (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
