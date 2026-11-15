-- =====================================================================
-- TEST DISCORD - gli indirizzi dei canali li vedono solo gli amministratori
-- Da eseguire nel SQL Editor DOPO la migrazione 0012. Crea dati finti e
-- alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- (Non invia nulla a Discord: l'indirizzo di prova è finto.)
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); ch uuid;
  n int; ok boolean; t text[];
  fake text := 'https://discord.com/api/webhooks/000000/ZZ-TEST-SEGRETO';
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  if a1 is null then
    a1 := gen_random_uuid();
    insert into auth.users (id, aud, role, email) values (a1, 'authenticated', 'authenticated', a1::text || '@test.local');
    update dsp.profiles set role = 'admin', active = true where id = a1;
  end if;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local'),
                                                       (g2, 'authenticated', 'authenticated', g2::text || '@test.local');
  update dsp.profiles set active = true where id in (g1, g2);
  -- g1 può pubblicare (Esportazioni → Crea) e leggere il registro; g2 vede solo le esportazioni
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"exports","action":"view"},{"module":"exports","action":"create"},{"module":"exports","action":"update"},{"module":"exports","action":"delete"},{"module":"audit","action":"view"}]'::jsonb, 'test');
  perform dsp.admin_set_permissions(a1, g2, '[{"module":"exports","action":"view"}]'::jsonb, 'test');

  -- ====== Amministratore ======
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  ok := true;
  begin
    insert into dsp.discord_channels (name, webhook_url, topics) values ('#zz-test', fake, '{results,standings}') returning id into ch;
    update dsp.discord_channels set topics = '{results}' where id = ch;
  exception when others then ok := false; r := r || ('        errore: ' || sqlerrm); end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 l''amministratore aggiunge e modifica un canale');
  ok := false;
  begin insert into dsp.discord_channels (name, webhook_url) values ('#zz-falso', 'https://esempio.it/api/webhooks/1/x'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 accetta solo indirizzi webhook di Discord');
  ok := false;
  begin insert into dsp.discord_channels (name, webhook_url, topics) values ('#zz-argomento', fake, '{pippo}'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 03 accetta solo i contenuti previsti');
  execute 'reset role';

  -- ====== Collaboratore che può pubblicare ======
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.discord_channels;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 04 il collaboratore non vede gli indirizzi dei canali');
  select count(*), max(l.topics) into n, t from dsp.discord_channel_list() l where l.id = ch;
  r := r || ((case when n = 1 and t = '{results}' then 'OK     ' else 'FALLITO' end) || ' 05 ...ma vede nome e contenuti del canale per pubblicare');
  update dsp.discord_channels set webhook_url = fake || 'X' where id = ch;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 06 il collaboratore non modifica i canali');
  ok := false;
  begin insert into dsp.discord_channels (name, webhook_url) values ('#zz-guest', fake); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 07 il collaboratore non aggiunge canali');
  select count(*) into n from dsp.audit_log
   where coalesce(old_value::text, '') || coalesce(new_value::text, '') like '%ZZ-TEST-SEGRETO%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 08 nel registro operazioni non compare l''indirizzo del canale');
  select count(*) into n from dsp.audit_log where table_name = 'discord_channels' and row_id = ch::text;
  r := r || ((case when n = 2 then 'OK     ' else 'FALLITO' end) || ' 09 il registro riporta le operazioni sul canale (' || n || ')');
  execute 'reset role';

  -- ====== Collaboratore che vede solo ======
  perform set_config('request.jwt.claims', json_build_object('sub', g2, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g2::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.discord_channel_list();
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 senza "Esportazioni → Crea" non vede canali in cui pubblicare');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST DISCORD (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
