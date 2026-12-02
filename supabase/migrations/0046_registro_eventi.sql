-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0046 - REGISTRO EVENTI DI SISTEMA (salute del sistema, fase B)
-- Approvata dal proprietario il 02/12/2026 ("vai con la fase B").
--
-- Le funzioni server scrivono qui gli esiti tecnici che altrimenti non lasciano traccia:
-- - race-control-ai: risposte dalla riserva, attese per il limite al minuto, errori;
-- - aggiornamenti: versioni pubblicate e pulizia dei file vecchi;
-- - discord-post: pubblicazioni non riuscite.
-- Solo esiti tecnici (servizio, codici, tempi): MAI testi delle segnalazioni, nomi, email o chiavi.
-- La scrivono solo le funzioni server (chiave di servizio); la leggono solo gli amministratori.
-- dsp.system_health() ora riporta anche gli ultimi eventi e gli errori dell'IA.
-- Nessun dato esistente viene modificato. Si può eseguire più volte.
-- =====================================================================

create table if not exists dsp.system_events (
  id      bigserial primary key,
  at      timestamptz not null default now(),
  source  text not null check (source ~ '^[a-z0-9-]{1,40}$'),
  level   text not null check (level in ('info', 'warning', 'error')),
  message text not null check (char_length(message) between 1 and 500)
);
create index if not exists system_events_at_idx on dsp.system_events (at desc);
create index if not exists system_events_source_idx on dsp.system_events (source, at desc);

alter table dsp.system_events enable row level security;
drop policy if exists system_events_select on dsp.system_events;
create policy system_events_select on dsp.system_events for select to authenticated using (dsp.is_admin());
-- nessuna regola di scrittura: dall'app non si scrive né si cancella; solo le funzioni server (service_role)
revoke all on dsp.system_events from public, anon, authenticated;
grant select on dsp.system_events to authenticated;
grant all on dsp.system_events to service_role;
revoke all on sequence dsp.system_events_id_seq from public, anon, authenticated;
grant usage, select on sequence dsp.system_events_id_seq to service_role;

-- ---------------------------------------------------------------- salute del sistema con gli eventi
create or replace function dsp.system_health() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare
  out jsonb;
