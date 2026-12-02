-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0044 - AUDIT: PENALITÀ PER CATEGORIA E NUOVI CONTROLLI
-- Dall'audit del 02/12/2026 (approvato dal proprietario: "procedi con il punto 1").
--
-- 1) Le penalità applicate ai risultati (dsp.result_adjustments: secondi, posizioni,
--    squalifiche, punti) non rispettavano il limite di categoria dei giudici: un giudice
--    limitato alla F2 poteva, fuori dall'app, cambiare le penalità di un risultato di F1
--    e quindi la classifica F1. Ora valgono le stesse regole delle decisioni (0027/0040):
--    permesso Penalità + categoria permessa. La categoria si ricava da risultato → sessione
--    → gara con una funzione che non dipende da cosa può leggere chi chiama.
--    Le penalità create dalle decisioni (trigger della 0010) non cambiano.
--
-- 2) Controlli di coerenza (Registro operazioni → Controlli): sempre e solo avvisi.
--    - png_points: i punti del PNG impossibili per la posizione (errori dell'OCR, es. "12"
--      per un 14° o un ritirato) non vengono più confrontati: davano falsi avvisi;
--    - gap_over_race: distacco più lungo della gara intera (tempo del vincitore);
--    - gap_order: distacco più piccolo di quello di chi è arrivato davanti;
--    - winner_time_short: tempo del vincitore troppo breve per una gara (sotto 10 minuti,
--      sotto 5 per la sprint): probabile errore di lettura;
--    - event_past_scheduled: gara di più di 2 giorni fa ancora "In programma";
--    - completed_no_results: gara "Disputata" senza il risultato della gara.
--    (Le iscrizioni doppie non servono: le impedisce già l'indice unico entries_driver_uq.)
-- Nessun dato viene modificato. Si può eseguire più volte.
-- =====================================================================

-- ---------------------------------------------------------------- 1. penalità per categoria
create or replace function dsp.result_category(p_result uuid) returns uuid
language sql stable security definer set search_path = dsp, public as $$
  select e.category_id from dsp.results r join dsp.sessions s on s.id = r.session_id join dsp.events e on e.id = s.event_id
  where r.id = p_result
$$;
revoke all on function dsp.result_category(uuid) from public, anon;
grant execute on function dsp.result_category(uuid) to authenticated, service_role;

drop policy if exists result_adjustments_select on dsp.result_adjustments;
create policy result_adjustments_select on dsp.result_adjustments for select to authenticated
  using (dsp.has_permission('penalties', 'view') and dsp.category_allowed(dsp.result_category(result_adjustments.result_id)));

drop policy if exists result_adjustments_insert on dsp.result_adjustments;
create policy result_adjustments_insert on dsp.result_adjustments for insert to authenticated
  with check (dsp.has_permission('penalties', 'create') and dsp.category_allowed(dsp.result_category(result_adjustments.result_id)));

drop policy if exists result_adjustments_update on dsp.result_adjustments;
create policy result_adjustments_update on dsp.result_adjustments for update to authenticated
  using (dsp.has_permission('penalties', 'update') and dsp.category_allowed(dsp.result_category(result_adjustments.result_id)))
  with check (dsp.has_permission('penalties', 'update') and dsp.category_allowed(dsp.result_category(result_adjustments.result_id)));

drop policy if exists result_adjustments_delete on dsp.result_adjustments;
create policy result_adjustments_delete on dsp.result_adjustments for delete to authenticated
  using (dsp.has_permission('penalties', 'delete') and dsp.category_allowed(dsp.result_category(result_adjustments.result_id)));

-- ---------------------------------------------------------------- 2. controlli di coerenza
-- "39:39,030" / "1:02:33,511" / "+1:05,868" -> millisecondi (null se non è un tempo)
create or replace function dsp.time_text_ms(p text) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when m is null then null
    when m[1] is not null then ((m[1]::bigint * 60 + m[2]::bigint) * 60 + m[3]::bigint) * 1000 + rpad(m[4], 3, '0')::bigint
    else (m[2]::bigint * 60 + m[3]::bigint) * 1000 + rpad(m[4], 3, '0')::bigint
  end
  from (select regexp_match(trim(both from coalesce(p, '')), '^\+?(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$') as m) x
$$;
revoke all on function dsp.time_text_ms(text) from public, anon;
grant execute on function dsp.time_text_ms(text) to authenticated, service_role;

create or replace function dsp.data_consistency_checks()
returns table (check_key text, severity text, detail text)
language sql stable security definer set search_path = dsp, public as $$
  with pts as (
    select ca.code as category_code, ev.round_number, ev.title as event_title, se.kind as session_kind,
           d.nickname, c.base_points, c.bonus_points, c.adjustment_points, c.png_points, c.finish_order, c.status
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
      -- lettura impossibile per la posizione (errore dell'OCR): non si confronta
      -- (limite largo: anche i vecchi PNG DSP con i bonus pole a qualunque posizione e giro veloce nei primi 10)
      and png_points <= case when status <> 'classified' then 1
                             else coalesce((array[25,18,15,12,10,8,6,4,2,1])[finish_order], 0) + 1 + case when finish_order <= 10 then 1 else 0 end end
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
  ),
  -- risultati con il distacco, in ordine di arrivo, con il tempo del vincitore della stessa sessione
  gaps as (
    select ca.code as category_code, ev.round_number, ev.title as event_title, se.kind as session_kind,
           d.nickname, r.finish_order, r.status, r.gap_ms, r.laps_behind, r.gap_text,
           first_value(dsp.time_text_ms(r.gap_text)) over w as winner_ms,
           first_value(r.finish_order) over w as first_order,
           max(r.gap_ms) filter (where r.status = 'classified' and coalesce(r.laps_behind, 0) = 0 and r.gap_ms > 0)
             over (partition by se.id order by r.finish_order rows between unbounded preceding and 1 preceding) as prev_max_gap
    from dsp.results r
    join dsp.sessions se on se.id = r.session_id
    join dsp.events ev on ev.id = se.event_id
    join dsp.categories ca on ca.id = ev.category_id
    join dsp.drivers d on d.id = r.driver_id
    window w as (partition by se.id order by r.finish_order)
  ),
  gap_over_race as (
    select 'gap_over_race'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s (%s°): distacco %s più lungo di tutta la gara (vincitore %s)',
             category_code, round_number, event_title, session_kind, nickname, finish_order, gap_text,
             to_char((winner_ms || ' milliseconds')::interval, 'HH24:MI:SS'))
    from gaps
    where finish_order <> first_order and status = 'classified' and gap_ms > 0 and winner_ms > 0 and gap_ms > winner_ms
  ),
  gap_order as (
    select 'gap_order'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s (%s°): distacco %s più piccolo di quello di chi è arrivato davanti',
             category_code, round_number, event_title, session_kind, nickname, finish_order, gap_text)
    from gaps
    where finish_order <> first_order and status = 'classified' and coalesce(laps_behind, 0) = 0
      and gap_ms > 0 and prev_max_gap is not null and gap_ms < prev_max_gap
  ),
  winner_short as (
    select 'winner_time_short'::text, 'warning'::text,
      format('%s R%s %s (%s) – %s: tempo del vincitore %s, troppo breve per una %s',
             category_code, round_number, event_title, session_kind, nickname, gap_text,
             case when session_kind = 'sprint' then 'sprint' else 'gara' end)
    from gaps
    where finish_order = first_order and winner_ms is not null
      and winner_ms < case when session_kind = 'sprint' then 5 else 10 end * 60000
  ),
  past_scheduled as (
    select 'event_past_scheduled'::text, 'warning'::text,
      format('%s R%s %s del %s: ancora "In programma"', coalesce(ca.code, 'Tutte'), ev.round_number, ev.title, to_char(ev.starts_on, 'DD/MM/YYYY'))
    from dsp.events ev left join dsp.categories ca on ca.id = ev.category_id
    where ev.kind = 'race' and ev.status = 'scheduled' and coalesce(ev.ends_on, ev.starts_on) < current_date - 2
  ),
  completed_empty as (
    select 'completed_no_results'::text, 'warning'::text,
      format('%s R%s %s del %s: "Disputata" ma senza il risultato della gara', coalesce(ca.code, 'Tutte'), ev.round_number, ev.title, to_char(ev.starts_on, 'DD/MM/YYYY'))
    from dsp.events ev left join dsp.categories ca on ca.id = ev.category_id
    where ev.kind = 'race' and ev.status = 'completed' and ev.category_id is not null
      and not exists (select 1 from dsp.sessions s where s.event_id = ev.id and s.kind = 'race')
  )
  select * from (
    select * from png_mismatch
    union all select * from licence_mismatch
    union all select * from hof_verify
    union all select * from hof_orphan
    union all select * from gap_over_race
    union all select * from gap_order
    union all select * from winner_short
    union all select * from past_scheduled
    union all select * from completed_empty
  ) z
  where dsp.has_permission('standings', 'view')
$$;

revoke all on function dsp.data_consistency_checks() from public, anon;
grant execute on function dsp.data_consistency_checks() to authenticated;
