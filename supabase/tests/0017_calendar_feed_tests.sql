-- =====================================================================
-- TEST CALENDARIO PER GOOGLE CALENDAR - da eseguire DOPO la migrazione 0017.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  k text; a1 uuid; g1 uuid := gen_random_uuid(); lm uuid;
  n int; ok boolean; d1 date; d2 date; t1 text;
begin
  select feed_key into k from dsp.calendar_feed where id = 1;

  ok := false;
  begin perform * from dsp.calendar_feed_events('codice-sbagliato-123', 'tutto'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 01 con un codice sbagliato il calendario non si apre');

  select count(*) into n from dsp.calendar_feed_events(k, 'f1') where summary like 'DSP F2%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 02 il calendario F1 non contiene le gare F2');
  select count(*) into n from dsp.calendar_feed_events(k, 'f1') where summary like 'DSP F1 · R%';
  r := r || ((case when n > 0 then 'OK     ' else 'FALLITO' end) || ' 03 il calendario F1 contiene le gare F1 (' || n || ')');
  select to_char(starts_at at time zone 'Europe/Rome', 'HH24:MI') into t1 from dsp.calendar_feed_events(k, 'f1') where summary like 'DSP F1 · R%' and starts_at is not null limit 1;
  r := r || ((case when t1 = '22:15' then 'OK     ' else 'FALLITO' end) || ' 04 orario delle gare in ora italiana (' || coalesce(t1, '?') || ')');

  insert into dsp.lmu_events (name, week_start) values ('ZZ Test 6h', date '2027-02-01') returning id into lm;  -- lunedì
  select day_from, day_to into d1, d2 from dsp.calendar_feed_events(k, 'lmu') where uid = 'lmu-' || lm || '@dsp-esport';
  r := r || ((case when d1 = date '2027-02-05' and d2 = date '2027-02-08' then 'OK     ' else 'FALLITO' end) || ' 05 special event senza orari: da venerdì a domenica');
  update dsp.lmu_events set race_day = date '2027-02-06' where id = lm;
  select day_from, day_to into d1, d2 from dsp.calendar_feed_events(k, 'lmu') where uid = 'lmu-' || lm || '@dsp-esport';
  r := r || ((case when d1 = date '2027-02-06' and d2 = date '2027-02-07' then 'OK     ' else 'FALLITO' end) || ' 06 con il giorno della gara: solo quel giorno');
  select count(*) into n from dsp.calendar_feed_events(k, 'lmu') where uid like 'ev-%';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 07 il calendario LMU non contiene le gare F1/F2');

  update dsp.calendar_feed set enabled = false where id = 1;
  ok := false;
  begin perform * from dsp.calendar_feed_events(k, 'tutto'); exception when others then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 08 calendari disattivati: non si aprono');
  update dsp.calendar_feed set enabled = true where id = 1;

  -- collaboratore con Calendario → Vedi
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  insert into auth.users (id, aud, role, email) values (g1, 'authenticated', 'authenticated', g1::text || '@test.local');
  update dsp.profiles set active = true where id = g1;
  perform dsp.admin_set_permissions(a1, g1, '[{"module":"calendar","action":"view"},{"module":"calendar","action":"update"}]'::jsonb, 'test');
  perform set_config('request.jwt.claims', json_build_object('sub', g1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', g1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.calendar_feed;
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 09 il collaboratore vede gli indirizzi da condividere');
  update dsp.calendar_feed set feed_key = 'aaaaaaaaaaaaaaaaaaaa' where id = 1;
  get diagnostics n = row_count;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 10 solo un amministratore cambia il codice');
  ok := false;
  begin perform * from dsp.calendar_feed_events(k, 'tutto'); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 11 il calendario lo prepara solo il server');
  execute 'reset role';

  raise exception E'\n=== RISULTATO TEST CALENDARIO (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
