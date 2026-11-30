-- =====================================================================
-- TEST PULIZIA E VELOCITÀ DEL DATABASE (migrazione 0043)
-- Da eseguire nel SQL Editor DOPO la migrazione 0043.
-- Alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); n int; ok boolean; t text;
begin
  -- 01 nessuna funzione dei trigger è richiamabile dall'app o senza accesso
  select string_agg(p.proname, ', ' order by p.proname) into t
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'dsp' and p.prorettype = 'trigger'::regtype
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  r := r || ((case when t is null then 'OK     ' else 'FALLITO' end) || ' 01 funzioni dei trigger chiuse' || coalesce(' (aperte: ' || t || ')', ''));

  -- 02 ogni collegamento tra tabelle ha il suo indice
  select string_agg(c.conname, ', ') into t
    from pg_constraint c join pg_class tb on tb.oid = c.conrelid join pg_namespace s on s.oid = tb.relnamespace
   where c.contype = 'f' and s.nspname = 'dsp'
     and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
                      and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey);
  r := r || ((case when t is null then 'OK     ' else 'FALLITO' end) || ' 02 indici su tutti i collegamenti' || coalesce(' (mancano: ' || t || ')', ''));

  -- 03 search_path fisso sulle funzioni segnalate
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'dsp' and p.proname in ('audit_immutable', 'touch_row', 'enforce_admin_rules', 'version_key')
     and p.proconfig is null;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 03 search_path fisso');
  r := r || ((case when dsp.version_key('0.35.12') = array[0, 35, 12] then 'OK     ' else 'FALLITO' end) || ' 04 version_key funziona ancora');

  -- 05 i trigger funzionano ancora per chi usa l'app (touch_row aggiorna la versione della riga)
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  ok := true;
  begin perform dsp.set_my_language('en'); exception when others then ok := false; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 salvare dall''app fa scattare i trigger senza errori');

  -- 06-07 regole di accesso: si vede il proprio profilo, non quello degli altri
  select count(*) into n from dsp.profiles where id = g1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 06 un collaboratore vede il proprio profilo');
  select count(*) into n from dsp.profiles where id = a1;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 un collaboratore non vede il profilo degli altri');
  execute 'reset role';

  -- 08 l'amministratore vede ancora tutti i profili
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.profiles where id = g1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 08 l''amministratore vede tutti i profili');
  execute 'reset role';

  -- 09 il vecchio schema public è vuoto
  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind in ('r', 'v', 'm');
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 09 nessuna tabella vecchia nello schema public');

  raise exception E'\n=== RISULTATO TEST PULIZIA DATABASE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
