-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0013 - TWITCH (DSP Live TV)
-- * Ogni 2 minuti il database chiede alla funzione server "twitch" di
--   controllare il canale (funziona anche ad app chiusa):
--     - avviso su Discord quando parte la diretta (canali con "Dirette Twitch")
--     - a fine diretta collega il video registrato alla gara del giorno
--     - prima della gara imposta il titolo della diretta (se attivato)
-- * Le chiavi di Twitch restano sul server: nessuno le vede dall'app.
-- Si può rieseguire.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Impostazioni (le modificano solo gli amministratori)
create table if not exists dsp.twitch_settings (
  id                    int primary key default 1 check (id = 1),
  channel_login         text check (channel_login is null or channel_login ~ '^[a-zA-Z0-9_]{3,25}$'),
  auto_live             boolean not null default true,
  auto_vod              boolean not null default true,
  auto_title            boolean not null default false,
  live_message          text not null default E'🔴 **DSP Live TV è in diretta!**\n{titolo}\n{link}',
  title_template        text not null default 'DSP {categoria} · Round {round} · {gp}',
  title_minutes_before  int not null default 60 check (title_minutes_before between 0 and 600),
  connected_login       text,          -- account Twitch collegato per cambiare il titolo
  connected_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  version               integer not null default 1
);
insert into dsp.twitch_settings (id) values (1) on conflict do nothing;

-- Stato della diretta (aggiornato dal server ogni 2 minuti)
create table if not exists dsp.twitch_status (
  id                      int primary key default 1 check (id = 1),
  is_live                 boolean not null default false,
  title                   text,
  game                    text,
  viewers                 int,
  started_at              timestamptz,
  stream_id               text,
  checked_at              timestamptz,
  last_error              text,
  last_notified_stream_id text,
  last_vod_stream_id      text
);
insert into dsp.twitch_status (id) values (1) on conflict do nothing;

-- Dati riservati al server (chiavi di accesso): nessun permesso per gli utenti
create table if not exists dsp.twitch_private (
  id                 int primary key default 1 check (id = 1),
  broadcaster_id     text,
  app_token          text,
  app_token_expires  timestamptz,
  user_access_token  text,
  user_refresh_token text,
  user_token_expires timestamptz,
  device_code        text,
  device_expires     timestamptz,
  cron_token         text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  function_url       text not null default 'https://ifavpgrthpnfximuykaf.supabase.co/functions/v1/twitch'
);
insert into dsp.twitch_private (id) values (1) on conflict do nothing;

-- Calendario: link alla diretta e al video registrato
alter table dsp.events add column if not exists stream_url text;
alter table dsp.events add column if not exists vod_url text;
alter table dsp.events add column if not exists twitch_title_set_at timestamptz;
alter table dsp.events drop constraint if exists events_stream_url_check;
alter table dsp.events add constraint events_stream_url_check check (stream_url is null or stream_url ~ '^https://');
alter table dsp.events drop constraint if exists events_vod_url_check;
alter table dsp.events add constraint events_vod_url_check check (vod_url is null or vod_url ~ '^https://');

-- Discord: nuovo contenuto "Dirette Twitch"
alter table dsp.discord_channels drop constraint if exists discord_channels_topics_check;
alter table dsp.discord_channels add constraint discord_channels_topics_check
  check (topics <@ array['results','standings','calendar','decisions','stats','live']::text[]);

-- Sicurezza
alter table dsp.twitch_settings enable row level security;
alter table dsp.twitch_status enable row level security;
alter table dsp.twitch_private enable row level security;

drop policy if exists twitch_settings_select on dsp.twitch_settings;
create policy twitch_settings_select on dsp.twitch_settings for select to authenticated using (true);
drop policy if exists twitch_settings_update on dsp.twitch_settings;
create policy twitch_settings_update on dsp.twitch_settings for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
drop policy if exists twitch_status_select on dsp.twitch_status;
create policy twitch_status_select on dsp.twitch_status for select to authenticated using (true);

