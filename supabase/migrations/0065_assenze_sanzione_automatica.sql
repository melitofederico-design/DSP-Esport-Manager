-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0065 - SANZIONE AUTOMATICA PER LE ASSENZE NON SEGNALATE
--
-- Richiesta DSP (09/12/2026): quando si caricano i risultati di un GP, chi è iscritto come pilota ufficiale
-- e non ha corso viene segnato DNP; se non aveva segnato l'indisponibilità entro le 20:00 del giorno di gara
-- (o l'ha segnata dopo), la sanzione del regolamento si registra DA SOLA, senza passare dalla conferma.
-- Sanzioni (tabella penalità, migrazione 0011): 1ª assenza non segnalata 1 punto patente; dalla 2ª
-- 1 punto patente + ultima posizione al GP successivo. "Dalla 2ª" conta solo le sanzioni per assenza
-- davvero registrate e non annullate nella stagione (le proposte scartate dallo staff non contano).
-- Restano PROPOSTE da confermare in Race Control → Assenze: superamento delle assenze consentite
-- (-10 punti in classifica) e oltre 5 assenze (valutazione dello staff).
-- Una sanzione registrata così si annulla come le altre, da Penalità (stato "annullata").
-- Vale per i GP da Suzuka (R10, 14/12/2026 F1 e 16/12/2026 F2) in poi, scelta DSP del 09/12/2026: prima le indisponibilità si raccoglievano fuori dall'app (nell'app
-- ce n'erano solo 3) e lo staff aveva scartato tutte le proposte; ricaricare una gara vecchia non sanziona nessuno.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

create or replace function dsp.absence_auto_sanctions(p_event uuid)
returns table (driver_id uuid, nickname text, round_number integer, reason text,
               licence_points integer, back_of_grid_next boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare v_season uuid; v_cat uuid;
begin
  select e.season_id, e.category_id into v_season, v_cat from dsp.events e where e.id = p_event and e.kind = 'race'
    and e.starts_on >= date '2026-12-14';   -- regola in vigore da Suzuka (F1 14/12, F2 16/12)
  if v_season is null or v_cat is null then return; end if;
  -- chi non può registrare penalità in questa categoria: niente in automatico, restano le proposte
  if not (dsp.has_permission('penalties', 'create') and dsp.has_permission('race_control', 'view')
          and dsp.category_allowed(v_cat)) then return; end if;

  return query
  with p as (
    select * from dsp.absence_proposals(v_season, v_cat) x
    where x.event_id = p_event and x.kind in ('unannounced_first', 'unannounced_repeat')
  ),
  ins as (
    insert into dsp.decisions (season_id, category_id, event_id, driver_id, outcome, licence_points,
                               back_of_grid_next, standings_points, reason, source_key)
    select v_season, v_cat, p.event_id, p.driver_id, 'sanction', 1, c.prior > 0, null,
           'Assenza non segnalata entro le 20:00 (R' || p.round_number || ', ' || (c.prior + 1)
             || 'ª sanzionata della stagione) – registrata in automatico al caricamento dei risultati', p.source_key
    from p
    cross join lateral (
      select count(*)::integer as prior from dsp.decisions d
      where d.driver_id = p.driver_id and d.season_id = v_season and d.outcome = 'sanction' and d.status = 'active'
        and d.source_key like 'absence:%:unannounced') c
    on conflict do nothing
    returning decisions.driver_id, decisions.reason, decisions.licence_points, decisions.back_of_grid_next
  )
  select ins.driver_id, d.nickname, (select e.round_number from dsp.events e where e.id = p_event),
         ins.reason, ins.licence_points, ins.back_of_grid_next
  from ins join dsp.drivers d on d.id = ins.driver_id
  order by d.nickname;
end $$;

revoke all on function dsp.absence_auto_sanctions(uuid) from public, anon;
grant execute on function dsp.absence_auto_sanctions(uuid) to authenticated;

-- Riepilogo
select count(*) as funzione_sanzioni_automatiche from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'dsp' and p.proname = 'absence_auto_sanctions';
