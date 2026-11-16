-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0017 - CALENDARIO PER GOOGLE CALENDAR
-- * Indirizzi di calendario (formato iCal) da aggiungere una volta in
--   Google Calendar (o iPhone / Outlook): si aggiornano da soli.
--   Uno per categoria (F1, F2...), uno per Le Mans Ultimate, uno con tutto.
-- * Gli indirizzi contengono un codice: un amministratore può cambiarlo
--   e i vecchi indirizzi smettono di funzionare.
-- * Il calendario contiene solo dati già pubblici (date, circuiti, link).
-- Si può rieseguire.
-- =====================================================================
create table if not exists dsp.calendar_feed (
  id          int primary key default 1 check (id = 1),
  feed_key    text not null default encode(extensions.gen_random_bytes(12), 'hex') check (length(feed_key) >= 16),
  enabled     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);
insert into dsp.calendar_feed (id) values (1) on conflict do nothing;

alter table dsp.calendar_feed enable row level security;
drop policy if exists calendar_feed_select on dsp.calendar_feed;
create policy calendar_feed_select on dsp.calendar_feed for select to authenticated
  using (dsp.has_permission('calendar', 'view') or dsp.has_permission('endurance', 'view'));
drop policy if exists calendar_feed_update on dsp.calendar_feed;
create policy calendar_feed_update on dsp.calendar_feed for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.calendar_feed from public, anon, authenticated;
grant select on dsp.calendar_feed to authenticated;
grant update (feed_key, enabled) on dsp.calendar_feed to authenticated;
grant all on dsp.calendar_feed to service_role;
drop trigger if exists calendar_feed_touch on dsp.calendar_feed;
create trigger calendar_feed_touch before update on dsp.calendar_feed for each row execute function dsp.touch_row();
drop trigger if exists calendar_feed_audit on dsp.calendar_feed;
create trigger calendar_feed_audit after update on dsp.calendar_feed for each row execute function dsp.audit_row('calendar');

-- Eventi del calendario. p_scope: codice categoria (es. 'F1', 'F2'), 'lmu' o 'tutto'.
-- Orari calcolati in ora italiana. Durata gare indicativa: 2 ore; show e altri eventi con orario: 1 ora.
drop function if exists dsp.calendar_feed_events(text, text);
create function dsp.calendar_feed_events(p_key text, p_scope text)
returns table (uid text, summary text, description text, location text, all_day boolean,
               starts_at timestamptz, ends_at timestamptz, day_from date, day_to date,
               status text, url text, updated_at timestamptz)
language plpgsql stable security definer set search_path = dsp, public as $$
declare
  v_scope text := lower(coalesce(p_scope, 'tutto'));
  v_login text;
begin
  if not exists (select 1 from dsp.calendar_feed f where f.enabled and f.feed_key = p_key) then
    raise exception 'Calendario non disponibile';
  end if;
  select channel_login into v_login from dsp.twitch_settings where id = 1;

  -- Gare ed eventi dei campionati
  if v_scope <> 'lmu' then
    return query
    select 'ev-' || e.id || '@dsp-esport',
           trim(concat_ws(' · ', coalesce('DSP ' || ca.code, ch.name),
             case when e.kind = 'race' and e.round_number is not null then 'R' || e.round_number end,
             e.title || case when e.has_sprint then ' (Sprint + Gara)' else '' end)),
           concat_ws(E'\n',
             case e.kind when 'race' then 'Gara' when 'test' then 'Test' when 'break' then 'Pausa' when 'show' then 'Show' else null end,
             case when ci.name is not null then 'Circuito: ' || ci.name end,
             case when e.status = 'postponed' then 'RINVIATA' end,
             case when e.vod_url is not null then 'Video della gara: ' || e.vod_url
                  when e.kind in ('race', 'show') and coalesce(e.stream_url, v_login) is not null
                  then 'Diretta su DSP Live TV: ' || coalesce(e.stream_url, 'https://www.twitch.tv/' || v_login) end,
             nullif(e.notes, '')),
           ci.name,
           e.start_time is null,
           case when e.start_time is not null then ((e.starts_on + e.start_time) at time zone 'Europe/Rome') end,
           case when e.start_time is not null then ((e.starts_on + e.start_time) at time zone 'Europe/Rome')
                  + case when e.kind = 'race' then interval '2 hours' else interval '1 hour' end end,
           e.starts_on,
           coalesce(e.ends_on, e.starts_on) + 1,
           case when e.status = 'cancelled' then 'CANCELLED' else 'CONFIRMED' end,
           coalesce(e.vod_url, e.stream_url),
           e.updated_at
      from dsp.events e
      join dsp.seasons s on s.id = e.season_id
      join dsp.championships ch on ch.id = s.championship_id
      left join dsp.categories ca on ca.id = e.category_id
      left join dsp.circuits ci on ci.id = e.circuit_id
     where v_scope = 'tutto' or e.category_id is null or lower(ca.code) = v_scope;
  end if;

  -- Special events di Le Mans Ultimate
  if v_scope in ('lmu', 'tutto') then
    return query
    select 'lmu-' || l.id || '@dsp-esport',
           'LMU · ' || l.name,
           concat_ws(E'\n',
             'Special event Le Mans Ultimate' || case when l.duration_hours is not null then ' – ' || rtrim(rtrim(l.duration_hours::text, '0'), '.') || ' ore' end,
             case when array_length(l.classes, 1) > 0 then 'Classi: ' || array_to_string(l.classes, ', ') end,
             case when array_length(l.slots, 1) > 0 then 'Fasce orarie: ' || array_to_string(l.slots, ', ')
                  when l.notes is null then 'Orari da pubblicare (venerdì, sabato o domenica)' end,
             case when l.official_url is not null then 'Pagina ufficiale: ' || l.official_url end,
             nullif(l.notes, '')),
           l.track,
           true,
           null::timestamptz, null::timestamptz,
           -- giorno della gara se noto, altrimenti da venerdì a domenica della settimana
           coalesce(l.race_day, l.week_start + ((5 - extract(isodow from l.week_start)::int + 7) % 7)),
           coalesce(l.race_day + 1, l.week_start + ((7 - extract(isodow from l.week_start)::int) % 7) + 1),
           case when l.status = 'cancelled' then 'CANCELLED' else 'CONFIRMED' end,
           l.official_url,
           l.updated_at
      from dsp.lmu_events l;
  end if;
end $$;
revoke all on function dsp.calendar_feed_events(text, text) from public, anon, authenticated;
grant execute on function dsp.calendar_feed_events(text, text) to service_role;

select feed_key is not null as codice_pronto from dsp.calendar_feed;
