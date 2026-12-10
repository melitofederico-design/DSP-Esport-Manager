-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0068 - PATENTE A PUNTI SECONDO IL REGOLAMENTO (punto 9)
--
-- Controllo del 10/12/2026 sulla logica dell'app rispetto al Regolamento Campionati F1 2026/27.
-- 1) 9.1 "Punteggio iniziale: 5 punti per ogni nuovo pilota". Prima il saldo partiva da 0 per chi non aveva
--    un'apertura (sostituti, nuovi piloti): al primo punto tolto risultava "patente azzerata" (squalifica e
--    ripartenza da 2). Ora chi non ha un'apertura parte da 5.
-- 2) 9.3 "Doppia Season → punti del campionato precedente +1 a inizio campionato. Massimo 8 punti".
--    dsp.licence_recharge: +1 (massimo 8) a chi ha corso una stagione, una volta sola per stagione.
--    Non parte da sola: la lancia un amministratore quando lo decide lo staff.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

create or replace function dsp.licence_state(p_driver uuid)
returns table (balance integer, resets integer, last_reset_at timestamptz)
language plpgsql stable security definer set search_path = dsp, public as $$
declare m record; b integer := 0; z integer := 0; zt timestamptz := null; started boolean := false;
begin
  for m in select * from dsp.licence_movements where driver_id = p_driver order by created_at, id loop
    if not started and m.kind <> 'opening' then
      b := 5;                 -- 9.1: nuovo pilota senza apertura registrata -> 5 punti
    end if;
    started := true;
    b := least(8, b + m.delta);
    if b <= 0 then            -- 9.2: patente azzerata -> squalifica al GP successivo, si riparte da 2
      z := z + 1; zt := m.created_at; b := 2;
    end if;
  end loop;
  if not started then
    return query select null::integer, 0, null::timestamptz;
  else
    return query select b, z, zt;
  end if;
end $$;

-- 9.3: ricarica di +1 punto (massimo 8) per chi ha corso la stagione indicata.
-- "Ha corso" = almeno un risultato in una Gara o Sprint della stagione (non DNP), in qualsiasi ruolo.
-- p_apply = false (predefinito): solo l'anteprima, non cambia niente. Una sola ricarica per pilota e stagione.
create or replace function dsp.licence_recharge(p_season uuid, p_apply boolean default false)
returns table (driver_id uuid, nickname text, before_points integer, after_points integer, already boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare r record; v_name text;
begin
  if not exists (select 1 from dsp.profiles where id = auth.uid() and active and role = 'admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Solo gli amministratori';
  end if;
  select name into v_name from dsp.seasons where id = p_season;
  if v_name is null then raise exception 'Stagione non trovata'; end if;
  for r in
    select distinct d.id, d.nickname
    from dsp.results res
    join dsp.sessions se on se.id = res.session_id
    join dsp.events ev on ev.id = se.event_id
    join dsp.drivers d on d.id = res.driver_id
    where ev.season_id = p_season and res.status <> 'dnp'
    order by d.nickname
  loop
    driver_id := r.id; nickname := r.nickname;
    select ls.balance into before_points from dsp.licence_state(r.id) ls;
    before_points := coalesce(before_points, 5);
    already := exists (select 1 from dsp.licence_movements m where m.driver_id = r.id and m.season_id = p_season and m.kind = 'recharge');
    after_points := case when already then before_points else least(8, before_points + 1) end;
    if p_apply and not already then
      insert into dsp.licence_movements (driver_id, season_id, delta, kind, reason)
      values (r.id, p_season, 1, 'recharge', 'Ricarica +1 per aver corso ' || v_name || ' (regolamento 9.3)');
    end if;
    return next;
  end loop;
end $$;
revoke all on function dsp.licence_recharge(uuid, boolean) from public, anon;
grant execute on function dsp.licence_recharge(uuid, boolean) to authenticated, service_role;
