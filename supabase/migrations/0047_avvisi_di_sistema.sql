-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0047 - SALUTE DEL SISTEMA (fase C): AVVISI SU DISCORD E PULIZIA
-- Decisioni del proprietario del 02/12/2026:
--   "Cancella i registri di eventi dopo 30 giorni" · "Manda un avviso su discord in 'amministratori'".
--
-- 1) Canali Discord: nuovo argomento "system" (Avvisi di sistema). Il canale degli amministratori va
--    collegato nell'app (Esportazioni → Canali Discord) con questo argomento spuntato.
-- 2) Ogni 10 minuti (attività "dsp-allarmi"):
--    - si cancellano gli eventi del registro (dsp.system_events) più vecchi di 30 giorni;
--    - si controllano le voci della salute del sistema che sono ROSSE (stesse soglie della pagina,
--      src/lib/systemHealth.ts: se si cambiano lì, vanno cambiate anche qui);
--    - per ogni voce rossa parte un avviso nei canali "Avvisi di sistema", al massimo uno ogni 6 ore
--      per voce finché resta rossa; quando torna a posto parte un messaggio "tornato a posto".
--    Gli avvisi contengono solo esiti tecnici, senza menzioni (@everyone / @here) né dati dei piloti.
-- Cancella solo righe del registro eventi oltre i 30 giorni (approvato). Si può eseguire più volte.
-- =====================================================================

-- ---------------------------------------------------------------- 1. argomento "system" per i canali
alter table dsp.discord_channels drop constraint if exists discord_channels_topics_check;
alter table dsp.discord_channels add constraint discord_channels_topics_check
  check (topics <@ array['results','standings','calendar','decisions','stats','live','lmu','announcements','system']::text[]);

-- ---------------------------------------------------------------- 2. stato degli avvisi (solo server)
create table if not exists dsp.system_alert_state (
  key          text primary key,
  message      text not null,
  since        timestamptz not null default now(),
  last_sent_at timestamptz
);
alter table dsp.system_alert_state enable row level security;
revoke all on dsp.system_alert_state from public, anon, authenticated;
grant all on dsp.system_alert_state to service_role;

-- ogni quanti minuti gira un'attività (stesse forme di cronEveryMinutes in src/lib/systemHealth.ts)
create or replace function dsp.cron_every_minutes(p text) returns integer
language sql immutable set search_path = '' as $$
  select case
    when f[1] ~ '^\*/\d+$' and f[2] = '*' then substring(f[1] from 3)::int
    when f[1] = '*' and f[2] = '*' then 1
    when f[1] ~ '^\d+$' and f[2] ~ '^\*/\d+$' then substring(f[2] from 3)::int * 60
    when f[1] ~ '^\d+$' and f[2] = '*' then 60
    when f[1] ~ '^\d+$' and f[2] ~ '^\d+$' and f[3] = '*' and f[4] = '*' and f[5] = '*' then 1440
    else 10080
  end
  from (select regexp_split_to_array(trim(both from coalesce(p, '')), '\s+') as f) x
$$;
revoke all on function dsp.cron_every_minutes(text) from public, anon;
grant execute on function dsp.cron_every_minutes(text) to authenticated, service_role;

