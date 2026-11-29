-- =====================================================================
-- SOLO PER I TEST AUTOMATICI: sostituisce la migrazione 0004 (piloti e
-- iscrizioni con i nomi reali, che non è nel repository) con dati
-- INVENTATI, più un amministratore di prova. Così i test SQL trovano
-- un database simile a quello vero. NON va eseguito sul database vero.
-- =====================================================================
do $seed$
declare
  adm uuid := '00000000-0000-4000-a000-000000000001';
  se uuid; cat record; tm record; d uuid; i int := 0; k int;
begin
  -- amministratore di prova (il profilo lo crea il trigger su auth.users)
  insert into auth.users (id, aud, role, email) values (adm, 'authenticated', 'authenticated', 'admin@test.local');
  update dsp.profiles set role = 'admin', active = true where id = adm;

  select s.id into se from dsp.seasons s join dsp.championships c on c.id = s.championship_id
  where c.name = 'DSP F1 26' and s.name = 'Season 1';

  -- per ogni categoria (F1, F2): 2 piloti inventati per ognuno degli 11 team
  for cat in select id, code from dsp.categories order by sort_order loop
    for tm in select id from dsp.teams order by name loop
      for k in 1..2 loop
        i := i + 1;
        insert into dsp.drivers (nickname, platform, licence_points)
        values (format('ZZ_%s_Pilota%s', cat.code, lpad(i::text, 2, '0')), 'PC', 8) returning id into d;
        insert into dsp.entries (season_id, category_id, driver_id, team_id, race_number)
        values (se, cat.id, d, tm.id, i);
      end loop;
    end loop;
  end loop;

  insert into dsp.seed_log (name) values ('0004_f1_26_piloti');
end $seed$;
