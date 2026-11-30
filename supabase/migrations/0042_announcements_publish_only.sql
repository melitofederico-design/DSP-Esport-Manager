-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0042 - COMUNICATI: CHI PUBBLICA NON MODIFICA
-- Dalla 0032 chi ha "Esportazioni → Crea" può aggiornare i comunicati, perché
-- pubblicandoli su Discord l'app li segna come pubblicati (discord_posted_at).
-- Ma la regola permetteva di cambiare anche titolo, testo, firma e numero.
-- Richiesta DSP (30/11/2026): anche i giudici avranno "Esportazioni", quindi
-- senza "Comunicati → Modifica" si può cambiare SOLO il segno di pubblicazione.
-- Nessun dato viene modificato. Si può eseguire più volte.
-- =====================================================================
create or replace function dsp.announcements_publish_only() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  -- dall'app (utente collegato) senza permesso di modifica: solo discord_posted_at può cambiare
  if auth.uid() is not null and not dsp.has_permission('announcements', 'update')
     and (to_jsonb(new) - array['discord_posted_at', 'updated_at', 'version'])
         is distinct from (to_jsonb(old) - array['discord_posted_at', 'updated_at', 'version']) then
    raise exception 'Senza il permesso "Comunicati → Modifica" si può solo segnare il comunicato come pubblicato su Discord'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function dsp.announcements_publish_only() from public, anon, authenticated;

drop trigger if exists announcements_publish_only on dsp.announcements;
create trigger announcements_publish_only before update on dsp.announcements
  for each row execute function dsp.announcements_publish_only();
