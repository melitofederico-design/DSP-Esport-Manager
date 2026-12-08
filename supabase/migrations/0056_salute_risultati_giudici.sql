-- =====================================================================
-- 0056 – Segnalazioni anonime, risultati mancanti, puntualità dei giudici
-- 1. dsp.pilota_reports() non restituisce più il nome di chi ha segnalato: le segnalazioni sono anonime,
--    il pilota vede solo se l'ha inviata lui ("i_reported") e i piloti segnalati.
-- 2. dsp.system_health() riporta anche:
--    - 'results': gare passate senza risultati inseriti o con risultati non convalidati (non "official");
--    - 'verdicts': segnalazioni ancora aperte oltre la scadenza del responso (giorno gara + verdict_deadline_days, 23:59).
-- Nessun dato esistente viene modificato. Si può eseguire più volte.
-- =====================================================================

create or replace function dsp.pilota_reports() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', r.id, 'code', r.code, 'status', r.status, 'session_kind', r.session_kind, 'lap', r.lap, 'corner', r.corner,
      'description', r.description, 'media_urls', r.media_urls, 'submitted_at', r.submitted_at,
      'round', e.round_number, 'event', e.title, 'starts_on', e.starts_on, 'category_code', ca.code,
      'involved', r.involved_names,
      'i_reported', r.reporter_driver_id = d, 'i_am_involved', d = any (r.involved_driver_ids),
      'defense_deadline', ((e.starts_on + ca.defense_deadline_days + time '23:59') at time zone 'Europe/Rome'),
      'my_defenses', coalesce((select jsonb_agg(jsonb_build_object('text', x.text, 'media_urls', x.media_urls, 'submitted_at', x.submitted_at) order by x.submitted_at)
                               from dsp.report_defenses x where x.report_id = r.id and x.driver_id = d), '[]'::jsonb))
      order by r.submitted_at desc)
    from dsp.incident_reports r join dsp.events e on e.id = r.event_id left join dsp.categories ca on ca.id = e.category_id
    where r.reporter_driver_id = d or d = any (r.involved_driver_ids)), '[]'::jsonb);
end $$;

revoke all on function dsp.pilota_reports() from public, anon;
grant execute on function dsp.pilota_reports() to authenticated;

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

    -- gare passate senza risultati, o con risultati non ancora convalidati (migrazione 0056)
    'results', coalesce((
      select jsonb_agg(jsonb_build_object('event_id', x.id, 'title', x.title, 'round', x.round_number, 'category', x.code,
                                          'starts_on', x.starts_on, 'missing', x.missing, 'provisional', x.provisional) order by x.starts_on, x.code)
      from (
        select e.id, e.title, e.round_number, ca.code, e.starts_on,
               (select count(*) from dsp.sessions s where s.event_id = e.id) < (case when e.has_sprint then 2 else 1 end) as missing,
               exists (select 1 from dsp.sessions s where s.event_id = e.id and s.status <> 'official') as provisional
        from dsp.events e left join dsp.categories ca on ca.id = e.category_id
        where e.kind = 'race' and e.status not in ('cancelled', 'postponed')
          and e.starts_on < (now() at time zone 'Europe/Rome')::date
          and e.season_id in (select ev.season_id from dsp.events ev where ev.starts_on > (now() at time zone 'Europe/Rome')::date - 120)
      ) x where x.missing or x.provisional
    ), '[]'::jsonb),

    -- segnalazioni ancora da decidere oltre la scadenza del responso dei giudici (categories.verdict_deadline_days)
    'verdicts', (
      select jsonb_build_object('open', count(*),
                                'late', count(*) filter (where y.due < now()),
                                'late_7d', count(*) filter (where y.due < now() - interval '7 days'),
                                'oldest_due', min(y.due) filter (where y.due < now()))
      from (
        select ((e.starts_on + coalesce(ca.verdict_deadline_days, 3) + time '23:59') at time zone 'Europe/Rome') as due
        from dsp.incident_reports r join dsp.events e on e.id = r.event_id left join dsp.categories ca on ca.id = e.category_id
        where r.status = 'open'
      ) y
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