begin
  if not dsp.is_admin() then
    raise exception 'Solo gli amministratori possono vedere la salute del sistema' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'checked_at', now(),

    'jobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_run', lr.start_time, 'last_status', lr.status, 'last_message', left(lr.return_message, 300),
        'last_ok', (select max(d.start_time) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded'),
        'runs_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
        'failed_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours' and d.status = 'failed')
      ) order by j.jobname)
      from cron.job j
      left join lateral (
        select d.start_time, d.status, d.return_message from cron.job_run_details d
        where d.jobid = j.jobid order by d.start_time desc limit 1
      ) lr on true
      where j.jobname like 'dsp-%'
    ), '[]'::jsonb),

    'http', (
      select jsonb_build_object(
        'total_24h', count(*),
        'ok_24h', count(*) filter (where status_code between 200 and 299),
        'errors_24h', count(*) filter (where status_code is null or status_code not between 200 and 299 or timed_out),
        'errors_1h', count(*) filter (where (status_code is null or status_code not between 200 and 299 or timed_out) and created > now() - interval '1 hour'),
        'total_1h', count(*) filter (where created > now() - interval '1 hour'),
        'since', min(created),
        'last_error', (
          select jsonb_build_object('at', r.created, 'status', r.status_code, 'message', left(coalesce(r.error_msg, r.content), 200))
          from net._http_response r
          where r.created > now() - interval '24 hours' and (r.status_code is null or r.status_code not between 200 and 299 or r.timed_out)
          order by r.created desc limit 1)
      )
      from net._http_response where created > now() - interval '24 hours'
    ),

    'twitch', (
      select jsonb_build_object('checked_at', s.checked_at, 'last_error', left(s.last_error, 300), 'is_live', s.is_live,
                                'channel_set', coalesce((select ts.channel_login <> '' from dsp.twitch_settings ts where ts.id = 1), false))
      from dsp.twitch_status s order by s.checked_at desc nulls last limit 1
    ),
    'segnalazioni', (
      select jsonb_build_object('auto', s.auto_import, 'last_at', s.last_import_at, 'last_result', left(s.last_import_result::text, 300))
      from dsp.segnalazioni_settings s limit 1
    ),
    'lmu', (
      select jsonb_build_object('auto', s.auto_import, 'last_at', s.last_import_at, 'last_result', left(s.last_import_result::text, 300))
      from dsp.lmu_settings s limit 1
    ),

    'ai', jsonb_build_object(
      'answers_7d', (select count(*) from dsp.race_control_chat c where c.author_kind = 'ai' and c.created_at > now() - interval '7 days'),
      'suggestions_7d', (select count(*) from dsp.race_control_ai_suggestions s where s.created_at > now() - interval '7 days'),
      'reserve_7d', (select count(*) from dsp.race_control_chat c where c.author_kind = 'ai' and c.created_at > now() - interval '7 days' and c.ai_model like '%riserva%')
                  + (select count(*) from dsp.race_control_ai_suggestions s where s.created_at > now() - interval '7 days' and s.model like '%riserva%'),
      'last_at', greatest(
        (select max(c.created_at) from dsp.race_control_chat c where c.author_kind = 'ai'),
        (select max(s.created_at) from dsp.race_control_ai_suggestions s)),
      -- dal registro eventi (fase B)
      'errors_7d', (select count(*) from dsp.system_events e where e.source = 'race-control-ai' and e.level = 'error' and e.at > now() - interval '7 days'),
      'last_error_at', (select max(e.at) from dsp.system_events e where e.source = 'race-control-ai' and e.level = 'error'),
      'last_error', (select left(e.message, 300) from dsp.system_events e where e.source = 'race-control-ai' and e.level = 'error' order by e.at desc limit 1)
    ),

    'discord', jsonb_build_object(
      'channels', (select count(*) from dsp.discord_channels),
      'posts_7d', (select count(*) from dsp.discord_posts p where p.posted_at > now() - interval '7 days'),
      'failed_7d', (select count(*) from dsp.discord_posts p where p.posted_at > now() - interval '7 days' and not p.ok),
      'last3_failed', (select count(*) = 3 and bool_and(not x.ok) from (select p.ok from dsp.discord_posts p order by p.posted_at desc limit 3) x),
      'last_error', (select left(p.error, 200) from dsp.discord_posts p where not p.ok order by p.posted_at desc limit 1),
      'last_error_at', (select max(p.posted_at) from dsp.discord_posts p where not p.ok)
    ),

    'release', (
      select jsonb_build_object('version', r.version, 'published', r.published, 'published_at', r.published_at,
                                'created_at', r.created_at, 'android', r.android_path is not null)
      from dsp.app_releases r order by dsp.version_key(r.version) desc limit 1
    ),

    'space', jsonb_build_object(
      'db_bytes', pg_database_size(current_database()),
      'files_bytes', (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o),
      'files_count', (select count(*) from storage.objects o)
    ),

    'quality', jsonb_build_object('warnings', (select count(*) from dsp.data_consistency_checks())),

    'requests', jsonb_build_object(
      'pending', (select count(*) from dsp.driver_requests r where r.status = 'pending'),
      'oldest_at', (select min(r.created_at) from dsp.driver_requests r where r.status = 'pending')
    ),

    'events', jsonb_build_object(
      'errors_24h', (select count(*) from dsp.system_events e where e.level = 'error' and e.at > now() - interval '24 hours'),
      'warnings_24h', (select count(*) from dsp.system_events e where e.level = 'warning' and e.at > now() - interval '24 hours'),
      'recent', coalesce((
        select jsonb_agg(jsonb_build_object('at', x.at, 'source', x.source, 'level', x.level, 'message', left(x.message, 300)) order by x.at desc)
        from (select * from dsp.system_events order by at desc limit 20) x
      ), '[]'::jsonb)
    )
  ) into out;
  return out;
end $$;

revoke all on function dsp.system_health() from public, anon;
grant execute on function dsp.system_health() to authenticated;
