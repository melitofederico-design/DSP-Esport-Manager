-- =====================================================================
-- 0082 – Presenze e specchietto settimanale di Le Mans Ultimate su Discord (richiesta DSP del 23/12/2026)
-- * Un pilota può indicare più classi per lo stesso evento (prima una sola).
-- * Il bot pubblica ogni martedì le gare della settimana e, per gli special events, i pulsanti Ci sono / Forse / No.
-- * Chi risponde da Discord e non è ancora collegato a un pilota viene contato lo stesso: la risposta entra
--   nelle presenze dell'app da sola appena lo staff lo collega.
-- Si può rieseguire.
-- =====================================================================
alter table dsp.lmu_attendance add column if not exists classes text[] not null default '{}';

-- "class" resta la prima scelta, per le versioni dell'app che ne conoscono una sola
create or replace function dsp.lmu_attendance_classes() returns trigger
language plpgsql set search_path = dsp, public as $$
begin
  if tg_op = 'INSERT' then
    if cardinality(new.classes) = 0 and new.class is not null then new.classes := array[new.class]; end if;
  elsif new.classes is not distinct from old.classes and new.class is distinct from old.class then
    new.classes := case when new.class is null then '{}'::text[] else array[new.class] end;
  end if;
  new.class := new.classes[1];
  return new;
end $$;
revoke all on function dsp.lmu_attendance_classes() from public, anon, authenticated;
drop trigger if exists lmu_attendance_classes on dsp.lmu_attendance;
create trigger lmu_attendance_classes before insert or update on dsp.lmu_attendance
  for each row execute function dsp.lmu_attendance_classes();

create table if not exists dsp.lmu_discord_settings (
  id         integer primary key default 1 check (id = 1),
  mode       text not null default 'spento' check (mode in ('spento', 'attivo')),
  channel_id text,
  role_name  text not null default 'DSP Esport RT - LMU'
);
insert into dsp.lmu_discord_settings (id) values (1) on conflict (id) do nothing;

create table if not exists dsp.lmu_discord_posts (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('settimana', 'evento')),
  week_start date not null,
  event_id   uuid references dsp.lmu_events(id) on delete cascade,
  channel_id text not null,
  message_id text not null,
  test       boolean not null default false,
  closed     boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'evento') = (event_id is not null))
);
create unique index if not exists lmu_discord_posts_week_uq on dsp.lmu_discord_posts (week_start, test) where kind = 'settimana';
create unique index if not exists lmu_discord_posts_event_uq on dsp.lmu_discord_posts (event_id, test) where kind = 'evento';

create table if not exists dsp.lmu_discord_answers (
  event_id        uuid not null references dsp.lmu_events(id) on delete cascade,
  discord_user_id text not null check (discord_user_id ~ '^[0-9]{17,20}$'),
  discord_name    text,
  status          text not null check (status in ('yes', 'maybe', 'no')),
  classes         text[] not null default '{}',
  slots           text[] not null default '{}',
  answered_at     timestamptz not null default now(),
  primary key (event_id, discord_user_id)
);

alter table dsp.lmu_discord_settings enable row level security;
alter table dsp.lmu_discord_posts enable row level security;
alter table dsp.lmu_discord_answers enable row level security;
revoke all on dsp.lmu_discord_settings, dsp.lmu_discord_posts, dsp.lmu_discord_answers from public, anon, authenticated;
grant select, update on dsp.lmu_discord_settings to service_role;
grant select, insert, update, delete on dsp.lmu_discord_posts, dsp.lmu_discord_answers to service_role;

-- Richieste di collegamento nate da una presenza LMU
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'dsp.discord_link_requests'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%pending_action%' loop
    execute format('alter table dsp.discord_link_requests drop constraint %I', c);
  end loop;
  alter table dsp.discord_link_requests add constraint discord_link_requests_pending_action_check
    check (pending_action is null or pending_action in ('absent', 'offer', 'lmu'));
end $$;

-- Risposta da Discord. Ritorna {"error": …} oppure {"linked": true/false}
create or replace function dsp.lmu_discord_answer(p_event uuid, p_user text, p_name text, p_status text, p_classes text[], p_slots text[]) returns jsonb
language plpgsql security definer set search_path = dsp, public as $$
declare l dsp.lmu_events; d uuid; cl text[]; sl text[];
begin
  select * into l from dsp.lmu_events where id = p_event;
  if l.id is null or l.status <> 'scheduled' then return jsonb_build_object('error', 'Questo evento non è più aperto.'); end if;
  if p_status = 'no' then cl := '{}'; sl := '{}';
  else
    -- solo valori dell'evento, nell'ordine dell'evento
    cl := array(select x from unnest(l.classes) with ordinality t(x, n) where x = any (coalesce(p_classes, '{}')) order by n);
    sl := array(select x from unnest(l.slots) with ordinality t(x, n) where x = any (coalesce(p_slots, '{}')) order by n);
  end if;
  insert into dsp.lmu_discord_answers (event_id, discord_user_id, discord_name, status, classes, slots)
  values (p_event, p_user, nullif(trim(p_name), ''), p_status, cl, sl)
  on conflict (event_id, discord_user_id) do update
    set discord_name = excluded.discord_name, status = excluded.status, classes = excluded.classes, slots = excluded.slots, answered_at = now();
  select id into d from dsp.drivers where discord_user_id = p_user;
  if d is null then return jsonb_build_object('linked', false); end if;
  insert into dsp.lmu_attendance (event_id, driver_id, status, class, classes, slots)
  values (p_event, d, p_status, cl[1], cl, sl)
  on conflict (event_id, driver_id) do update set status = excluded.status, class = excluded.class, classes = excluded.classes, slots = excluded.slots;
  return jsonb_build_object('linked', true);
