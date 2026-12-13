-- =====================================================================
-- TEST PATENTE SECONDO IL REGOLAMENTO (migrazione 0068)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid(); s1 uuid; b integer; z integer; n integer; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;
  select id into s1 from dsp.seasons order by created_at limit 1;
  insert into dsp.drivers (id, nickname) values (d1, 'ZZ_Nuovo'), (d2, 'ZZ_Veterano');

  -- 1: nuovo pilota senza apertura, -1 punto: 4 (prima risultava azzerato)
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason) values (d1, s1, -1, 'manual', 'prova');
  select balance, resets into b, z from dsp.licence_state(d1);
  r := r || ((case when b = 4 and z = 0 then 'OK     ' else 'FALLITO' end) || ' 1 nuovo pilota parte da 5: -1 -> 4 (letto ' || coalesce(b::text, '-') || ')');

  -- 2: con apertura vale l'apertura
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason, created_at) values (d2, s1, 7, 'opening', 'prova', now() - interval '1 day');
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason) values (d2, s1, -2, 'manual', 'prova');
  select balance into b from dsp.licence_state(d2);
  r := r || ((case when b = 5 then 'OK     ' else 'FALLITO' end) || ' 2 con apertura 7, -2 -> 5');

  -- 3: azzeramento -> si riparte da 3 (Tabella penalità 1.3, migrazione 0072)
  insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason) values (d2, s1, -6, 'manual', 'prova');
  select balance, resets into b, z from dsp.licence_state(d2);
  -- prima della 0072 si ripartiva da 2, dopo da 3 (il test gira sia subito dopo la 0068 sia alla fine)
  ok := z = 1 and b = case when position('b := 3' in pg_get_functiondef('dsp.licence_state(uuid)'::regprocedure)) > 0 then 3 else 2 end;
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 patente azzerata: riparte da ' || b);

  -- 4-6: ricarica (solo amministratori, anteprima senza effetti, una volta sola)
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  select count(*) into n from dsp.licence_recharge(s1);
  execute 'reset role';
  select count(*) into n from dsp.licence_movements where kind = 'recharge' and season_id = s1;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 4 anteprima della ricarica: non cambia niente');
  execute 'set local role authenticated';
  perform * from dsp.licence_recharge(s1, true);
  perform * from dsp.licence_recharge(s1, true);
  execute 'reset role';
  select count(*) into n from (select driver_id from dsp.licence_movements where kind = 'recharge' and season_id = s1 group by driver_id having count(*) > 1) x;
  ok := n = 0 and exists (select 1 from dsp.licence_movements where kind = 'recharge' and season_id = s1)
        or not exists (select 1 from dsp.results);
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 ricarica applicata una volta sola per pilota');
  select count(*) into n from dsp.drivers d join dsp.licence_movements m on m.driver_id = d.id and m.kind = 'recharge' and m.season_id = s1
   where d.licence_points > 8;
  r := r || ((case when n = 0 then 'OK     ' else 'FALLITO' end) || ' 6 mai oltre 8 punti');

  begin
    execute 'set local role anon';
    perform * from dsp.licence_recharge(s1);
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  execute 'reset role';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 7 dall''esterno non si lancia');

  raise exception E'\n=== RISULTATO TEST PATENTE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
