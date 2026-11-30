-- =====================================================================
-- TEST COMUNICATI: CHI PUBBLICA NON MODIFICA (migrazione 0042)
-- Da eseguire nel SQL Editor DOPO la migrazione 0042.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid();
  ch uuid; an uuid; n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select id into ch from dsp.championships order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values
    (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
    (g2, 'authenticated', 'authenticated', g2::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2);
  -- g1: giudice che pubblica (Comunicati → Vedi, Esportazioni → Crea); g2: redattore (Comunicati → Vedi e Modifica)
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"announcements","action":"view"},{"module":"exports","action":"create"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"announcements","action":"view"},{"module":"announcements","action":"update"}]'::jsonb, 'test');
  insert into dsp.announcements (championship_id, title, body) values (ch, 'ZZ Comunicato', 'testo originale') returning id into an;

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  update dsp.announcements set discord_posted_at = now() where id = an;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 01 chi ha "Esportazioni → Crea" segna il comunicato come pubblicato su Discord');
  ok := false;
  begin update dsp.announcements set title = 'ZZ Cambiato' where id = an; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 ...ma non ne cambia il titolo');
  ok := false;
  begin update dsp.announcements set body = 'testo cambiato', discord_posted_at = now() where id = an; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 ...né il testo, nemmeno insieme al segno di pubblicazione');
  ok := false;
  begin update dsp.announcements set number = 99 where id = an; exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 ...né il numero');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  update dsp.announcements set title = 'ZZ Corretto', body = 'testo corretto' where id = an;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 05 chi ha "Comunicati → Modifica" corregge titolo e testo');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  update dsp.announcements set signature = 'ZZ Direzione' where id = an;
  get diagnostics n = row_count;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 l''amministratore modifica tutto');
  execute 'reset role';
  select title = 'ZZ Corretto' and body = 'testo corretto' and discord_posted_at is not null into ok from dsp.announcements where id = an;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 il comunicato contiene solo le modifiche permesse');

  raise exception E'\n=== RISULTATO TEST COMUNICATI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
