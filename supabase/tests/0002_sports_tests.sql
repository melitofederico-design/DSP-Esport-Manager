-- =====================================================================
-- TEST FASE 2 - gestionale sportivo: permessi, integrità, registro
-- Si esegue nel SQL Editor di Supabase DOPO le migrazioni 0002-0004.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come
-- "errore" voluto, con l'elenco dei test (OK / FALLITO).
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  gm uuid; gm2 uuid; ch uuid; ch2 uuid; se uuid; ca uuid; ca2 uuid; te uuid; te2 uuid; dr uuid; en uuid; ev uuid;
  n int; ok boolean; u uuid; v int;
begin
  -- Amministratore: usa uno già esistente (il limite di 5 può essere già raggiunto);
  -- solo se non ce n'è nessuno ne crea uno finto. Alla fine viene comunque annullato tutto.
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  if a1 is null then
    a1 := gen_random_uuid();
    insert into auth.users (id, aud, role, email) values (a1, 'authenticated', 'authenticated', a1::text || '@test.local');
    update dsp.profiles set role = 'admin', active = true where id = a1;
  end if;
  foreach u in array array[g1,g2] loop
    insert into auth.users (id, aud, role, email) values (u, 'authenticated', 'authenticated', u::text || '@test.local');
  end loop;
  update dsp.profiles set active = true where id = g1;
  update dsp.profiles set active = true where id = g2;
  perform dsp.admin_set_permissions(a1, g1,
    '[{"module":"drivers","action":"view"},{"module":"drivers","action":"update"}]'::jsonb, 'test');

  -- ====== Admin a1: può creare e modificare tutto ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';

  ok := true;
  begin
    insert into dsp.games (code, name) values ('test-a', 'Gioco test A') returning id into gm;
    insert into dsp.games (code, name) values ('test-b', 'Gioco test B') returning id into gm2;
    insert into dsp.championships (game_id, name) values (gm, 'Camp test') returning id into ch;
    insert into dsp.championships (game_id, name) values (gm2, 'Camp test B') returning id into ch2;
    insert into dsp.seasons (championship_id, name) values (ch, 'S test') returning id into se;
    insert into dsp.categories (championship_id, code, name) values (ch, 'X1', 'Cat X1') returning id into ca;
    insert into dsp.categories (championship_id, code, name) values (ch2, 'Y1', 'Cat Y1') returning id into ca2;
    insert into dsp.teams (game_id, name, color) values (gm, 'Team test', '#112233') returning id into te;
    insert into dsp.teams (game_id, name) values (gm2, 'Team altro gioco') returning id into te2;
    insert into dsp.drivers (nickname, licence_points) values ('ZZ_Test_Pilota', 5) returning id into dr;
    insert into dsp.entries (season_id, category_id, driver_id, team_id, race_number) values (se, ca, dr, te, 99) returning id into en;
    insert into dsp.events (season_id, title, starts_on) values (se, 'Gara test', current_date) returning id into ev;
  exception when others then ok := false; r := r || ('        errore: ' || sqlerrm); end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 l''amministratore crea gioco, campionato, stagione, categoria, team, pilota, iscrizione, evento');

  -- L'admin modifica QUALSIASI campo, anche valori "fuori regola" (solo avvisi nell'app)
  select version into v from dsp.drivers where id = dr;  -- versione prima della modifica
  n := v;
  ok := true;
  begin
    update dsp.drivers set nickname = 'ZZ_Rinominato', full_name = 'Nome Cambiato', licence_points = 12, platform = 'PC' where id = dr;
    update dsp.entries set race_number = 1, team_id = null, status = 'withdrawn' where id = en;
    update dsp.events set starts_on = current_date + 30, status = 'postponed', has_sprint = true where id = ev;
    update dsp.teams set name = 'Team rinominato', color = '#ffffff' where id = te;
  exception when others then ok := false; r := r || ('        errore: ' || sqlerrm); end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 l''amministratore modifica a mano qualsiasi campo (nessun blocco)');

  select version into v from dsp.drivers where id = dr;
  r := r || ((case when v > n then 'OK     ' else 'FALLITO' end) || ' 03 ogni modifica aumenta la versione della riga (ora ' || v || ')');

  -- Integrità tecnica
  ok := false;
  begin insert into dsp.entries (season_id, category_id, driver_id) values (se, ca2, null); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 rifiutata una categoria di un altro campionato');
  ok := false;
  begin update dsp.entries set team_id = te2 where id = en; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 rifiutato un team di un altro gioco');
  ok := false;
  begin insert into dsp.entries (season_id, category_id, driver_id) values (se, ca, dr); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 06 lo stesso pilota non può essere iscritto due volte alla stessa categoria');
  ok := false;
  begin insert into dsp.drivers (nickname) values ('zz_rinominato'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 nickname doppio rifiutato (anche con maiuscole diverse)');
  ok := false;
  begin delete from dsp.drivers where id = dr; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 un pilota con iscrizioni non si elimina per sbaglio');
  ok := true;
  begin
    insert into dsp.entries (season_id, category_id, driver_id, status) values (se, ca, null, 'vacant');
    insert into dsp.entries (season_id, category_id, driver_id, status) values (se, ca, null, 'vacant');
  exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 09 si possono creare più sedili vacanti');

  select count(*) into n from dsp.audit_log where actor_id = a1 and table_name = 'drivers' and row_id = dr::text;
  r := r || ((case when n >= 2 then 'OK     ' else 'FALLITO' end) || ' 10 il registro riporta creazione e modifica del pilota con l''autore (' || n || ')');
  execute 'reset role';

  -- ====== Guest g1: solo drivers view + update ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';

  select count(*) into n from dsp.drivers where id = dr;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 11 il guest con permesso vede i piloti');
  update dsp.drivers set notes = 'nota del guest' where id = dr;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 12 il guest con permesso "modifica" modifica un pilota');
  ok := false;
  begin insert into dsp.drivers (nickname) values ('ZZ_guest_nuovo'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 13 il guest senza permesso "crea" non crea piloti');
  delete from dsp.entries where id = en;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 14 il guest senza permesso "elimina" non elimina iscrizioni');
  select count(*) into n from dsp.teams;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 15 il guest senza permesso "team" non vede i team');
  select count(*) into n from dsp.events;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 16 il guest senza permesso "calendario" non vede gli eventi');
  update dsp.events set title = 'manomesso' where id = ev;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 17 il guest non modifica il calendario');
  select count(*) into n from dsp.games where id = gm;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 18 ogni utente attivo vede l''elenco dei giochi');
  ok := false;
  begin insert into dsp.games (code, name) values ('test-guest', 'x'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 19 solo gli amministratori creano giochi');
  ok := false;
  begin perform 1 from dsp.seed_log; exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 20 il registro dei dati iniziali non è accessibile dall''app');
  execute 'reset role';

  -- ====== Guest g2: attivo ma senza permessi ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select (select count(*) from dsp.drivers) + (select count(*) from dsp.entries) + (select count(*) from dsp.championships)
       + (select count(*) from dsp.seasons) + (select count(*) from dsp.categories) + (select count(*) from dsp.circuits) into n;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 21 un guest senza permessi non vede nessun dato sportivo');
  execute 'reset role';

  -- ====== Dati iniziali (se caricati) ======
  if exists (select 1 from dsp.seed_log where name = '0004_f1_26_piloti') then
    select count(*) into n from dsp.seed_log;
    r := r || ('INFO    dati iniziali caricati: ' || n || ' blocchi; piloti ' || (select count(*) from dsp.drivers) - 1
               || ', iscrizioni ' || (select count(*) from dsp.entries) - 3 || ', eventi ' || (select count(*) from dsp.events) - 1
               || ', team ' || (select count(*) from dsp.teams) - 2);
  else
    r := r || 'INFO    dati iniziali 0003/0004 non ancora caricati'::text;
  end if;

  raise exception E'\n=== RISULTATO TEST FASE 2 (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
