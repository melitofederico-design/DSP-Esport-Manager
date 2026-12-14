-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0076 - GIOCO DEI PILOTI DA RISULTATI E HALL OF FAME
-- (richiesta DSP del 14/12/2026) Il gioco di un pilota si aggiungeva da solo solo con
-- l'iscrizione a una stagione o Le Mans Ultimate (0015). Ora anche:
-- * quando il pilota entra nei risultati di una sessione: il gioco del campionato della gara;
-- * quando viene collegato alla Hall of Fame (titoli o vittorie): F1 (la Hall of Fame è F1-F6).
-- Si aggiunge soltanto, non si toglie mai nulla. Si può rieseguire.
-- =====================================================================

create or replace function dsp.results_add_game() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.driver_id is not null then
    perform dsp.driver_add_game(new.driver_id, (
      select g.code from dsp.sessions s join dsp.events e on e.id = s.event_id
        join dsp.seasons se on se.id = e.season_id join dsp.championships c on c.id = se.championship_id
        join dsp.games g on g.id = c.game_id
      where s.id = new.session_id));
  end if;
  return new;
end $$;
revoke all on function dsp.results_add_game() from public, anon, authenticated;
drop trigger if exists results_add_game on dsp.results;
create trigger results_add_game after insert or update of driver_id on dsp.results for each row execute function dsp.results_add_game();

create or replace function dsp.hof_wins_add_game() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.driver_id is not null then perform dsp.driver_add_game(new.driver_id, 'f1'); end if;
  return new;
end $$;
revoke all on function dsp.hof_wins_add_game() from public, anon, authenticated;
drop trigger if exists hof_wins_add_game on dsp.hof_wins;
create trigger hof_wins_add_game after insert or update of driver_id on dsp.hof_wins for each row execute function dsp.hof_wins_add_game();

create or replace function dsp.hof_titles_add_game() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid;
begin
  foreach d in array coalesce(new.driver_ids, '{}') loop
    if d is not null then perform dsp.driver_add_game(d, 'f1'); end if;
  end loop;
  return new;
end $$;
revoke all on function dsp.hof_titles_add_game() from public, anon, authenticated;
drop trigger if exists hof_titles_add_game on dsp.hof_titles;
create trigger hof_titles_add_game after insert or update of driver_ids on dsp.hof_titles for each row execute function dsp.hof_titles_add_game();

-- Piloti già presenti (approvato dal proprietario il 14/12/2026): si aggiunge il gioco mancante
select dsp.driver_add_game(x.driver_id, x.code) from (
  select distinct r.driver_id, g.code from dsp.results r join dsp.sessions s on s.id = r.session_id
    join dsp.events e on e.id = s.event_id join dsp.seasons se on se.id = e.season_id
    join dsp.championships c on c.id = se.championship_id join dsp.games g on g.id = c.game_id
  where r.driver_id is not null
  union
  select distinct w.driver_id, 'f1' from dsp.hof_wins w where w.driver_id is not null
  union
  select distinct d, 'f1' from dsp.hof_titles t, unnest(t.driver_ids) d where d is not null
) x;
