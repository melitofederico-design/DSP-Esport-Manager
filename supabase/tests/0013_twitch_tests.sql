-- =====================================================================
-- TEST TWITCH - da eseguire nel SQL Editor DOPO la migrazione 0013.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  ev uuid; ev2 uuid; ref record;
  n int; ok boolean; v text;
  -- giorno e ora della gara insieme: dalle 23:30 la gara "tra 30 minuti" è domani
  today date := ((now() at time zone 'Europe/Rome') + interval '30 minutes')::date;
  soon time := ((now() at time zone 'Europe/Rome') + interval '30 minutes')::time;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
                                                       (g2, 'authenticated', 'authenticated', g2::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2);
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"calendar","action":"view"}]'::jsonb, 'test');

  -- gara finta oggi, tra 30 minuti (ora italiana), copiando stagione e categoria da una gara vera
  select season_id, category_id into ref from dsp.events where kind = 'race' and category_id is not null limit 1;
  update dsp.events set twitch_title_set_at = now() where twitch_title_set_at is null and kind = 'race';  -- solo la gara finta resta candidata
  insert into dsp.events (season_id, category_id, title, kind, starts_on, start_time, status, round_number)
  values (ref.season_id, ref.category_id, 'ZZ Test GP', 'race', today, soon, 'scheduled', 99) returning id into ev;
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number, vod_url)
  values (ref.season_id, ref.category_id, 'ZZ Test GP 2', 'race', today, 'scheduled', 98, 'https://www.twitch.tv/videos/1') returning id into ev2;

  -- 01 titolo: la gara tra 30 minuti è candidata (60 minuti prima)
  update dsp.twitch_settings set title_minutes_before = 60 where id = 1;
  select count(*) into n from dsp.twitch_title_candidate() where event_id = ev;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 01 la gara tra 30 minuti riceve il titolo (60 minuti prima)');
  -- 02 con 10 minuti prima non è ancora il momento
  update dsp.twitch_settings set title_minutes_before = 10 where id = 1;
  select count(*) into n from dsp.twitch_title_candidate() where event_id = ev;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 02 con 10 minuti prima non è ancora il momento');
  -- 03 titolo già impostato: non si ripete
  update dsp.twitch_settings set title_minutes_before = 60 where id = 1;
  update dsp.events set twitch_title_set_at = now() where id = ev;
  select count(*) into n from dsp.twitch_title_candidate() where event_id = ev;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 03 il titolo si imposta una sola volta per gara');
  -- 04-05 video registrato: collegato alla gara del giorno, senza sovrascrivere quello già presente
  n := dsp.twitch_attach_vod(now() + interval '30 minutes', 'https://www.twitch.tv/videos/999');
  select vod_url into v from dsp.events where id = ev;
  r := r || ((case when v = 'https://www.twitch.tv/videos/999' then 'OK     ' else 'FALLITO' end) || ' 04 il video si collega alla gara del giorno');
  select vod_url into v from dsp.events where id = ev2;
  r := r || ((case when v = 'https://www.twitch.tv/videos/1' then 'OK     ' else 'FALLITO' end) || ' 05 un video inserito a mano non viene sovrascritto');
  ok := false;
  begin update dsp.events set vod_url = 'http://non-sicuro' where id = ev; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 06 i link devono iniziare con https://');
  select count(*) into n from cron.job where jobname = 'dsp-twitch' and schedule = '*/2 * * * *';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 07 controllo automatico ogni 2 minuti attivo');

  -- ====== Collaboratore con Calendario → Vedi ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.twitch_status;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 08 il collaboratore vede lo stato della diretta');
  update dsp.twitch_settings set auto_live = not auto_live where id = 1;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 il collaboratore non cambia le impostazioni');
  ok := false;
  begin perform 1 from dsp.twitch_private; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 le chiavi di Twitch non sono leggibili dall''app');
  ok := false;
  begin perform dsp.twitch_attach_vod(now(), 'https://x'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 le funzioni interne non sono richiamabili dall''app');
  select count(*) into n from dsp.twitch_next_race();
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 12 il collaboratore vede la prossima gara');
  execute 'reset role';

  -- ====== Collaboratore senza permessi ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.twitch_next_race();
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 senza Calendario → Vedi niente prossima gara');
  execute 'reset role';

  -- ====== Amministratore ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  update dsp.twitch_settings set title_template = 'ZZ {categoria} R{round}' where id = 1;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 14 l''amministratore cambia le impostazioni');
  ok := false;
  begin update dsp.twitch_settings set channel_login = 'nome con spazi!' where id = 1; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 15 il nome del canale deve essere valido');
  ok := false;
  begin update dsp.twitch_settings set connected_login = 'falso' where id = 1; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 16 l''account collegato lo scrive solo il server');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST TWITCH (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
