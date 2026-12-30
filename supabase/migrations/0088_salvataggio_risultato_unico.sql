-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0088 - SALVATAGGIO DEL RISULTATO IN UN COLPO SOLO
--
-- Prima l'app salvava un risultato con tante richieste separate (dati della gara, righe tolte, una richiesta per pilota):
-- se la rete cadeva a metà, il risultato restava salvato in parte. Ora è una sola operazione: o riesce tutta o niente.
-- - Valgono i permessi di chi salva (security invoker: stesse regole di prima sulle righe).
-- - Ogni pilota conserva la sua riga: scambiare due piloti non dà più errore e le penalità restano al loro pilota.
-- Rifiniture di sicurezza: percorso di ricerca fisso su tre funzioni; stato Twitch visibile solo agli account attivi.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

create or replace function dsp.save_result(p_session uuid, p_version bigint, p_meta jsonb, p_rows jsonb)
returns bigint
language plpgsql security invoker set search_path = dsp, public as $$
declare
  v_version bigint; v_rows jsonb; n integer; m dsp.sessions := jsonb_populate_record(null::dsp.sessions, coalesce(p_meta, '{}'));
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Righe del risultato mancanti'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x group by x->>'driver_id' having count(*) > 1) then
    raise exception 'Lo stesso pilota compare due volte nel risultato.';
  end if;

  update sessions s set
    pole_driver_id = m.pole_driver_id, pole_time = m.pole_time, fastest_lap_driver_id = m.fastest_lap_driver_id,
    fastest_lap_time = m.fastest_lap_time, driver_of_the_race_id = m.driver_of_the_race_id, winner_time = m.winner_time,
    notes = m.notes, total_laps = m.total_laps
  where s.id = p_session and s.version = p_version
  returning s.version into v_version;
  if v_version is null then raise exception 'Il risultato è stato modificato da un altro utente: ricarica la pagina.'; end if;

  -- riga di ogni pilota: quella che ha già in questa gara; altrimenti la riga corretta a mano (pilota sbagliato -> giusto)
  select coalesce(jsonb_agg(x || jsonb_build_object('id', coalesce(
           (select r.id from results r where r.session_id = p_session and r.driver_id = (x->>'driver_id')::uuid),
           (select r.id from results r where r.session_id = p_session and r.id = nullif(x->>'id', '')::uuid
              and not exists (select 1 from jsonb_array_elements(p_rows) y where (y->>'driver_id')::uuid = r.driver_id))))), '[]')
    into v_rows from jsonb_array_elements(p_rows) x;

  delete from results r where r.session_id = p_session
    and not exists (select 1 from jsonb_array_elements(v_rows) x where (x->>'id')::uuid = r.id);

  update results r set
    finish_order = d.finish_order, driver_id = d.driver_id, team_id = d.team_id, role = d.role, status = d.status, gap_ms = d.gap_ms,
    laps_behind = d.laps_behind, gap_text = d.gap_text, grid = d.grid, pits = d.pits, game_penalty = d.game_penalty,
    png_points = d.png_points, notes = d.notes, laps_done = d.laps_done
  from jsonb_array_elements(v_rows) x, jsonb_populate_record(null::dsp.results, x) d
  where r.session_id = p_session and r.id = d.id;

  insert into results (session_id, finish_order, driver_id, team_id, role, status, gap_ms, laps_behind, gap_text, grid, pits,
                       game_penalty, png_points, notes, laps_done)
  select p_session, d.finish_order, d.driver_id, d.team_id, d.role, d.status, d.gap_ms, d.laps_behind, d.gap_text, d.grid, d.pits,
         d.game_penalty, d.png_points, d.notes, d.laps_done
  from jsonb_array_elements(v_rows) x, jsonb_populate_record(null::dsp.results, x) d where d.id is null;

  -- controllo finale: se i permessi hanno fermato qualche riga, si annulla tutto
  select count(*) into n from results r where r.session_id = p_session
    and exists (select 1 from jsonb_array_elements(p_rows) x where (x->>'driver_id')::uuid = r.driver_id and (x->>'finish_order')::integer = r.finish_order);
  if n <> jsonb_array_length(p_rows) or n <> (select count(*) from results r where r.session_id = p_session) then
    raise exception 'Risultato non salvato: non hai il permesso di modificare tutte le righe.';
  end if;
  return v_version;
end $$;
revoke all on function dsp.save_result(uuid, bigint, jsonb, jsonb) from public, anon;
grant execute on function dsp.save_result(uuid, bigint, jsonb, jsonb) to authenticated;

-- percorso di ricerca fisso (avviso di sicurezza di Supabase)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'dsp' and p.proname in ('result_laps', 'auto_laps', 'push_kinds') loop
    execute format('alter function %s set search_path = dsp, public', f.sig);
  end loop;
end $$;

-- lo stesso controllo, calcolato una volta sola per lettura invece che per ogni riga
alter policy push_devices_select on dsp.push_devices using (user_id = (select auth.uid()));
alter policy push_devices_delete on dsp.push_devices using (user_id = (select auth.uid()));
alter policy push_preferences_select on dsp.push_preferences using (user_id = (select auth.uid()));

-- un account in attesa di approvazione non deve vedere nulla
alter policy twitch_settings_select on dsp.twitch_settings using (dsp.is_active_user());
alter policy twitch_status_select on dsp.twitch_status using (dsp.is_active_user());
