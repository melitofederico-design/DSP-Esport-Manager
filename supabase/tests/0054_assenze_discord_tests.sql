-- =====================================================================
-- TEST ASSENZE E SOSTITUTI DA DISCORD (migrazione 0054)
-- Da eseguire nel SQL Editor DOPO la migrazione 0054.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gs uuid := gen_random_uuid(); gm uuid; ch uuid; se uuid; ca uuid; ta uuid; tb uuid; tc uuid;
  ev uuid; evp uuid; o1 uuid; o2 uuid; o3 uuid; w1 uuid; d4 uuid; lr uuid;
  m text; ok boolean; n int; today date := (now() at time zone 'Europe/Rome')::date;
  t0 timestamptz;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  -- come la funzione server del bot (chiave di servizio)
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  insert into dsp.games (code, name) values ('zz-ad', 'ZZ Gioco AD') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ AD') returning id into ch;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ AD S1', today - 30) returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'ZZA', 'Cat ZZA') returning id into ca;
  insert into dsp.teams (game_id, name, color) values (gm, 'ZZ Rossa', '#ff0000') returning id into ta;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Blu') returning id into tb;
  insert into dsp.teams (game_id, name) values (gm, 'ZZ Verde') returning id into tc;
  insert into dsp.drivers (nickname) values ('ZZ_O1') returning id into o1;
  insert into dsp.drivers (nickname) values ('ZZ_O2') returning id into o2;
  insert into dsp.drivers (nickname) values ('ZZ_O3') returning id into o3;
  insert into dsp.drivers (nickname) values ('ZZ_W1') returning id into w1;
  insert into dsp.drivers (nickname) values ('ZZ_D4') returning id into d4;
  insert into dsp.entries (season_id, category_id, driver_id, team_id, role) values
    (se, ca, o1, ta, 'official'), (se, ca, o2, tb, 'official'), (se, ca, o3, tc, 'official'), (se, ca, w1, null, 'wild_card');
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ AD1', today + 3, 1) returning id into ev;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ AD0', today - 2, 0) returning id into evp;

  -- 1-2 assenze in ordine di segnalazione
  m := dsp.queue_mark_absent(ev, o1);
  t0 := clock_timestamp();
  perform pg_sleep(0.01);
  m := coalesce(m, '') || coalesce(dsp.queue_mark_absent(ev, o2), '');
  r := r || ((case when m = '' then 'OK     ' else 'FALLITO' end) || ' 1 due ufficiali segnano l''assenza ' || m);
  ok := (select driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 1) = o1
    and (select driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 2) = o2
    and (select team_name from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 1) = 'ZZ Rossa';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 fila in ordine di ora, con il team');

  -- 3 doppio clic: non cambia la posizione
  m := dsp.queue_mark_absent(ev, o1);
  r := r || ((case when m is not null and (select count(*) from dsp.availability where event_id = ev) = 2 then 'OK     ' else 'FALLITO' end) || ' 3 assenza ripetuta rifiutata: ' || coalesce(m, '-'));

  -- 4 chi non è ufficiale non può segnare l'assenza
  m := dsp.queue_mark_absent(ev, w1);
  r := r || ((case when m is not null then 'OK     ' else 'FALLITO' end) || ' 4 wild card non segna l''assenza: ' || coalesce(m, '-'));

  -- 5-6 offerte in ordine di arrivo, abbinamento in fila
  m := coalesce(dsp.queue_offer(ev, d4), '');
  perform pg_sleep(0.01);
  m := m || coalesce(dsp.queue_offer(ev, w1), '');
  r := r || ((case when m = '' then 'OK     ' else 'FALLITO' end) || ' 5 un sostituto e una wild card si offrono ' || m);
  ok := (select paired_driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 1) = d4
    and (select paired_driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 2) = w1
    and (select role from dsp.absence_queue_of(ev) where kind = 'offer' and driver_id = w1) = 'wild_card'
    and (select role from dsp.absence_queue_of(ev) where kind = 'offer' and driver_id = d4) = 'substitute';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 6 abbinati in fila, solo ordine di arrivo (nessuna precedenza alla wild card)');

  -- 7 un ufficiale presente non può offrirsi
  m := dsp.queue_offer(ev, o3);
  r := r || ((case when m is not null then 'OK     ' else 'FALLITO' end) || ' 7 ufficiale non assente non si offre: ' || coalesce(m, '-'));

  -- 8 chi annulla esce: il suo sostituto passa al prossimo
  m := dsp.queue_cancel_absent(ev, o1);
  ok := m is null
    and (select driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 1) = o2
    and (select paired_driver_id from dsp.absence_queue_of(ev) where kind = 'absent' and pos = 1) = d4
    and (select paired_driver_id from dsp.absence_queue_of(ev) where kind = 'offer' and driver_id = w1) is null;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 8 annullata l''assenza del 1°: il suo sostituto passa al prossimo');

  -- 9 riscrivendosi si torna in fondo
  m := dsp.queue_mark_absent(ev, o1);
  r := r || ((case when (select pos from dsp.absence_queue_of(ev) where kind = 'absent' and driver_id = o1) = 2 then 'OK     ' else 'FALLITO' end) || ' 9 chi risegna l''assenza torna in fondo alla fila');

  -- 10 collegamento confermato dallo staff: conta l'ora del primo clic
  insert into dsp.discord_link_requests (discord_user_id, typed_nickname, pending_event, pending_action, requested_at)
    values ('123456789012345678', 'zz o3', ev, 'absent', t0 - interval '1 hour') returning id into lr;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  m := dsp.discord_link_decide(lr, o3, true);
  ok := (select discord_user_id from dsp.drivers where id = o3) = '123456789012345678'
    and (select pos from dsp.absence_queue_of(ev) where kind = 'absent' and driver_id = o3) = 1
    and (select status from dsp.discord_link_requests where id = lr) = 'approved';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 collegamento confermato: assenza con l''ora del primo clic (' || m || ')');

  -- 11 lo stesso utente Discord non si collega a un secondo pilota
  insert into dsp.discord_link_requests (discord_user_id, typed_nickname) values ('123456789012345678', 'zz o1') returning id into lr;
  ok := false;
  begin perform dsp.discord_link_decide(lr, o1, true); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 un utente Discord = un solo pilota');

  -- 12 dopo le 20:00 del giorno di gara non si annulla
  insert into dsp.availability (driver_id, event_id) values (o1, evp);
  m := dsp.queue_cancel_absent(evp, o1);
  r := r || ((case when m is not null and exists (select 1 from dsp.availability where event_id = evp and driver_id = o1) then 'OK     ' else 'FALLITO' end) || ' 12 annullamento oltre la scadenza rifiutato');

  -- 13 permessi: le azioni del bot solo dal server; la fila non a chi non ha accesso
  ok := not has_function_privilege('authenticated', 'dsp.queue_mark_absent(uuid, uuid, timestamptz, text)', 'execute')
    and not has_function_privilege('anon', 'dsp.queue_offer(uuid, uuid, timestamptz, text)', 'execute')
    and not has_function_privilege('anon', 'dsp.absence_queue_of(uuid)', 'execute')
    and not has_function_privilege('anon', 'dsp.discord_link_decide(uuid, uuid, boolean)', 'execute');
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 13 azioni del bot non chiamabili dall''app');

  insert into auth.users (id, aud, role, email) values (gs, 'authenticated', 'authenticated', gs::text || '@test.local');
  update dsp.profiles set active = true where id = gs;
  perform set_config('request.jwt.claims', json_build_object('sub', gs, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', gs::text, true);
  select count(*) into n from dsp.absence_queue_of(ev);
  ok := n = 0;
  begin perform dsp.discord_link_decide(lr, o1, false); ok := false; exception when others then null; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 14 utente senza permessi: non vede la fila e non conferma collegamenti');

  raise exception E'\n=== RISULTATO TEST ASSENZE DISCORD (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
