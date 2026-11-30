-- =====================================================================
-- TEST SICUREZZA FUNZIONI - da eseguire nel SQL Editor DOPO la migrazione 0039.
-- Controlla che le funzioni "da amministratore" non si possano chiamare
-- direttamente dall'app scavalcando la funzione server admin-users, e che
-- nessuna funzione resti aperta a tutti per dimenticanza (07 e 08 valgono
-- anche per le funzioni che verranno aggiunte in futuro).
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid(); ca1 uuid; ca2 uuid; adm_seen uuid;
  n int; ok boolean; t text;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select id into ca1 from dsp.categories order by sort_order limit 1;
  select id into ca2 from dsp.categories where id <> ca1 order by sort_order limit 1;

  -- giudice g1: vede Race Control, ma solo nella categoria ca1 (assegnata dall'amministratore)
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"race_control","action":"view"}]'::jsonb, 'test');
  perform dsp.admin_set_judge_categories(a1, g1, jsonb_build_array(ca1), 'test');

  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';

  -- 01 il giudice vede chi gli ha assegnato la categoria (è normale: è una sua riga)
  select granted_by into adm_seen from dsp.judge_categories where user_id = g1 limit 1;
  r := r || ((case when adm_seen = a1 then 'OK     ' else 'FALLITO' end) || ' 01 il giudice legge la propria assegnazione (e quindi l''id dell''amministratore)');

  -- 02 ...ma non può usarlo per togliersi il limite di categoria chiamando la funzione da amministratore
  ok := false;
  begin
    perform dsp.admin_set_judge_categories(adm_seen, g1, '[]'::jsonb, 'tentativo');
  exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 02 un collaboratore non può chiamare admin_set_judge_categories al posto dell''amministratore');
  execute 'reset role';
  select count(*) into n from dsp.judge_categories where user_id = g1 and category_id = ca1;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 03 il limite di categoria del giudice è rimasto');

  execute 'set local role authenticated';
  -- 04 né assegnarsi altre categorie
  ok := false;
  begin
    perform dsp.admin_set_judge_categories(adm_seen, g1, jsonb_build_array(ca1, ca2), 'tentativo');
  exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 04 un collaboratore non può assegnarsi altre categorie');
  -- 05 lo stesso vale per i permessi (era già protetto dalla 0001)
  ok := false;
  begin
    perform dsp.admin_set_permissions(adm_seen, g1, '[{"module":"penalties","action":"create"}]'::jsonb, 'tentativo');
  exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 05 un collaboratore non può darsi permessi con admin_set_permissions');
  execute 'reset role';

  -- 06 l'amministratore, tramite la funzione server (service_role), può ancora cambiare le categorie
  execute 'set local role service_role';
  perform dsp.admin_set_judge_categories(a1, g1, jsonb_build_array(ca2), 'test');
  execute 'reset role';
  select count(*) into n from dsp.judge_categories where user_id = g1;
  select count(*) filter (where category_id = ca2) into ok from dsp.judge_categories where user_id = g1;
  r := r || ((case when n = 1 and ok then 'OK     ' else 'FALLITO' end) || ' 06 la funzione server admin-users continua a funzionare');

  -- 07 controllo generale: nessuna funzione con privilegi elevati aperta a tutti (PUBLIC),
  --    tranne quelle dei trigger, che non si possono chiamare direttamente
  select string_agg(p.proname, ', ' order by p.proname) into t
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'dsp' and p.prosecdef and p.prorettype <> 'trigger'::regtype
     and (p.proacl is null or p.proacl::text ~ '(^\{|,)=X/');
  r := r || ((case when t is null then 'OK     ' else 'FALLITO' end) || ' 07 nessuna funzione con privilegi elevati è eseguibile da tutti' || coalesce(' (aperte: ' || t || ')', ''));

  -- 08 controllo generale: le funzioni che ricevono "chi agisce" come parametro (p_actor) sono solo per il server
  select string_agg(p.proname, ', ' order by p.proname) into t
    from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'dsp' and 'p_actor' = any (p.proargnames)
     and has_function_privilege('authenticated', p.oid, 'execute');
  r := r || ((case when t is null then 'OK     ' else 'FALLITO' end) || ' 08 le funzioni con p_actor non sono chiamabili dall''app' || coalesce(' (aperte: ' || t || ')', ''));

  raise exception E'\n=== RISULTATO TEST SICUREZZA FUNZIONI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
