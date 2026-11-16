-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0015 - GIOCHI DEI PILOTI
-- * Ogni pilota ha i giochi a cui partecipa (F1, Le Mans Ultimate o entrambi).
--   L'anagrafica resta una sola: un pilota che fa entrambi è un'unica scheda.
-- * Si decide a mano dalla scheda del pilota. In più, in automatico:
--   - iscrivendolo a una stagione F1 gli si aggiunge F1;
--   - segnando una presenza o un equipaggio LMU gli si aggiunge Le Mans Ultimate.
--   (si aggiunge e basta: non si toglie mai nulla da solo)
-- * I piloti già presenti vengono dalla F1: partono con F1.
-- Si può rieseguire.
-- =====================================================================
alter table dsp.drivers add column if not exists games text[] not null default '{}';

-- Solo codici di giochi esistenti (f1, lmu, ...)
create or replace function dsp.drivers_check_games() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  new.games := array(select distinct g from unnest(coalesce(new.games, '{}')) g order by g);
  if exists (select 1 from unnest(new.games) g where not exists (select 1 from dsp.games x where x.code = g)) then
    raise exception 'Gioco sconosciuto nella scheda del pilota';
  end if;
  return new;
end $$;
drop trigger if exists drivers_check_games on dsp.drivers;
create trigger drivers_check_games before insert or update of games on dsp.drivers for each row execute function dsp.drivers_check_games();

-- Aggiunge un gioco a un pilota (senza togliere gli altri)
create or replace function dsp.driver_add_game(p_driver uuid, p_game text) returns void
language sql security definer set search_path = dsp, public as $$
  update dsp.drivers set games = array_append(games, p_game)
   where id = p_driver and p_game is not null and not (p_game = any(games));
$$;
revoke all on function dsp.driver_add_game(uuid, text) from public, anon, authenticated;

-- Iscrizione a una stagione: il gioco del campionato
create or replace function dsp.entries_add_game() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.driver_id is not null then
    perform dsp.driver_add_game(new.driver_id, (
      select g.code from dsp.seasons s join dsp.championships c on c.id = s.championship_id join dsp.games g on g.id = c.game_id
      where s.id = new.season_id));
  end if;
  return new;
end $$;
drop trigger if exists entries_add_game on dsp.entries;
create trigger entries_add_game after insert or update of driver_id on dsp.entries for each row execute function dsp.entries_add_game();

-- Presenze ed equipaggi LMU
create or replace function dsp.lmu_add_game() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  perform dsp.driver_add_game(new.driver_id, 'lmu');
  return new;
end $$;
drop trigger if exists lmu_attendance_add_game on dsp.lmu_attendance;
create trigger lmu_attendance_add_game after insert or update of driver_id on dsp.lmu_attendance for each row execute function dsp.lmu_add_game();
drop trigger if exists lmu_crew_members_add_game on dsp.lmu_crew_members;
create trigger lmu_crew_members_add_game after insert or update of driver_id on dsp.lmu_crew_members for each row execute function dsp.lmu_add_game();

-- Elenco piloti per Le Mans Ultimate: tutti gli attivi, con l'indicazione di chi gioca a LMU
drop function if exists dsp.lmu_driver_list();
create function dsp.lmu_driver_list()
returns table (id uuid, nickname text, plays_lmu boolean)
language sql stable security definer set search_path = dsp, public as $$
  select d.id, d.nickname, 'lmu' = any(d.games) from dsp.drivers d
  where d.active and dsp.has_permission('endurance', 'view')
  order by lower(d.nickname)
$$;
revoke all on function dsp.lmu_driver_list() from public, anon;
grant execute on function dsp.lmu_driver_list() to authenticated;

-- I piloti già presenti vengono dalla F1 (una sola volta)
do $$
begin
  if not exists (select 1 from dsp.seed_log where name = '0015_driver_games') then
    update dsp.drivers set games = array['f1'] where games = '{}';
    -- chi ha già presenze o equipaggi LMU
    update dsp.drivers d set games = array_append(d.games, 'lmu')
     where not ('lmu' = any(d.games))
       and (exists (select 1 from dsp.lmu_attendance a where a.driver_id = d.id)
         or exists (select 1 from dsp.lmu_crew_members m where m.driver_id = d.id));
    insert into dsp.seed_log (name) values ('0015_driver_games');
  end if;
end $$;

select count(*) filter (where 'f1' = any(games)) as piloti_f1,
       count(*) filter (where 'lmu' = any(games)) as piloti_lmu,
       count(*) as totale
from dsp.drivers;
