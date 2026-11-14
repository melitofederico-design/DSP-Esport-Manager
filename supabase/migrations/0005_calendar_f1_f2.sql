-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0005 - CALENDARIO SEPARATO F1 / F2
-- Indicazione DSP: la F1 corre solo il LUNEDÌ, la F2 solo il MERCOLEDÌ,
-- nelle stesse settimane del calendario ufficiale.
--  * Le 10 gare "comuni" di Season 1 diventano gare della categoria F1 (lunedì).
--  * Per la F2 vengono create le stesse 10 gare, due giorni dopo (mercoledì).
--  * Test, pause e show restano comuni a tutte le categorie.
-- Viene eseguita UNA SOLA VOLTA. Se trova qualcosa di diverso dal previsto
-- si ferma senza salvare nulla. Tutto resta modificabile dall'app.
-- =====================================================================
do $seed$
declare
  v_season uuid; v_champ uuid; v_f1 uuid; v_f2 uuid; n int;
begin
  if exists (select 1 from dsp.seed_log where name = '0005_calendario_f1_f2') then
    raise notice 'Dati 0005 già caricati: non faccio nulla.';
    return;
  end if;

  select se.id, ch.id into v_season, v_champ
  from dsp.seasons se join dsp.championships ch on ch.id = se.championship_id
  where ch.name = 'DSP F1 26' and se.name = 'Season 1';
  select id into v_f1 from dsp.categories where championship_id = v_champ and code = 'F1';
  select id into v_f2 from dsp.categories where championship_id = v_champ and code = 'F2';
  if v_season is null or v_f1 is null or v_f2 is null then
    raise exception 'Non trovo la stagione "DSP F1 26 - Season 1" o le categorie F1/F2: nessun dato modificato';
  end if;

  -- F2: stesse gare, due giorni dopo (mercoledì)
  insert into dsp.events (season_id, category_id, round_number, kind, has_sprint, title, circuit_id,
                          starts_on, start_time, status, notes)
  select e.season_id, v_f2, e.round_number, e.kind, e.has_sprint, e.title, e.circuit_id,
         e.starts_on + 2, e.start_time, e.status, e.notes
  from dsp.events e
  where e.season_id = v_season and e.kind = 'race' and e.category_id is null;
  get diagnostics n = row_count;
  if n <> 10 then
    raise exception 'Mi aspettavo 10 gare comuni da sdoppiare, ne ho trovate %: nessun dato modificato', n;
  end if;

  -- F1: le gare comuni diventano gare F1 (lunedì)
  update dsp.events set category_id = v_f1
  where season_id = v_season and kind = 'race' and category_id is null;

  -- Controllo dei giorni della settimana (1 = lunedì, 3 = mercoledì)
  if exists (select 1 from dsp.events where season_id = v_season and kind = 'race'
             and ((category_id = v_f1 and extract(isodow from starts_on) <> 1)
               or (category_id = v_f2 and extract(isodow from starts_on) <> 3))) then
    raise exception 'Qualche gara non cade di lunedì (F1) o mercoledì (F2): nessun dato modificato';
  end if;

  insert into dsp.seed_log (name) values ('0005_calendario_f1_f2');
end $seed$;

-- Riepilogo da controllare a colpo d'occhio
select c.code as categoria, e.round_number as round, e.title as gara,
       to_char(e.starts_on, 'DD/MM/YYYY') as data,
       case extract(isodow from e.starts_on) when 1 then 'lunedì' when 3 then 'mercoledì' else 'ALTRO GIORNO' end as giorno,
       to_char(e.start_time, 'HH24:MI') as ora, e.status as stato
from dsp.events e join dsp.categories c on c.id = e.category_id
where e.kind = 'race'
order by e.starts_on;
