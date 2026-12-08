-- =====================================================================
-- 0064 – Giri delle Sprint calcolati anche loro (regolamento DSP: Sprint al 50%)
-- La Sprint vera è lunga circa 100 km, un terzo della gara (305 km): i suoi giri sono i giri della
-- gara vera divisi per 3, arrotondati (Monza 53 → 18, Interlagos 71 → 24, Silverstone 52 → 17,
-- Spa 44 → 15: come nelle Sprint reali). Poi la stessa percentuale delle gare, per eccesso
-- (Monza 18 → 9). I giri scritti a mano dallo staff restano sempre prioritari. Si può rieseguire.
-- =====================================================================
create or replace function dsp.auto_laps(p_kind text, p_real_laps integer, p_pct integer)
returns integer language sql immutable as $$
  select case
    when p_real_laps is null or p_pct is null then null
    when p_kind = 'race' then ceil(p_real_laps * p_pct / 100.0)::integer
    when p_kind = 'sprint' then ceil(round(p_real_laps / 3.0) * p_pct / 100.0)::integer
  end
$$;
revoke all on function dsp.auto_laps(text, integer, integer) from public, anon;
grant execute on function dsp.auto_laps(text, integer, integer) to authenticated;
