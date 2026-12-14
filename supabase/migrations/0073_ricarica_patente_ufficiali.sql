-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0073 - RICARICA DELLA PATENTE SOLO AI PILOTI UFFICIALI DELLA SEASON PRECEDENTE
--
-- Correzione del proprietario (13/12/2026) alla 0072: all'inizio di ogni nuova Season riceve +1 punto patente
-- (massimo 8) SOLO chi ha partecipato come pilota ufficiale alla Season precedente.
-- "Pilota ufficiale della Season precedente" = iscrizione con ruolo "official" in quella stagione, ancora attiva
-- oppure con almeno un risultato in gara (non DNP) se poi è uscito. Wild card e sostituti: niente ricarica.
-- Resta della 0072: a 0 punti si salta un GP e si riparte da 3.
-- La ricarica si registra sulla stagione che inizia, una volta sola per pilota. Nessun dato esistente cambia
-- (al 13/12/2026 nessuna ricarica era stata fatta). Si può rieseguire.
-- =====================================================================

create or replace function dsp.licence_recharge_run(p_season uuid, p_apply boolean)
returns table (driver_id uuid, nickname text, before_points integer, after_points integer, already boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare r record; v_name text; v_created timestamptz; v_prev uuid; v_prev_name text;
begin
  select name, created_at into v_name, v_created from dsp.seasons where id = p_season;
  if v_name is null then raise exception 'Stagione non trovata'; end if;
  select s.id, s.name into v_prev, v_prev_name from dsp.seasons s
   where s.id <> p_season and s.created_at < v_created order by s.created_at desc limit 1;
  if v_prev is null then return; end if;          -- nessuna Season precedente: niente ricarica
  for r in
    select distinct d.id, d.nickname
    from dsp.entries e
    join dsp.drivers d on d.id = e.driver_id
    where e.season_id = v_prev and e.role = 'official' and e.driver_id is not null
      and (e.status = 'active' or exists (
            select 1 from dsp.results res join dsp.sessions se on se.id = res.session_id
            join dsp.events ev on ev.id = se.event_id
            where ev.season_id = v_prev and res.driver_id = e.driver_id and res.status <> 'dnp'))
    order by d.nickname
  loop
    driver_id := r.id; nickname := r.nickname;
    select ls.balance into before_points from dsp.licence_state(r.id) ls;
    before_points := coalesce(before_points, 5);
    already := exists (select 1 from dsp.licence_movements m where m.driver_id = r.id and m.season_id = p_season and m.kind = 'recharge');
    after_points := case when already then before_points else least(8, before_points + 1) end;
    if p_apply and not already then
      insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason)
      values (r.id, p_season, 1, 'recharge', 'Ricarica +1 di inizio ' || v_name || ': pilota ufficiale in ' || v_prev_name || ' (Tabella penalità 1.3)');
    end if;
    return next;
  end loop;
end $$;
revoke all on function dsp.licence_recharge_run(uuid, boolean) from public, anon, authenticated;
grant execute on function dsp.licence_recharge_run(uuid, boolean) to service_role;

comment on function dsp.licence_recharge(uuid, boolean) is
  'Anteprima (o, con p_apply, esecuzione) della ricarica +1 di inizio stagione per i piloti ufficiali della Season precedente: p_season è la stagione che inizia.';
