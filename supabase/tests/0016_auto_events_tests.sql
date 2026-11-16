-- =====================================================================
-- TEST EVENTI CHE SI AGGIORNANO DA SOLI - da eseguire DOPO la migrazione 0016.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; g1 uuid := gen_random_uuid();
  e1 uuid; e2 uuid; res jsonb; n int; ok boolean; v text; st text; f1ev uuid; sess uuid;
  url text := 'https://lemansultimate.com/special-events-calendar-test/';
begin
  -- 01 evento nuovo dalla pagina ufficiale
  res := dsp.lmu_import('[{"name":"6 Hours TEST","track":null,"duration_hours":6,"week_start":"2027-01-11","classes":["Hypercar","LMGT3"]}]'::jsonb, url);
  select id into e1 from dsp.lmu_events where name = '6 Hours TEST';
  r := r || ((case when e1 is not null and (res->>'nuovi')::int = 1 then 'OK     ' else 'FALLITO' end) || ' 01 un evento nuovo della pagina ufficiale viene aggiunto');
  -- 02 reimportato uguale: niente doppioni
  res := dsp.lmu_import('[{"name":"6 Hours TEST","track":null,"duration_hours":6,"week_start":"2027-01-11","classes":["Hypercar","LMGT3"]}]'::jsonb, url);
  select count(*) into n from dsp.lmu_events where week_start = '2027-01-11';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 02 rileggere la pagina non crea doppioni');
  -- 03 "TBA" che diventa un circuito: aggiornato (stessa settimana e durata)
  res := dsp.lmu_import('[{"name":"6 Hours Spa","track":"Spa","duration_hours":6,"week_start":"2027-01-11","classes":["Hypercar","LMGT3"]}]'::jsonb, url);
  select name into v from dsp.lmu_events where id = e1;
  r := r || ((case when v = '6 Hours Spa' then 'OK     ' else 'FALLITO' end) || ' 03 un evento cambiato sulla pagina ufficiale si aggiorna');
  -- 04 modificato dallo staff: non viene più toccato
  update dsp.lmu_events set track = 'Spa-Francorchamps' where id = e1;
  res := dsp.lmu_import('[{"name":"6 Hours Spa","track":"Spa","duration_hours":6,"week_start":"2027-01-11","classes":["Hypercar","WEC LMP2","LMGT3"]}]'::jsonb, url);
  select track into v from dsp.lmu_events where id = e1;
  r := r || ((case when v = 'Spa-Francorchamps' then 'OK     ' else 'FALLITO' end) || ' 04 le modifiche dello staff non vengono sovrascritte');
  -- 05 eliminato dallo staff: non torna
  delete from dsp.lmu_events where id = e1;
  res := dsp.lmu_import('[{"name":"6 Hours Spa","track":"Spa","duration_hours":6,"week_start":"2027-01-11","classes":["Hypercar","LMGT3"]}]'::jsonb, url);
  select count(*) into n from dsp.lmu_events where week_start = '2027-01-11';
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 05 un evento eliminato dallo staff non viene reinserito');

  -- 06 fine settimana: "Disputato" da solo
  insert into dsp.lmu_events (name, week_start) values ('ZZ passato', ((now() at time zone 'Europe/Rome')::date - 10)) returning id into e2;
  perform dsp.lmu_auto_complete();
  select status into st from dsp.lmu_events where id = e2;
  r := r || ((case when st = 'completed' then 'OK     ' else 'FALLITO' end) || ' 06 un evento con la settimana finita diventa Disputato');
  -- 07 lo staff lo rimette in programma: resta così
  update dsp.lmu_events set status = 'scheduled' where id = e2;
  perform dsp.lmu_auto_complete();
  select status into st from dsp.lmu_events where id = e2;
  r := r || ((case when st = 'scheduled' then 'OK     ' else 'FALLITO' end) || ' 07 se lo staff lo rimette In programma, resta così');
  -- 08 evento della settimana in corso: non si chiude
  -- lunedì della settimana in corso: finisce domenica prossima
  insert into dsp.lmu_events (name, week_start) values ('ZZ in corso', date_trunc('week', (now() at time zone 'Europe/Rome'))::date) returning id into e2;
  perform dsp.lmu_auto_complete();
  select status into st from dsp.lmu_events where id = e2;
  r := r || ((case when st = 'scheduled' then 'OK     ' else 'FALLITO' end) || ' 08 l''evento della settimana in corso resta In programma');

  -- 09 F1: risultato della Gara ufficiale → gara Disputata
  select e.id into f1ev from dsp.events e where e.kind = 'race' and e.status = 'scheduled' and e.category_id is not null order by e.starts_on limit 1;
  insert into dsp.sessions (event_id, kind, status) values (f1ev, 'race', 'provisional') returning id into sess;
  update dsp.sessions set status = 'official' where id = sess;
  select status into st from dsp.events where id = f1ev;
  r := r || ((case when st = 'completed' then 'OK     ' else 'FALLITO' end) || ' 09 F1: con il risultato ufficiale della Gara la gara diventa Disputata');

  -- 10 dall'app non si richiamano le funzioni interne
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin perform dsp.lmu_import('[]'::jsonb, url); exception when insufficient_privilege then ok := true; end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 10 l''importazione la fa solo il server');
  execute 'reset role';

  select count(*) into n from cron.job where jobname = 'dsp-lmu';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 11 controllo automatico giornaliero attivo');

  raise exception E'\n=== RISULTATO TEST EVENTI AUTOMATICI (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
