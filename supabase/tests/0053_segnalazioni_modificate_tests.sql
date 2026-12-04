-- =====================================================================
-- TEST SEGNALAZIONI MODIFICATE NEL MODULO (migrazione 0053)
-- Da eseguire nel SQL Editor DOPO la migrazione 0053.
-- Crea dati finti e alla fine ANNULLA TUTTO: il risultato compare come "errore" voluto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  gm uuid; ch uuid; se uuid; ca uuid; ev uuid; rp uuid; v int;
begin
  insert into dsp.games (code, name) values ('zz-sm', 'ZZ Gioco SM') returning id into gm;
  insert into dsp.championships (game_id, name) values (gm, 'ZZ SM') returning id into ch;
  insert into dsp.seasons (championship_id, name, starts_on) values (ch, 'ZZ SM S1', date '2026-01-01') returning id into se;
  insert into dsp.categories (championship_id, code, name) values (ch, 'ZZS', 'Cat ZZS') returning id into ca;
  insert into dsp.events (season_id, category_id, title, starts_on, round_number) values (se, ca, 'ZZ SM1', date '2026-03-01', 1) returning id into ev;
  insert into dsp.incident_reports (event_id, external_id, source, import_key, lap) values (ev, 'ZZS:RP-0001', 'import', 'zz-k1', '3') returning id into rp;

  -- 1 colonna vuota all'importazione: la segnalazione è "intatta" (versione 1)
  r := r || ((case when (select form_version is null and version = 1 from dsp.incident_reports where id = rp) then 'OK     ' else 'FALLITO' end) || ' 1 form_version vuoto all''importazione');

  -- 2 aggiornamento dal modulo come lo fa la funzione: version sale a 2 e form_version la segue
  update dsp.incident_reports set lap = '4', import_key = 'zz-k2', form_version = 2 where id = rp and version = 1;
  select version into v from dsp.incident_reports where id = rp;
  r := r || ((case when v = 2 and (select form_version from dsp.incident_reports where id = rp) = 2 then 'OK     ' else 'FALLITO' end) || ' 2 versione e form_version allineate dopo l''aggiornamento dal modulo');

  -- 3 una modifica nell'app la rende "toccata": version diversa da form_version
  update dsp.incident_reports set notes = 'giudice' where id = rp;
  r := r || ((case when (select version <> coalesce(form_version, 1) from dsp.incident_reports where id = rp) then 'OK     ' else 'FALLITO' end) || ' 3 modifica nell''app riconosciuta');

  raise exception E'\n=== RISULTATO TEST SEGNALAZIONI MODIFICATE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
