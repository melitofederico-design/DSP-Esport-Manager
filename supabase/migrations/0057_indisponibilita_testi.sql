-- =====================================================================
-- 0057 – Indisponibilità: testi del messaggio Discord modificabili, altri nomi dei piloti
-- 1. availability_settings: testo del messaggio, testo quando è chiuso, scritte dei 3 pulsanti
--    (vuoto = testo predefinito del bot). Li modifica un amministratore in Comunicazione → Indisponibilità.
-- 2. discord_link_decide: alla conferma, il nome Discord e il nickname scritto diventano alias del pilota
--    (solo se non sono già il nome o l'alias di qualcuno).
-- 3. discord_unlink: scollega un pilota dal suo utente Discord (chi ha il permesso Piloti → Modifica).
-- Nessun dato esistente viene modificato. Si può eseguire più volte.
-- =====================================================================

alter table dsp.availability_settings add column if not exists msg_intro  text check (msg_intro  is null or length(msg_intro)  <= 1800);
alter table dsp.availability_settings add column if not exists msg_closed text check (msg_closed is null or length(msg_closed) <= 1800);
alter table dsp.availability_settings add column if not exists btn_absent text check (btn_absent is null or length(btn_absent) <= 60);
alter table dsp.availability_settings add column if not exists btn_offer  text check (btn_offer  is null or length(btn_offer)  <= 60);
alter table dsp.availability_settings add column if not exists btn_cancel text check (btn_cancel is null or length(btn_cancel) <= 60);
grant update (msg_intro, msg_closed, btn_absent, btn_offer, btn_cancel) on dsp.availability_settings to authenticated;

create or replace function dsp.discord_link_decide(p_request uuid, p_driver uuid, p_approve boolean)
returns text language plpgsql security definer set search_path = dsp, public as $$
declare r dsp.discord_link_requests; other text; msg text;
begin
  if not dsp.has_permission('drivers', 'update') then raise exception 'Serve il permesso Piloti → Modifica'; end if;
  select * into r from dsp.discord_link_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'Richiesta non trovata o già decisa'; end if;
  if not p_approve then
    update dsp.discord_link_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(), result = 'Rifiutata' where id = r.id;
    return 'Richiesta rifiutata.';
  end if;
  if p_driver is null then raise exception 'Scegli il pilota'; end if;
  select nickname into other from dsp.drivers where discord_user_id = r.discord_user_id and id <> p_driver;
  if other is not null then raise exception 'Questo utente Discord è già collegato a %', other; end if;
  update dsp.drivers set discord_user_id = r.discord_user_id where id = p_driver;
  -- il nome usato su Discord e quello scritto dal pilota diventano "altri nomi" del pilota (0057):
  -- servono a riconoscerlo quando i nomi di Discord e del gioco non coincidono
  insert into dsp.driver_aliases (driver_id, alias)
  select distinct on (lower(x.a)) p_driver, x.a
  from (select trim(v) as a from unnest(array[r.typed_nickname, r.discord_name]) v) x
  where x.a is not null and length(x.a) >= 2
    and not exists (select 1 from dsp.drivers d where lower(d.nickname) = lower(x.a))
  on conflict do nothing;
  if r.pending_event is not null and r.pending_action = 'absent' then
    msg := dsp.queue_mark_absent(r.pending_event, p_driver, r.requested_at, 'discord');
  elsif r.pending_event is not null and r.pending_action = 'offer' then
    msg := dsp.queue_offer(r.pending_event, p_driver, r.requested_at, 'discord');
  end if;
  update dsp.discord_link_requests
     set status = 'approved', decided_driver = p_driver, decided_by = auth.uid(), decided_at = now(),
         result = coalesce(msg, case when r.pending_action is null then 'Collegato' else 'Collegato e registrato con l''ora del primo clic' end)
   where id = r.id;
  return coalesce('Collegato. ' || msg, 'Collegato' || case when r.pending_action is null then '.' else ': registrato con l''ora del primo clic.' end);
end $$;

revoke all on function dsp.discord_link_decide(uuid, uuid, boolean) from public, anon;
grant execute on function dsp.discord_link_decide(uuid, uuid, boolean) to authenticated;

create or replace function dsp.discord_unlink(p_driver uuid) returns text
language plpgsql security definer set search_path = dsp, public as $$
declare n text;
begin
  if not dsp.has_permission('drivers', 'update') then raise exception 'Serve il permesso Piloti → Modifica'; end if;
  update dsp.drivers set discord_user_id = null where id = p_driver and discord_user_id is not null returning nickname into n;
  if n is null then raise exception 'Pilota non collegato a Discord'; end if;
  return n || ' scollegato da Discord: al prossimo clic sui pulsanti dovrà farsi riconoscere di nuovo.';
end $$;
revoke all on function dsp.discord_unlink(uuid) from public, anon;
grant execute on function dsp.discord_unlink(uuid) to authenticated;
