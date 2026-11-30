-- =====================================================================
-- TEST GIUDICI PER CATEGORIA E CHAT TRA GIUDICI (migrazioni 0023, 0026, 0027, 0040)
-- Da eseguire nel SQL Editor DOPO la migrazione 0040 (che ha corretto il limite di categoria).
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); g3 uuid := gen_random_uuid();
  ca1 uuid; ca2 uuid; se uuid; ev1 uuid; ev2 uuid; rep1 uuid; rep2 uuid; msg uuid;
  n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select id into ca1 from dsp.categories order by sort_order limit 1;
  select id into ca2 from dsp.categories where id <> ca1 order by sort_order limit 1;
  select id into se from dsp.seasons order by created_at limit 1;

  -- una gara per categoria e una segnalazione su ciascuna, con un messaggio in chat
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca1, 'ZZ Test F1', 'race', current_date, 'completed', 97) returning id into ev1;
  insert into dsp.events (season_id, category_id, title, kind, starts_on, status, round_number)
  values (se, ca2, 'ZZ Test F2', 'race', current_date, 'completed', 97) returning id into ev2;
  insert into dsp.incident_reports (event_id, description) values (ev1, 'ZZ contatto F1') returning id into rep1;
  insert into dsp.incident_reports (event_id, description) values (ev2, 'ZZ contatto F2') returning id into rep2;
  insert into dsp.race_control_chat (report_id, author_name, message) values (rep1, 'Admin', 'ZZ messaggio F1') returning id into msg;
  insert into dsp.race_control_chat (report_id, author_name, message) values (rep2, 'Admin', 'ZZ messaggio F2');

  -- g1 giudice (Race Control: vede e scrive), g2 altro giudice, g3 senza permessi di Race Control
  insert into auth.users (id, aud, role, email) values
    (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
    (g2, 'authenticated', 'authenticated', g2::text || '@test.local'),
    (g3, 'authenticated', 'authenticated', g3::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2, g3);
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"race_control","action":"view"},{"module":"race_control","action":"create"},{"module":"race_control","action":"update"},{"module":"race_control","action":"delete"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g3, '[{"module":"calendar","action":"view"}]'::jsonb, 'test');
  perform dsp.admin_set_judge_categories(a1, g2, jsonb_build_array(ca2), 'test');

  -- ====== g1 senza limiti di categoria ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.incident_reports where id in (rep1, rep2);
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 01 un giudice senza limiti vede le segnalazioni di tutte le categorie');
  select count(*) into n from dsp.race_control_chat where report_id in (rep1, rep2);
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 02 ...e la chat di tutte le segnalazioni');
  execute 'reset role';

  -- ====== g1 limitato alla prima categoria ======
  perform dsp.admin_set_judge_categories(a1, g1, jsonb_build_array(ca1), 'test');
  execute 'set local role authenticated';
  select dsp.category_allowed(ca1) and not dsp.category_allowed(ca2) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 category_allowed: sì per la propria categoria, no per le altre');
  select count(*) into n from dsp.incident_reports where id in (rep1, rep2);
  select count(*) filter (where id = rep1) = 1 into ok from dsp.incident_reports where id in (rep1, rep2);
  r := r || ((case when n = 1 and ok then 'OK     ' else 'FALLITO' end) || ' 04 il giudice limitato vede solo le segnalazioni della sua categoria');
  select count(*) into n from dsp.race_control_chat where report_id in (rep1, rep2);
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 05 ...e solo la chat della sua categoria');

  ok := false;
  begin insert into dsp.race_control_chat (report_id, author_name, message) values (rep2, 'g1', 'ZZ intruso'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 06 non può scrivere nella chat di un''altra categoria');
  ok := true;
  begin insert into dsp.race_control_chat (report_id, author_name, message) values (rep1, 'g1', 'ZZ ok'); exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 scrive nella chat della sua categoria');
  ok := false;
  begin insert into dsp.race_control_chat (report_id, author_kind, author_name, message) values (rep1, 'ai', 'IA finta', 'ZZ'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 un giudice non può scrivere a nome dell''IA');

  update dsp.race_control_chat set message = 'ZZ modificato' where id = msg;
  get diagnostics n = row_count;
  delete from dsp.race_control_chat where id = msg;
  get diagnostics ok = row_count;
  r := r || ((case when n = 0 and not ok then 'OK     ' else 'FALLITO' end) || ' 09 i messaggi della chat non si modificano né si cancellano dall''app');

  ok := false;
  begin insert into dsp.incident_reports (event_id, description) values (ev2, 'ZZ intrusa'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 non può creare segnalazioni in un''altra categoria');
  update dsp.incident_reports set notes = 'ZZ' where id = rep2;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 11 non può modificare segnalazioni di un''altra categoria');

  select count(*) into n from dsp.judge_categories;
  select bool_and(user_id = g1) into ok from dsp.judge_categories;
  r := r || ((case when n = 1 and ok then 'OK     ' else 'FALLITO' end) || ' 12 vede solo le proprie categorie, non quelle degli altri giudici');
  execute 'reset role';

  -- ====== g3: nessun permesso di Race Control ======
  perform set_config('request.jwt.claims', json_build_object('sub', g3, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g3::text, true);
  execute 'set local role authenticated';
  select (select count(*) from dsp.incident_reports where id in (rep1, rep2)) + (select count(*) from dsp.race_control_chat where report_id in (rep1, rep2)) into n;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 13 senza permesso Race Control non si vedono né segnalazioni né chat');
  execute 'reset role';

  -- ====== amministratore: vede tutto anche se ha categorie assegnate ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select dsp.category_allowed(ca1) and dsp.category_allowed(ca2) into ok;
  select count(*) into n from dsp.race_control_chat where report_id in (rep1, rep2);
  r := r || ((case when ok and n >= 3 then 'OK     ' else 'FALLITO' end) || ' 14 l''amministratore vede tutte le categorie e tutte le chat');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST GIUDICI PER CATEGORIA E CHAT (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