-- ---------------------------------------------------------------- 3. le voci rosse in questo momento
create or replace function dsp.system_alerts() returns table (key text, message text)
language sql stable security definer set search_path = dsp, public as $$
  -- attività programmate spente o ferme (tranne quella degli avvisi stessi)
  select 'job:' || j.jobname,
         case when not j.active then format('Attività automatica "%s" spenta: non gira più.', j.jobname)
              else format('Attività automatica "%s" ferma: nessun giro riuscito da %s minuti.', j.jobname,
                          coalesce(round(extract(epoch from now() - lo.t) / 60)::text, 'sempre')) end
  from cron.job j
  left join lateral (select max(d.start_time) t from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded') lo on true
  where j.jobname like 'dsp-%' and j.jobname <> 'dsp-allarmi'
    and (not j.active or lo.t is null or lo.t < now() - make_interval(mins => greatest(3 * dsp.cron_every_minutes(j.schedule), 15)))
  union all
  -- chiamate alle funzioni server: tutte fallite nell'ultima ora
  select 'http', format('Funzioni server: tutte le %s chiamate dell''ultima ora sono fallite.', x.n)
  from (select count(*) n, count(*) filter (where status_code is null or status_code not between 200 and 299 or timed_out) e
        from net._http_response where created > now() - interval '1 hour') x
  where x.n > 0 and x.e = x.n
  union all
  select 'twitch', format('Twitch non controllato da %s minuti.', round(extract(epoch from now() - s.checked_at) / 60))
  from dsp.twitch_status s
  where coalesce((select ts.channel_login <> '' from dsp.twitch_settings ts where ts.id = 1), false)
    and (s.checked_at is null or s.checked_at < now() - interval '30 minutes')
  union all
  select 'segnalazioni', 'Segnalazioni da Google Sheets: nessuna importazione da più di un''ora.'
  from dsp.segnalazioni_settings s where s.auto_import and (s.last_import_at is null or s.last_import_at < now() - interval '1 hour')
  union all
  select 'lmu', 'Le Mans Ultimate: nessuna importazione da più di 2 giorni.'
  from dsp.lmu_settings s where s.auto_import and (s.last_import_at is null or s.last_import_at < now() - interval '48 hours')
  union all
  -- IA: l'ultima richiesta (nelle ultime 24 ore) è fallita dopo l'ultima risposta riuscita
  select 'ai', 'IA di Race Control: l''ultima richiesta non ha avuto risposta (' || left(e.message, 200) || ').'
  from (select at, message from dsp.system_events where source = 'race-control-ai' and level = 'error' order by at desc limit 1) e
  where e.at > now() - interval '24 hours'
    and e.at > coalesce(greatest((select max(c.created_at) from dsp.race_control_chat c where c.author_kind = 'ai'),
                                 (select max(s.created_at) from dsp.race_control_ai_suggestions s)), '-infinity'::timestamptz)
  union all
  select 'discord', 'Discord: le ultime 3 pubblicazioni sono fallite.'
  from (select count(*) = 3 and bool_and(not x.ok) f from (select p.ok from dsp.discord_posts p order by p.posted_at desc limit 3) x) y
  where y.f
  union all
  select 'release', format('Aggiornamenti: la versione %s è caricata ma non pubblicata da più di un''ora (rilascio fermo a metà).', r.version)
  from (select * from dsp.app_releases order by dsp.version_key(version) desc limit 1) r
  where not r.published and r.created_at < now() - interval '1 hour'
  union all
  select 'space', format('Spazio quasi esaurito: database %s MB su 500, file %s MB su 1024.',
                         round(pg_database_size(current_database()) / 1048576.0),
                         round((select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o) / 1048576.0))
  where pg_database_size(current_database()) > 0.9 * 500 * 1048576
     or (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o) > 0.9 * 1024 * 1048576
$$;
revoke all on function dsp.system_alerts() from public, anon, authenticated;
grant execute on function dsp.system_alerts() to service_role;

-- ---------------------------------------------------------------- 4. un giro di controllo (ogni 10 minuti)
create or replace function dsp.system_alerts_tick() returns integer
language plpgsql security definer set search_path = dsp, public as $$
declare
  a record; s record; ch record; sent int := 0; reds text[] := '{}';
  head constant text := '**DSP eSport Manager · Salute del sistema**';
begin
  -- pulizia del registro eventi (decisione del proprietario: 30 giorni)
  delete from dsp.system_events where at < now() - interval '30 days';

  for a in select * from dsp.system_alerts() loop
    reds := reds || a.key;
    insert into dsp.system_alert_state (key, message) values (a.key, a.message)
      on conflict (key) do update set message = excluded.message;
    select * into s from dsp.system_alert_state where key = a.key;
    if s.last_sent_at is null or s.last_sent_at < now() - interval '6 hours' then
      for ch in select webhook_url from dsp.discord_channels where active and 'system' = any(topics) loop
        perform net.http_post(
          url := ch.webhook_url,
          body := jsonb_build_object('username', 'DSP eSport Manager', 'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb),
                    'content', head || E'\n🔴 ' || a.message || E'\nApri l''app → Amministrazione → Salute del sistema.'));
        sent := sent + 1;
      end loop;
      -- anche senza canali collegati: il registro eventi annota la voce rossa una volta ogni 6 ore, non a ogni giro
      update dsp.system_alert_state set last_sent_at = now() where key = a.key;
      insert into dsp.system_events (source, level, message) values ('avvisi', 'error', left('Voce rossa: ' || a.message, 500));
    end if;
  end loop;

  -- voci tornate a posto
  for s in select * from dsp.system_alert_state where not (key = any(reds)) loop
    if s.last_sent_at is not null then   -- c'era stato un avviso
      for ch in select webhook_url from dsp.discord_channels where active and 'system' = any(topics) loop
        perform net.http_post(
          url := ch.webhook_url,
          body := jsonb_build_object('username', 'DSP eSport Manager', 'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb),
                    'content', head || E'\n✅ Tornato a posto: ' || s.message));
        sent := sent + 1;
      end loop;
    end if;
    insert into dsp.system_events (source, level, message) values ('avvisi', 'info', left('Tornato a posto: ' || s.message, 500));
    delete from dsp.system_alert_state where key = s.key;
  end loop;
  return sent;
end $$;
revoke all on function dsp.system_alerts_tick() from public, anon, authenticated;
grant execute on function dsp.system_alerts_tick() to service_role;

-- ---------------------------------------------------------------- 5. attività programmata
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-allarmi';
select cron.schedule('dsp-allarmi', '*/10 * * * *', $job$ select dsp.system_alerts_tick(); $job$);
