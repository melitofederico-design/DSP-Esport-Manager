-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0066 - NOTIFICHE PUSH ALLO STAFF (Android, Firebase)
--
-- Richiesta del proprietario (10/12/2026): quando arriva una richiesta da accettare, lo staff deve ricevere
-- una notifica push sull'app, anche ad app chiusa. Strada scelta: Firebase Cloud Messaging (solo Android;
-- Windows non riceve push ad app chiusa).
-- * dsp.push_devices: i telefoni dello staff (token Firebase), registrati dall'app dopo l'accesso.
-- * dsp.push_outbox: le notifiche da mandare. Un trigger le scrive quando arriva una richiesta e chiama la
--   funzione "push", che le invia ai telefoni degli AMMINISTRATORI (scelta del proprietario del 10/12/2026:
--   queste richieste le vedono solo loro).
-- * Richieste che avvisano: nuovo pilota su Discord da confermare (discord_link_requests) e nuova richiesta
--   di registrazione dall'area pilota (driver_requests).
-- La chiave per inviare (service account Firebase) è il secret FCM_SERVICE_ACCOUNT della funzione:
-- senza, la notifica resta in coda con l'errore annotato. Nessun dato esistente viene modificato.
-- Si può rieseguire.
-- =====================================================================

-- ---------------------------------------------------------------- 1. telefoni registrati
create table if not exists dsp.push_devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references dsp.profiles(id) on delete cascade,
  token         text not null unique check (length(token) between 20 and 4096),
  platform      text not null default 'android' check (platform in ('android', 'ios')),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index if not exists push_devices_user_idx on dsp.push_devices (user_id);
alter table dsp.push_devices enable row level security;
drop policy if exists push_devices_select on dsp.push_devices;
create policy push_devices_select on dsp.push_devices for select to authenticated using (user_id = auth.uid());
drop policy if exists push_devices_delete on dsp.push_devices;
create policy push_devices_delete on dsp.push_devices for delete to authenticated using (user_id = auth.uid());
revoke all on dsp.push_devices from public, anon, authenticated;
grant select, delete on dsp.push_devices to authenticated;
grant all on dsp.push_devices to service_role;

-- Registra (o aggiorna) il telefono di chi è collegato. Un token appartiene a un solo utente:
-- se sullo stesso telefono entra un'altra persona, il token passa a lei.
create or replace function dsp.push_register(p_token text, p_platform text default 'android') returns boolean
language plpgsql security definer set search_path = dsp, public as $$
begin
  if auth.uid() is null or not exists (select 1 from dsp.profiles where id = auth.uid() and active) then return false; end if;
  if p_token is null or length(p_token) < 20 then return false; end if;
  insert into dsp.push_devices (user_id, token, platform)
    values (auth.uid(), p_token, coalesce(nullif(p_platform, ''), 'android'))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
  return true;
end $$;
revoke all on function dsp.push_register(text, text) from public, anon;
grant execute on function dsp.push_register(text, text) to authenticated;

-- ---------------------------------------------------------------- 2. chi riceve: per ora solo gli amministratori attivi
create or replace function dsp.push_recipients(p_audience text) returns setof uuid
language sql stable security definer set search_path = dsp, public as $$
  select p.id from dsp.profiles p
  where p.active and p_audience = 'admin' and p.role = 'admin'
$$;
revoke all on function dsp.push_recipients(text) from public, anon, authenticated;
grant execute on function dsp.push_recipients(text) to service_role;

-- ---------------------------------------------------------------- 3. coda delle notifiche
create table if not exists dsp.push_outbox (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  title       text not null,
  body        text not null,
  audience    text not null default 'admin' check (audience in ('admin')),
  page        text,                         -- pagina/scheda dell'app da aprire toccando la notifica
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  attempts    integer not null default 0,
  result      text
);
create index if not exists push_outbox_pending_idx on dsp.push_outbox (created_at) where sent_at is null;
alter table dsp.push_outbox enable row level security;
revoke all on dsp.push_outbox from public, anon, authenticated;
grant all on dsp.push_outbox to service_role;

-- Mette in coda e chiama subito la funzione "push" (stesso indirizzo e codice interno delle altre funzioni)
create or replace function dsp.push_enqueue(p_kind text, p_title text, p_body text, p_audience text, p_page text)
returns uuid language plpgsql security definer set search_path = dsp, public, extensions as $$
declare v_id uuid; v_url text; v_tok text;
begin
  insert into dsp.push_outbox (kind, title, body, audience, page)
    values (p_kind, left(p_title, 120), left(p_body, 400), p_audience, p_page) returning id into v_id;
  select replace(function_url, '/twitch', '/push'), cron_token into v_url, v_tok from dsp.twitch_private where id = 1;
  if v_url is not null and v_tok is not null then
    begin
      perform net.http_post(url := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', v_tok),
        body := jsonb_build_object('outbox', v_id), timeout_milliseconds := 20000);
    exception when others then null;   -- la notifica resta in coda: la riprende il controllo periodico
    end;
  end if;
  return v_id;
end $$;
revoke all on function dsp.push_enqueue(text, text, text, text, text) from public, anon, authenticated;
grant execute on function dsp.push_enqueue(text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------- 4. richieste che avvisano lo staff
create or replace function dsp.push_on_discord_link() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare v_ev text;
begin
  if new.status <> 'pending' then return new; end if;
  select coalesce(c.code || ' ', '') || 'R' || coalesce(e.round_number::text, '?') || ' ' || e.title into v_ev
    from dsp.events e left join dsp.categories c on c.id = e.category_id where e.id = new.pending_event;
  perform dsp.push_enqueue('discord_link', 'Nuovo pilota su Discord da confermare',
    '«' || coalesce(nullif(new.typed_nickname, ''), new.discord_name, 'qualcuno') || '» '
      || case new.pending_action when 'absent' then 'segna un''assenza' when 'offer' then 'si offre come sostituto' else 'chiede il collegamento' end
      || coalesce(' · ' || v_ev, '') || '. Conferma in Race Control → Indisponibilità e assenze.',
    'admin', 'race_control/absences');
  return new;
end $$;
revoke all on function dsp.push_on_discord_link() from public, anon, authenticated;
drop trigger if exists discord_link_requests_push on dsp.discord_link_requests;
create trigger discord_link_requests_push after insert on dsp.discord_link_requests
  for each row execute function dsp.push_on_discord_link();

create or replace function dsp.push_on_driver_request() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.status <> 'pending' then return new; end if;
  perform dsp.push_enqueue('driver_request', 'Nuova richiesta di registrazione',
    '«' || new.requested_nickname || '» chiede di essere collegato come pilota. Decidi in Anagrafica iscritti → Richieste di accesso piloti.',
    'admin', 'registry/requests');
  return new;
end $$;
revoke all on function dsp.push_on_driver_request() from public, anon, authenticated;
drop trigger if exists driver_requests_push on dsp.driver_requests;
create trigger driver_requests_push after insert on dsp.driver_requests
  for each row execute function dsp.push_on_driver_request();

-- ---------------------------------------------------------------- 5. ripresa di quelle rimaste in coda (ogni 10 minuti)
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-push-coda';
select cron.schedule('dsp-push-coda', '7-59/10 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/push'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
  where exists (select 1 from dsp.push_outbox where sent_at is null and attempts < 5 and created_at > now() - interval '1 day')
$job$);

-- Riepilogo
select to_regclass('dsp.push_devices') is not null as telefoni, to_regclass('dsp.push_outbox') is not null as coda;