revoke all on dsp.twitch_settings, dsp.twitch_status, dsp.twitch_private from public, anon, authenticated;
grant select on dsp.twitch_settings, dsp.twitch_status to authenticated;
grant update (channel_login, auto_live, auto_vod, auto_title, live_message, title_template, title_minutes_before) on dsp.twitch_settings to authenticated;
grant all on dsp.twitch_settings, dsp.twitch_status, dsp.twitch_private to service_role;

drop trigger if exists twitch_settings_touch on dsp.twitch_settings;
create trigger twitch_settings_touch before update on dsp.twitch_settings for each row execute function dsp.touch_row();
drop trigger if exists twitch_settings_audit on dsp.twitch_settings;
create trigger twitch_settings_audit after update on dsp.twitch_settings for each row
  when (auth.uid() is not null) execute function dsp.audit_row('calendar');

-- Gara per cui impostare il titolo adesso (ora italiana)
create or replace function dsp.twitch_title_candidate()
returns table (event_id uuid, round_number int, gp text, circuito text, categoria text, nome_categoria text, campionato text, starts_on date, start_time time)
language sql stable security definer set search_path = dsp, public as $$
  select e.id, e.round_number, e.title, ci.name, ca.code, ca.name, ch.name, e.starts_on, e.start_time
  from dsp.events e
  join dsp.twitch_settings s on s.id = 1
  left join dsp.categories ca on ca.id = e.category_id
  left join dsp.championships ch on ch.id = ca.championship_id
  left join dsp.circuits ci on ci.id = e.circuit_id
  where e.kind = 'race' and e.status = 'scheduled' and e.start_time is not null and e.twitch_title_set_at is null
    and now() >= ((e.starts_on + e.start_time) at time zone 'Europe/Rome') - make_interval(mins => s.title_minutes_before)
    and now() <  ((e.starts_on + e.start_time) at time zone 'Europe/Rome') + interval '3 hours'
  order by (e.starts_on + e.start_time)
  limit 1
$$;

-- Prossima gara (per l'anteprima del titolo nell'app)
create or replace function dsp.twitch_next_race()
returns table (event_id uuid, round_number int, gp text, circuito text, categoria text, nome_categoria text, campionato text, starts_on date, start_time time, title_set_at timestamptz)
language sql stable security definer set search_path = dsp, public as $$
  select e.id, e.round_number, e.title, ci.name, ca.code, ca.name, ch.name, e.starts_on, e.start_time, e.twitch_title_set_at
  from dsp.events e
  left join dsp.categories ca on ca.id = e.category_id
  left join dsp.championships ch on ch.id = ca.championship_id
  left join dsp.circuits ci on ci.id = e.circuit_id
  where e.kind = 'race' and e.status = 'scheduled'
    and ((e.starts_on + coalesce(e.start_time, time '23:59')) at time zone 'Europe/Rome') + interval '3 hours' > now()
    and dsp.has_permission('calendar', 'view')
  order by e.starts_on, e.start_time
  limit 1
$$;

-- A fine diretta: collega il video alle gare del giorno della diretta (ora italiana), senza sovrascrivere
create or replace function dsp.twitch_attach_vod(p_started timestamptz, p_url text)
returns int language plpgsql security definer set search_path = dsp, public as $$
declare n int;
begin
  update dsp.events set vod_url = p_url
   where kind = 'race' and vod_url is null and starts_on = (p_started at time zone 'Europe/Rome')::date;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function dsp.twitch_title_candidate(), dsp.twitch_attach_vod(timestamptz, text) from public, anon, authenticated;
grant execute on function dsp.twitch_title_candidate(), dsp.twitch_attach_vod(timestamptz, text) to service_role;
revoke all on function dsp.twitch_next_race() from public, anon;
grant execute on function dsp.twitch_next_race() to authenticated;

-- Controllo automatico ogni 2 minuti
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-twitch';
select cron.schedule('dsp-twitch', '*/2 * * * *', $job$
  select net.http_post(
    url := (select function_url from dsp.twitch_private where id = 1),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 20000)
$job$);

select (select count(*) from cron.job where jobname = 'dsp-twitch') as controllo_automatico,
       to_regclass('dsp.twitch_settings') is not null as impostazioni;