end $$;
revoke all on function dsp.lmu_discord_answer(uuid, text, text, text, text[], text[]) from public, anon, authenticated;
grant execute on function dsp.lmu_discord_answer(uuid, text, text, text, text[], text[]) to service_role;

-- Pilota appena collegato a Discord: le risposte già date per gli eventi aperti entrano nelle presenze
create or replace function dsp.lmu_answers_to_attendance() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.discord_user_id is not null then
    insert into dsp.lmu_attendance (event_id, driver_id, status, class, classes, slots)
    select a.event_id, new.id, a.status, a.classes[1], a.classes, a.slots
      from dsp.lmu_discord_answers a join dsp.lmu_events l on l.id = a.event_id and l.status = 'scheduled'
     where a.discord_user_id = new.discord_user_id
    on conflict (event_id, driver_id) do nothing;
  end if;
  return null;
end $$;
revoke all on function dsp.lmu_answers_to_attendance() from public, anon, authenticated;
drop trigger if exists drivers_lmu_answers on dsp.drivers;
create trigger drivers_lmu_answers after insert or update of discord_user_id on dsp.drivers
  for each row execute function dsp.lmu_answers_to_attendance();

-- Elenco per il messaggio: presenze dell'app + risposte di chi non è ancora collegato
create or replace function dsp.lmu_discord_list(p_event uuid)
returns table (name text, status text, classes text[], slots text[])
language sql stable security definer set search_path = dsp, public as $$
  select x.name, x.status, x.classes, x.slots from (
    select d.nickname as name, a.status, a.classes, a.slots, a.created_at as t
      from dsp.lmu_attendance a join dsp.drivers d on d.id = a.driver_id where a.event_id = p_event
    union all
    select coalesce(w.discord_name, 'Pilota'), w.status, w.classes, w.slots, w.answered_at
      from dsp.lmu_discord_answers w
     where w.event_id = p_event and not exists (select 1 from dsp.drivers d where d.discord_user_id = w.discord_user_id)
  ) x order by x.t, x.name
$$;
revoke all on function dsp.lmu_discord_list(uuid) from public, anon, authenticated;
grant execute on function dsp.lmu_discord_list(uuid) to service_role;

-- Area piloti: più classi anche dall'app
create or replace function dsp.pilota_set_lmu_classes(p_event uuid, p_status text, p_classes text[] default '{}', p_slots text[] default '{}', p_notes text default null) returns void
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); l dsp.lmu_events; cl text[];
begin
  select * into l from dsp.lmu_events where id = p_event;
  cl := array(select x from unnest(l.classes) with ordinality t(x, n) where x = any (coalesce(p_classes, '{}')) order by n);
  if cardinality(cl) < cardinality(coalesce(p_classes, '{}')) then raise exception 'Classe non prevista per questo evento'; end if;
  perform dsp.pilota_set_lmu(p_event, p_status, cl[1], p_slots, p_notes);
  update dsp.lmu_attendance set classes = cl where event_id = p_event and driver_id = d;
end $$;
revoke all on function dsp.pilota_set_lmu_classes(uuid, text, text[], text[], text) from public, anon;
grant execute on function dsp.pilota_set_lmu_classes(uuid, text, text[], text[], text) to authenticated;

create or replace function dsp.pilota_lmu() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', l.id, 'name', l.name, 'track', l.track, 'duration_hours', l.duration_hours, 'week_start', l.week_start, 'race_day', l.race_day,
      'classes', l.classes, 'slots', l.slots, 'official_url', l.official_url, 'status', l.status, 'notes', l.notes,
      'mine', (select jsonb_build_object('status', a.status, 'class', a.class, 'classes', a.classes, 'slots', a.slots, 'notes', a.notes) from dsp.lmu_attendance a where a.event_id = l.id and a.driver_id = d),
      'counts', (select jsonb_build_object('yes', count(*) filter (where a.status = 'yes'), 'maybe', count(*) filter (where a.status = 'maybe')) from dsp.lmu_attendance a where a.event_id = l.id),
      'crews', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'class', c.class, 'car_number', c.car_number, 'car_model', c.car_model, 'slot', c.slot,
                                 'members', (select jsonb_agg(x.nickname order by m.sort_order) from dsp.lmu_crew_members m join dsp.drivers x on x.id = m.driver_id where m.crew_id = c.id),
                                 'is_mine', exists (select 1 from dsp.lmu_crew_members m where m.crew_id = c.id and m.driver_id = d)))
                         from dsp.lmu_crews c where c.event_id = l.id), '[]'::jsonb))
      order by l.week_start)
    from dsp.lmu_events l
    where l.status <> 'cancelled' and coalesce(l.race_day, l.week_start + 6) >= (now() at time zone 'Europe/Rome')::date - 14), '[]'::jsonb);
end $$;
revoke all on function dsp.pilota_lmu() from public, anon;
grant execute on function dsp.pilota_lmu() to authenticated;

-- Ogni ora al minuto 4: il martedì dalle 12 (ora italiana) pubblica, gli altri giorni aggiorna i messaggi aperti
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-lmu-discord';
select cron.schedule('dsp-lmu-discord', '4 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/discord-bot'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{"action":"lmu","step":"giro"}'::jsonb,
    timeout_milliseconds := 50000)
  where exists (select 1 from dsp.lmu_discord_settings where id = 1 and channel_id is not null)
$job$);
