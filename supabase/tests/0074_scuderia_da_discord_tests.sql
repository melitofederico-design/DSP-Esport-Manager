-- =====================================================================
-- TEST SCUDERIA INDICATA DA DISCORD (migrazione 0074)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  s uuid; ca uuid; ev uuid := gen_random_uuid(); t1 uuid; t2 uuid; d uuid := gen_random_uuid();
  msg text; got uuid;
begin
  select id into s from dsp.seasons order by created_at desc limit 1;
  select id into ca from dsp.categories order by code limit 1;
  select id into t1 from dsp.teams order by name limit 1;
  select id into t2 from dsp.teams order by name desc limit 1;
  insert into dsp.drivers (id, nickname, active) values (d, 'ZZ_SenzaScuderia', true);
  insert into dsp.entries (season_id, category_id, driver_id, role) values (s, ca, d, 'official');
  insert into dsp.events (id, season_id, category_id, kind, title, starts_on) values (ev, s, ca, 'race', 'ZZ Gara', current_date + 3);

  -- 1: iscrizione senza scuderia: la scelta del pilota viene salvata
  msg := dsp.discord_entry_set_team(ev, d, t1);
  select team_id into got from dsp.entries where driver_id = d and season_id = s and category_id = ca;
  r := r || ((case when msg is null and got = t1 then 'OK     ' else 'FALLITO' end) || ' 1 scuderia scelta salvata nell''iscrizione');

  -- 2: scuderia già indicata: non cambia
  msg := dsp.discord_entry_set_team(ev, d, t2);
  select team_id into got from dsp.entries where driver_id = d and season_id = s and category_id = ca;
  r := r || ((case when msg is not null and got = t1 then 'OK     ' else 'FALLITO' end) || ' 2 scuderia già assegnata: non si cambia da Discord');

  -- 3: la richiesta Discord ha la colonna della scuderia
  r := r || ((case when exists (select 1 from information_schema.columns where table_schema = 'dsp' and table_name = 'discord_link_requests' and column_name = 'typed_team_id') then 'OK     ' else 'FALLITO' end) || ' 3 richieste Discord con la scuderia indicata');

  -- 4: la funzione non è usabile da fuori (solo dal bot)
  r := r || ((case when not has_function_privilege('anon', 'dsp.discord_entry_set_team(uuid,uuid,uuid)', 'execute')
                     and not has_function_privilege('authenticated', 'dsp.discord_entry_set_team(uuid,uuid,uuid)', 'execute') then 'OK     ' else 'FALLITO' end) || ' 4 funzione riservata al bot');

  raise exception E'\n=== RISULTATO TEST SCUDERIA DA DISCORD (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
