-- =====================================================================
-- TEST RISULTATI MANCANTI, PUNTUALITÀ DEI GIUDICI, SEGNALAZIONI ANONIME (migrazione 0056)
-- Da eseguire nel SQL Editor DOPO la migrazione 0056.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; gm uuid; ch uuid; se uuid; ca uuid; ev1 uuid; ev2 uuid; ev3 uuid; ev4 uuid; h jsonb; ok boolean;
  today date := (now() at time zone 'Europe/Rome')::date;
  late0 int; late1 int;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);

  h := dsp.system_health();
  late0 := coalesce((h->'verdicts'->>'late')::int, 0);

  insert into dsp.games (code, name) values ('zz-sh', 'Gioco salute') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ SH') returning id into ch;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ SH S1', today - 60) returning id into se;
  insert into dsp.categories (championship_id, code, name, verdict_deadline_days) values (ch, 'ZZH', 'Cat ZZH', 3) returning id into ca;
  -- gara passata senza risultati, gara passata con risultato provvisorio, gara convalidata, gara futura
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ SH1', today - 10, 1) returning id into ev1;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ SH2', today - 5, 2) returning id into ev2;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ SH3', today - 2, 3) returning id into ev3;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ SH4', today + 5, 4) returning id into ev4;
  insert into dsp.sessions (event_id, kind) values (ev2, 'race');
  insert into dsp.sessions (event_id, kind, status) values (ev3, 'race', 'official');
  -- segnalazioni: una vecchia oltre la scadenza, una recente entro la scadenza, una vecchia già decisa
  insert into dsp.incident_reports (event_id, lap) values (ev1, '1'), (ev3, '2');
  insert into dsp.incident_reports (event_id, lap, status) values (ev2, '3', 'decided');

  h := dsp.system_health();

  -- 1 gara senza risultati segnalata come mancante
  select exists (select 1 from jsonb_array_elements(h->'results') x where x->>'event_id' = ev1::text and (x->>'missing')::boolean) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 gara passata senza risultati segnalata');
  -- 2 gara con risultato provvisorio segnalata come da convalidare
  select exists (select 1 from jsonb_array_elements(h->'results') x where x->>'event_id' = ev2::text and (x->>'provisional')::boolean and not (x->>'missing')::boolean) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 2 risultato non convalidato segnalato');
  -- 3 gara convalidata e gara futura non compaiono
  select not exists (select 1 from jsonb_array_elements(h->'results') x where x->>'event_id' in (ev3::text, ev4::text)) into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 gare convalidate e future escluse');
  -- 4 una sola segnalazione in ritardo in più (quella vecchia ancora aperta)
  late1 := (h->'verdicts'->>'late')::int;
  r := r || ((case when late1 = late0 + 1 then 'OK     ' else 'FALLITO' end) || ' 4 segnalazione aperta oltre la scadenza contata (' || late0 || ' -> ' || late1 || ')');
  -- 5 l'area pilota non restituisce più il nome di chi ha segnalato
  select position('''reporter''' in pg_get_functiondef('dsp.pilota_reports()'::regprocedure)) = 0 into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 pilota_reports senza il nome del segnalatore');
  -- 6 permessi invariati
  select not has_function_privilege('anon', 'dsp.system_health()', 'execute') and not has_function_privilege('anon', 'dsp.pilota_reports()', 'execute') into ok;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 6 funzioni chiuse agli anonimi');

  raise exception E'\n=== RISULTATO TEST SALUTE: RISULTATI E GIUDICI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
