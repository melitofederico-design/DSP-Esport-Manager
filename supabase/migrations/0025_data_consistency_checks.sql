-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0025 - CONTROLLI DI COERENZA DATI
--
-- Richiesta DSP (19/11/2026, tra i consigli di Claude accettati il 19/11/2026):
-- una pagina che ricalcola in automatico somme e totali e segnala da sola
-- discrepanze come il caso McLaren (titoli albo d'oro) o Ferrari F2 (punti
-- costruttori), invece di scoprirle leggendo a mano.
--
-- Questa prima versione copre solo quello che si può controllare in modo
-- sicuro e automatico dai dati già nel database (nessuna supposizione su
-- numeri "dichiarati" da DSP che non sono salvati da nessuna parte):
-- 1) Punti di un risultato: calcolati dal regolamento vs quelli stampati
--    nel PNG al momento del caricamento (colonna results.png_points, già
--    presente dalla v0.6 "solo per controllo", non ancora usata finora).
--    Confrontati solo se nessun giudice ha ancora corretto quel risultato
--    (altrimenti è normale che siano diversi).
-- 2) Patente: valore mostrato in anagrafica (drivers.licence_points,
--    aggiornato da un trigger) vs valore ricalcolato da zero dai movimenti
--    (dsp.licence_state) — segnala un eventuale disallineamento.
-- 3) Titoli albo d'oro ancora segnati "da verificare" (dsp.hof_titles).
-- 4) Titoli albo d'oro collegati a un pilota che non esiste più in anagrafica
--    (driver_ids è un array senza vincolo di integrità referenziale).
-- =====================================================================

create or replace function dsp.data_consistency_checks()
returns table (check_key text, severity text, detail text)
language sql stable security definer set search_path = dsp, public as $$
  with pts as (
    select ca.code as category_code, ev.round_number, ev.title as event_title, se.kind as session_kind,
           d.nickname, c.base_points, c.bonus_points, c.adjustment_points, c.png_points
    from dsp.sessions se
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    cross join lateral dsp.calc_session(se.id) c
    join dsp.drivers d on d.id = c.driver_id
  ),
  png_mismatch as (
    select 'png_points'::text as check_key, 'warning'::text as severity,
      format('%s R%s %s (%s) – %s: punti calcolati %s, punti nel PNG %s',
             category_code, round_number, event_title, session_kind, nickname,
             base_points + bonus_points, png_points) as detail
    from pts
    where png_points is not null and adjustment_points = 0 and base_points + bonus_points <> png_points
  ),
  licence as (
    select d.id, d.nickname, d.licence_points as stored, ls.balance as computed
    from dsp.drivers d
    join lateral dsp.licence_state(d.id) ls on true
    where ls.balance is not null
  ),
  licence_mismatch as (
    select 'licence_drift'::text, 'warning'::text,
      format('%s: in anagrafica %s punti patente, ricalcolato dai movimenti %s', nickname, stored, computed)
    from licence
    where stored is distinct from computed
  ),
  hof_verify as (
    select 'hof_to_verify'::text, 'warning'::text,
      format('%s %s %s%s – %s: titolo segnato "da verificare"%s',
             category_code, case when kind = 'driver' then 'piloti' else 'costruttori' end, year,
             coalesce(' ' || season_label, ''),
             coalesce(team_name, array_to_string(driver_names, ', ')),
             coalesce(' (' || notes || ')', ''))
    from dsp.hof_titles
    where status = 'to_verify'
  ),
  hof_orphan as (
    select 'hof_orphan_driver'::text, 'warning'::text,
      format('%s %s %s%s – %s: collegato a un pilota non più presente in anagrafica',
             h.category_code, case when h.kind = 'driver' then 'piloti' else 'costruttori' end, h.year,
             coalesce(' ' || h.season_label, ''), coalesce(h.team_name, array_to_string(h.driver_names, ', ')))
    from dsp.hof_titles h
    cross join lateral unnest(h.driver_ids) as did
    where did is not null and not exists (select 1 from dsp.drivers dd where dd.id = did)
  )
  select * from (
    select * from png_mismatch
    union all select * from licence_mismatch
    union all select * from hof_verify
    union all select * from hof_orphan
  ) z
  where dsp.has_permission('standings', 'view')
$$;

revoke all on function dsp.data_consistency_checks() from public, anon;
grant execute on function dsp.data_consistency_checks() to authenticated;
