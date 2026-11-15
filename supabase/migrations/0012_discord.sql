-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0012 - PUBBLICAZIONE SU DISCORD
-- * Canali Discord collegati tramite "webhook" (indirizzo che permette di
--   scrivere in un canale). Gli indirizzi li vedono e li gestiscono SOLO gli
--   amministratori: chi li conosce può scrivere nel canale.
-- * Pubblica chi ha il permesso "Esportazioni → Crea", passando sempre dalla
--   funzione server "discord-post" (l'indirizzo non arriva mai all'app).
-- * Ogni pubblicazione resta nello storico.
-- Si può rieseguire.
-- =====================================================================
create table if not exists dsp.discord_channels (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,          -- es. "#classifiche-f1"
  webhook_url  text not null check (webhook_url ~ '^https://(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)/api/webhooks/'),
  active       boolean not null default true,
  -- cosa pubblicare in automatico in questo canale
  topics       text[] not null default '{}' check (topics <@ array['results','standings','calendar','decisions','stats']::text[]),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1
);

create table if not exists dsp.discord_posts (
  id          uuid primary key default gen_random_uuid(),
  channel_id  uuid references dsp.discord_channels(id) on delete set null,
  title       text,
  content     text,
  posted_by   uuid,
  posted_at   timestamptz not null default now(),
  ok          boolean not null,
  error       text
);

alter table dsp.discord_channels enable row level security;
alter table dsp.discord_posts enable row level security;

drop trigger if exists discord_channels_touch on dsp.discord_channels;
create trigger discord_channels_touch before update on dsp.discord_channels for each row execute function dsp.touch_row();
-- Registro operazioni SENZA l'indirizzo del canale
create or replace function dsp.audit_discord_channel() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare
  v_actor uuid;
  v_email text;
  r       dsp.discord_channels;
begin
  v_actor := coalesce(auth.uid(), nullif(current_setting('dsp.actor', true), '')::uuid);
  select email into v_email from dsp.profiles where id = v_actor;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  insert into dsp.audit_log (actor_id, actor_email, module, operation, table_name, row_id, new_value, reason)
  values (v_actor, v_email, 'exports', tg_op, tg_table_name, r.id::text,
          jsonb_build_object('canale', r.name, 'attivo', r.active,
            'nota', 'Indirizzo del canale non registrato',
            'indirizzo_modificato', case when tg_op = 'UPDATE' then new.webhook_url is distinct from old.webhook_url end),
          nullif(current_setting('dsp.reason', true), ''));
  return null;
end $$;
revoke all on function dsp.audit_discord_channel() from public, anon, authenticated;

drop trigger if exists discord_channels_audit on dsp.discord_channels;
create trigger discord_channels_audit after insert or update or delete on dsp.discord_channels for each row execute function dsp.audit_discord_channel();

drop policy if exists discord_channels_admin on dsp.discord_channels;
create policy discord_channels_admin on dsp.discord_channels for all to authenticated
  using (dsp.is_admin()) with check (dsp.is_admin());
drop policy if exists discord_posts_select on dsp.discord_posts;
create policy discord_posts_select on dsp.discord_posts for select to authenticated using (dsp.has_permission('exports', 'view'));

-- Elenco dei canali SENZA indirizzo, per chi pubblica senza essere amministratore
drop function if exists dsp.discord_channel_list();
create function dsp.discord_channel_list()
returns table (id uuid, name text, topics text[])
language sql stable security definer set search_path = dsp, public as $$
  select c.id, c.name, c.topics from dsp.discord_channels c
  where c.active and dsp.has_permission('exports', 'create')
  order by c.name
$$;

revoke all on dsp.discord_channels, dsp.discord_posts from public, anon, authenticated;
grant select, insert, update, delete on dsp.discord_channels to authenticated;
grant select on dsp.discord_posts to authenticated;
grant all on dsp.discord_channels, dsp.discord_posts to service_role;
revoke all on function dsp.discord_channel_list() from public, anon;
grant execute on function dsp.discord_channel_list() to authenticated;

select to_regclass('dsp.discord_channels') is not null as canali, to_regclass('dsp.discord_posts') is not null as storico;
