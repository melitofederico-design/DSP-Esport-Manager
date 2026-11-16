-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0019 - LINGUA DELL'UTENTE
-- Ogni utente sceglie la lingua dell'app (italiano / inglese): resta salvata
-- e vale su qualunque computer. Ognuno può cambiare solo la propria.
-- Si può rieseguire.
-- =====================================================================
alter table dsp.profiles add column if not exists language text not null default 'it' check (language in ('it', 'en'));

create or replace function dsp.set_my_language(p_language text) returns void
language plpgsql security definer set search_path = dsp, public as $$
begin
  if p_language not in ('it', 'en') then raise exception 'Lingua non valida'; end if;
  update dsp.profiles set language = p_language where id = auth.uid() and language is distinct from p_language;
end $$;
revoke all on function dsp.set_my_language(text) from public, anon;
grant execute on function dsp.set_my_language(text) to authenticated;

select count(*) as utenti from dsp.profiles;
