-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0069 - RICARICA DELLA PATENTE ALL'INIZIO DI OGNI SEASON
--
-- Scelta del proprietario (10/12/2026), regolamento 9.3: all'inizio di ogni Season chi ha corso la Season
-- precedente riceve +1 punto patente (massimo 8). Parte da sola quando una stagione diventa "attiva":
-- la stagione precedente è l'ultima creata prima di lei. Una sola ricarica per pilota e stagione
-- (rieseguire o riattivare non la ripete). Resta dsp.licence_recharge per l'anteprima e per lanciarla a mano.
-- Nessun dato esistente viene modificato. Si può rieseguire.
-- =====================================================================

-- Ricarica vera (senza controllo di chi la lancia): la usano il trigger e dsp.licence_recharge
create or replace function dsp.licence_recharge_run(p_season uuid, p_apply boolean)
returns table (driver_id uuid, nickname text, before_points integer, after_points integer, already boolean)
language plpgsql security definer set search_path = dsp, public as $$
declare r record; v_name text;
begin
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
revoke all on function dsp.licence_recharge_run(uuid, boolean) from public, anon, authenticated;
grant execute on function dsp.licence_recharge_run(uuid, boolean) to service_role;

create or replace function dsp.licence_recharge(p_season uuid, p_apply boolean default false)
returns table (driver_id uuid, nickname text, before_points integer, after_points integer, already boolean)
language plpgsql security definer set search_path = dsp, public as $$
begin
  if not exists (select 1 from dsp.profiles where id = auth.uid() and active and role = 'admin')
     and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Solo gli amministratori';
  end if;
  return query select * from dsp.licence_recharge_run(p_season, p_apply);
end $$;
revoke all on function dsp.licence_recharge(uuid, boolean) from public, anon;
grant execute on function dsp.licence_recharge(uuid, boolean) to authenticated, service_role;

-- Una stagione diventa attiva: ricarica per chi ha corso la precedente
create or replace function dsp.season_started_recharge() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare v_prev uuid;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return null; end if;
  select s.id into v_prev from dsp.seasons s
   where s.id <> new.id and s.created_at < new.created_at
   order by s.created_at desc limit 1;
  if v_prev is not null then
    perform count(*) from dsp.licence_recharge_run(v_prev, true);
  end if;
  return null;
end $$;
revoke all on function dsp.season_started_recharge() from public, anon, authenticated;
drop trigger if exists seasons_started_recharge on dsp.seasons;
create trigger seasons_started_recharge after insert or update of status on dsp.seasons
  for each row execute function dsp.season_started_recharge();
