-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0072 - PATENTE SECONDO LA TABELLA PENALITÀ F1 25 (punto 1.3)
--
-- Scelta del proprietario (13/12/2026): vale la Tabella Penalità F1 25, punto 1.3:
-- 1) a 0 punti il pilota è sospeso per un Gran Premio e dal GP successivo alla sospensione
--    vengono ripristinati 3 punti (prima: si ripartiva da 2);
-- 2) all'inizio di ogni nuova stagione OGNI pilota riceve +1 punto, massimo 8 (prima: solo chi aveva
--    corso la Season precedente). "Ogni pilota" = i piloti attivi in anagrafica quando la stagione
--    diventa attiva. Una sola ricarica per pilota e stagione.
-- Restano: 5 punti iniziali, massimo 8. Al 13/12/2026 nessuna patente era mai stata azzerata e nessuna
-- ricarica era stata fatta: nessun saldo esistente cambia. Si può rieseguire.
-- =====================================================================

create or replace function dsp.licence_state(p_driver uuid)
returns table (balance integer, resets integer, last_reset_at timestamptz)
language plpgsql stable security definer set search_path = dsp, public as $$
declare m record; b integer := 0; z integer := 0; zt timestamptz := null; started boolean := false;
begin
  for m in select * from dsp.licence_movements where driver_id = p_driver order by created_at, id loop
    if not started and m.kind <> 'opening' then
      b := 5;                 -- nuovo pilota senza apertura registrata -> 5 punti
    end if;
    started := true;
    b := least(8, b + m.delta);
    if b <= 0 then            -- Tabella penalità 1.3: sospeso per un GP, poi si riparte da 3
      z := z + 1; zt := m.created_at; b := 3;
    end if;
  end loop;
  if not started then
    return query select null::integer, 0, null::timestamptz;
  else
    return query select b, z, zt;
  end if;
end $$;

-- Ricarica di inizio stagione: +1 (massimo 8) a ogni pilota attivo, registrata sulla stagione che inizia
create or replace function dsp.licence_recharge_run(p_season uuid, p_apply boolean)
returns table (driver_id uuid, nickname text, before_points integer, after_points integer, already boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare r record; v_name text;
begin
  select name into v_name from dsp.seasons where id = p_season;
  if v_name is null then raise exception 'Stagione non trovata'; end if;
  for r in select d.id, d.nickname from dsp.drivers d where d.active order by d.nickname loop
    driver_id := r.id; nickname := r.nickname;
    select ls.balance into before_points from dsp.licence_state(r.id) ls;
    before_points := coalesce(before_points, 5);
    already := exists (select 1 from dsp.licence_movements m where m.driver_id = r.id and m.season_id = p_season and m.kind = 'recharge');
    after_points := case when already then before_points else least(8, before_points + 1) end;
    if p_apply and not already then
      insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason)
      values (r.id, p_season, 1, 'recharge', 'Ricarica +1 di inizio ' || v_name || ' (Tabella penalità 1.3)');
    end if;
    return next;
  end loop;
end $$;
revoke all on function dsp.licence_recharge_run(uuid, boolean) from public, anon, authenticated;
grant execute on function dsp.licence_recharge_run(uuid, boolean) to service_role;

-- Una stagione diventa attiva (e non è la prima in assoluto): ricarica di tutti i piloti attivi
create or replace function dsp.season_started_recharge() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return null; end if;
  if exists (select 1 from dsp.seasons s where s.id <> new.id and s.created_at < new.created_at) then
    perform count(*) from dsp.licence_recharge_run(new.id, true);
  end if;
  return null;
end $$;
revoke all on function dsp.season_started_recharge() from public, anon, authenticated;

comment on function dsp.licence_recharge(uuid, boolean) is
  'Anteprima (o, con p_apply, esecuzione) della ricarica +1 di inizio stagione per tutti i piloti attivi: p_season è la stagione che inizia.';
