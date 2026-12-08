-- =====================================================================
-- 0063 – Giri della gara vera compilati da soli anche per i circuiti nuovi
-- Elenco dei circuiti F1 di oggi e degli anni passati (anche quelli usati nei giochi precedenti).
-- Quando lo staff crea (o rinomina) un circuito senza "Giri della gara vera", l'app li cerca qui
-- per nome. Se il nome non è nell'elenco il campo resta vuoto (mai inventato) e si scrive a mano.
-- Un valore scritto dallo staff non viene mai cambiato. Si può rieseguire.
-- =====================================================================
create or replace function dsp.real_race_laps(p_name text)
returns integer language sql immutable set search_path = dsp, public as $$
  with n as (select ' ' || regexp_replace(lower(translate(coalesce(p_name, ''), 'ÀÁÂÃÄàáâãäÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '[^a-z0-9]+', ' ', 'g') || ' ' s)
  select v.laps from n, (values
    -- calendario attuale
    ('sakhir', 57), ('bahrain', 57), ('jeddah', 50), ('gedda', 50), ('melbourne', 58), ('albert park', 58), ('australia', 58),
    ('suzuka', 53), ('shanghai', 56), ('cina', 56), ('miami', 57), ('imola', 63), ('monaco', 78), ('montecarlo', 78),
    ('barcellona', 66), ('barcelona', 66), ('catalunya', 66), ('montreal', 70), ('canada', 70), ('spielberg', 71),
    ('red bull ring', 71), ('austria', 71), ('silverstone', 52), ('spa', 44), ('spa francorchamps', 44), ('belgio', 44),
    ('hungaroring', 70), ('budapest', 70), ('ungheria', 70), ('zandvoort', 72), ('olanda', 72), ('monza', 53),
    ('baku', 51), ('azerbaijan', 51), ('singapore', 62), ('marina bay', 62), ('austin', 56), ('cota', 56),
    ('citta del messico', 71), ('mexico city', 71), ('messico', 71), ('hermanos rodriguez', 71), ('sao paolo', 71),
    ('sao paulo', 71), ('interlagos', 71), ('brasile', 71), ('las vegas', 50), ('lusail', 57), ('losail', 57),
    ('doha', 57), ('qatar', 57), ('yas marina', 58), ('abu dhabi', 58), ('madrid', 57), ('madring', 57),
    -- circuiti degli anni passati
    ('paul ricard', 53), ('le castellet', 53), ('francia', 53), ('portimao', 66), ('portogallo', 66), ('algarve', 66),
    ('sochi', 53), ('russia', 53), ('istanbul', 58), ('turchia', 58), ('hockenheim', 67), ('nurburgring', 60),
    ('sepang', 56), ('malesia', 56), ('mugello', 59), ('toscana', 59), ('yeongam', 55), ('corea', 55),
    ('buddh', 60), ('india', 60), ('valencia', 57), ('magny cours', 70), ('indianapolis', 73), ('fuji', 67)
  ) v(key, laps)
  where n.s like '% ' || v.key || ' %'
  order by length(v.key) desc
  limit 1
$$;
revoke all on function dsp.real_race_laps(text) from public, anon;
grant execute on function dsp.real_race_laps(text) to authenticated;

create or replace function dsp.circuits_fill_race_laps()
returns trigger language plpgsql set search_path = dsp, public as $$
begin
  if new.race_laps is null then new.race_laps := dsp.real_race_laps(new.name); end if;
  return new;
end $$;
revoke all on function dsp.circuits_fill_race_laps() from public, anon;

drop trigger if exists circuits_fill_race_laps on dsp.circuits;
create trigger circuits_fill_race_laps before insert or update of name, race_laps on dsp.circuits
  for each row execute function dsp.circuits_fill_race_laps();

-- circuiti già presenti ancora senza giri (solo dove il campo è vuoto)
update dsp.circuits set race_laps = dsp.real_race_laps(name) where race_laps is null and dsp.real_race_laps(name) is not null;
