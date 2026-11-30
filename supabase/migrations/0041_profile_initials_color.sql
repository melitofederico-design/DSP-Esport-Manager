-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0041 - INIZIALI SU UN COLORE A SCELTA
-- Nelle impostazioni del profilo le iniziali restavano sempre sul colore
-- predefinito (arancione): scegliendo un colore si passava a un'icona.
-- Ora l'avatar può essere anche "initials:#rrggbb" (iniziali su quel colore).
-- Stessa funzione della 0038, con un formato in più ammesso.
-- Nessun dato viene modificato. Si può eseguire più volte.
-- =====================================================================
create or replace function dsp.set_my_profile(p_first_name text, p_last_name text, p_avatar text) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare f text := nullif(btrim(coalesce(p_first_name, '')), ''); l text := nullif(btrim(coalesce(p_last_name, '')), '');
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if length(coalesce(f, '')) > 60 or length(coalesce(l, '')) > 60 then raise exception 'Nome o cognome troppo lunghi'; end if;
  if p_avatar is not null and not (
       (p_avatar ~ '^preset:[a-z_]{1,20}:#[0-9a-fA-F]{6}$')
    or (p_avatar ~ '^initials:#[0-9a-fA-F]{6}$')
    or (p_avatar ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' and length(p_avatar) <= 150000)) then
    raise exception 'Avatar non valido';
  end if;
  update dsp.profiles
     set first_name = f, last_name = l, avatar = p_avatar,
         display_name = coalesce(nullif(btrim(concat_ws(' ', f, l)), ''), display_name)
   where id = auth.uid();
end $$;
revoke all on function dsp.set_my_profile(text, text, text) from public, anon;
grant execute on function dsp.set_my_profile(text, text, text) to authenticated;
