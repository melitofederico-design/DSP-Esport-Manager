-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0079 - ISCRIZIONI DAL MODULO GOOGLE E ELENCO DELLO STAFF
-- (richiesta DSP del 19/12/2026) Le risposte del modulo d'iscrizione della stagione (pilota ufficiale, wild card,
-- staff) arrivano qui una volta sola ciascuna (funzione "iscrizioni-sync") e vengono confrontate con l'anagrafica:
-- - stesso pilota riconosciuto da email, telefono, ID Discord, ID EA o nome e cognome → si aggiornano i suoi dati
--   (contatti con i valori più recenti; nome e Discord solo se mancano; l'ID EA diventa un nome alternativo);
-- - più piloti possibili → nessuna modifica, l'iscrizione resta "da verificare";
-- - nessuna corrispondenza → pilota nuovo aggiunto da solo all'anagrafica.
-- Chi si iscrive come staff (o indica un ruolo) entra nell'elenco dello staff con i ruoli.
-- Email e telefoni: visibili SOLO agli amministratori (come dsp.driver_contacts, migrazione 0006).
-- Il link del foglio NON sta nel codice (il repository è pubblico): si scrive in dsp.signup_settings.
-- Si può rieseguire.
-- =====================================================================

-- 1) impostazioni (una riga)
create table if not exists dsp.signup_settings (
  id           integer primary key default 1 check (id = 1),
  sheet_id     text,                    -- id del foglio Google con le risposte (mai nel codice)
  season_id    uuid references dsp.seasons(id) on delete set null,
  enabled      boolean not null default false,
  last_run_at  timestamptz,
  last_result  text,
  updated_at   timestamptz not null default now()
);
create index if not exists signup_settings_season_idx on dsp.signup_settings (season_id);
insert into dsp.signup_settings (id) values (1) on conflict do nothing;
alter table dsp.signup_settings enable row level security;
drop policy if exists signup_settings_admin on dsp.signup_settings;
create policy signup_settings_admin on dsp.signup_settings for all to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.signup_settings from public, anon, authenticated;
grant select, update on dsp.signup_settings to authenticated;
grant all on dsp.signup_settings to service_role;

-- 2) elenco dello staff
create table if not exists dsp.staff_members (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  roles       text[] not null default '{}',     -- es. {"Commento (regia)","Addetto inviti"}
  email       text,
  phone       text,
  discord     text,                             -- ID o nome utente Discord, come scritto nel modulo
  ea_id       text,
  driver_id   uuid references dsp.drivers(id) on delete set null,   -- se è anche un pilota
  active      boolean not null default true,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);
create index if not exists staff_members_driver_idx on dsp.staff_members (driver_id);
alter table dsp.staff_members enable row level security;
drop policy if exists staff_members_admin on dsp.staff_members;
create policy staff_members_admin on dsp.staff_members for all to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
drop trigger if exists staff_members_touch on dsp.staff_members;
create trigger staff_members_touch before update on dsp.staff_members for each row execute function dsp.touch_row();
revoke all on dsp.staff_members from public, anon, authenticated;
grant select, insert, update, delete on dsp.staff_members to authenticated;
grant all on dsp.staff_members to service_role;

-- 3) risposte del modulo, una riga per risposta, con l'esito del confronto
create table if not exists dsp.season_signups (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid references dsp.seasons(id) on delete set null,
  submitted      text not null,                 -- "Informazioni cronologiche" come nel foglio
  kind           text not null check (kind in ('official', 'wild_card', 'staff', 'other')),
  kind_text      text,
  first_name     text, last_name text, email text, phone text, ea_id text, discord text,
  unavailability text, wished_roles text,
  raw            jsonb not null default '{}',
  driver_id      uuid references dsp.drivers(id) on delete set null,
  staff_id       uuid references dsp.staff_members(id) on delete set null,
  outcome        text not null,                 -- es. "pilota aggiornato (email, discord)", "pilota nuovo", "da verificare: …"
  created_at     timestamptz not null default now()
);
create unique index if not exists season_signups_uq on dsp.season_signups (season_id, submitted, lower(coalesce(email, '')));
create index if not exists season_signups_driver_idx on dsp.season_signups (driver_id);
create index if not exists season_signups_staff_idx on dsp.season_signups (staff_id);
alter table dsp.season_signups enable row level security;
drop policy if exists season_signups_admin on dsp.season_signups;
create policy season_signups_admin on dsp.season_signups for all to authenticated using (dsp.is_admin()) with check (dsp.is_admin());
revoke all on dsp.season_signups from public, anon, authenticated;
grant select, update, delete on dsp.season_signups to authenticated;
grant all on dsp.season_signups to service_role;

-- 4) telefono confrontabile: solo cifre, senza prefisso internazionale italiano
create or replace function dsp.norm_phone(p text) returns text language sql immutable set search_path = dsp, public as $$
  select case
    when d is null or d = '' then null
    when d like '0039%' then substr(d, 5)
    when d like '39%' and length(d) = 12 then substr(d, 3)
    else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;
revoke all on function dsp.norm_phone(text) from public, anon;
grant execute on function dsp.norm_phone(text) to authenticated, service_role;

-- 5) importazione: p_rows = elenco di risposte già lette dal foglio (chiavi: submitted, type, first, last, email,
--    phone, ea, discord, unavailability, roles, raw). Le risposte già importate si saltano.
create or replace function dsp.signups_import(p_season uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = dsp, public as $$
declare
  r jsonb; v_kind text; v_first text; v_last text; v_full text; v_email text; v_phone text; v_phone_n text;
  v_ea text; v_disc text; v_disc_id text; v_disc_user text; v_roles text[]; ids uuid[]; how text[];
  d uuid; s uuid; v_out text; v_nick text; n_new int := 0; n_upd int := 0; n_check int := 0; n_staff int := 0; n_skip int := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_email := nullif(lower(trim(r->>'email')), '');
    if coalesce(trim(r->>'submitted'), '') = '' then continue; end if;
    if exists (select 1 from dsp.season_signups x where x.season_id is not distinct from p_season and x.submitted = trim(r->>'submitted')
               and lower(coalesce(x.email, '')) = coalesce(v_email, '')) then n_skip := n_skip + 1; continue; end if;

    v_kind := case when lower(r->>'type') like '%wild%' then 'wild_card' when lower(r->>'type') like '%staff%' then 'staff'
                   when lower(r->>'type') like '%pilota%' then 'official' else 'other' end;
    v_first := nullif(trim(regexp_replace(r->>'first', '\s+', ' ', 'g')), '');
    v_last := nullif(trim(regexp_replace(r->>'last', '\s+', ' ', 'g')), '');
    v_full := nullif(trim(coalesce(v_first, '') || ' ' || coalesce(v_last, '')), '');
    v_phone := nullif(trim(r->>'phone'), ''); v_phone_n := dsp.norm_phone(v_phone);
    v_ea := nullif(trim(r->>'ea'), '');
    v_disc := nullif(trim(r->>'discord'), '');
    v_disc_id := case when v_disc ~ '^[0-9]{17,20}$' then v_disc end;
    v_disc_user := case when v_disc_id is null and v_disc is not null then lower(regexp_replace(v_disc, '^@', '')) end;
    v_roles := array(select trim(x) from unnest(string_to_array(coalesce(r->>'roles', ''), ',')) x where trim(x) <> '');

    -- piloti che corrispondono, e per cosa
    select coalesce(array_agg(distinct m.id), '{}'), coalesce(array_agg(distinct m.why), '{}') into ids, how from (
      select dc.driver_id id, 'email' why from dsp.driver_contacts dc where v_email is not null and lower(trim(dc.email)) = v_email
      union all select dc.driver_id, 'telefono' from dsp.driver_contacts dc where v_phone_n is not null and length(v_phone_n) >= 8 and dsp.norm_phone(dc.phone) = v_phone_n
      union all select x.id, 'discord' from dsp.drivers x where v_disc_id is not null and x.discord_user_id = v_disc_id
      union all select x.id, 'discord' from dsp.drivers x where v_disc_user is not null and lower(x.discord_username) = v_disc_user
      union all select x.id, 'ID EA' from dsp.drivers x where v_ea is not null and (lower(x.nickname) = lower(v_ea) or lower(x.registered_nickname) = lower(v_ea))
      union all select a.driver_id, 'ID EA' from dsp.driver_aliases a where v_ea is not null and lower(a.alias) = lower(v_ea)
      union all select x.id, 'nome e cognome' from dsp.drivers x where v_first is not null and v_last is not null
        and lower(regexp_replace(trim(x.full_name), '\s+', ' ', 'g')) in (lower(v_first || ' ' || v_last), lower(v_last || ' ' || v_first))
    ) m;

    d := null; s := null; v_out := '';
    if cardinality(ids) > 1 then
      v_out := 'da verificare: ' || cardinality(ids) || ' piloti possibili (' || array_to_string(how, ', ') || ')';
      n_check := n_check + 1;
    elsif cardinality(ids) = 1 then
      d := ids[1];
      begin
        update dsp.drivers x set
          full_name = coalesce(nullif(trim(x.full_name), ''), v_full),
          discord_user_id = coalesce(x.discord_user_id, case when not exists (select 1 from dsp.drivers y where y.discord_user_id = v_disc_id) then v_disc_id end),
          discord_username = coalesce(nullif(x.discord_username, ''), v_disc_user),
          registered_nickname = coalesce(nullif(x.registered_nickname, ''), v_ea),
          active = case when v_kind in ('official', 'wild_card') then true else x.active end,
          games = case when 'f1' = any(x.games) then x.games else array_append(x.games, 'f1') end
        where x.id = d;
        if v_email is not null or v_phone is not null then
          insert into dsp.driver_contacts (driver_id, email, phone) values (d, v_email, v_phone)
          on conflict (driver_id) do update set email = coalesce(excluded.email, dsp.driver_contacts.email),
                                                phone = coalesce(excluded.phone, dsp.driver_contacts.phone);
        end if;
        if v_ea is not null and not exists (select 1 from dsp.drivers x where x.id = d and lower(x.nickname) = lower(v_ea)) then
          insert into dsp.driver_aliases (driver_id, alias) values (d, v_ea) on conflict do nothing;
        end if;
      end;
      v_out := 'pilota aggiornato (riconosciuto da ' || array_to_string(how, ', ') || ')';
      n_upd := n_upd + 1;
    elsif v_kind in ('official', 'wild_card') and (v_ea is not null or v_full is not null) then
      v_nick := coalesce(v_ea, v_full);
      if exists (select 1 from dsp.drivers x where lower(x.nickname) = lower(v_nick)) then v_nick := v_nick || ' (' || coalesce(v_last, 'nuovo') || ')'; end if;
      insert into dsp.drivers (nickname, full_name, registered_nickname, discord_user_id, discord_username, active, games, notes)
      values (v_nick, v_full, v_ea, case when not exists (select 1 from dsp.drivers y where y.discord_user_id = v_disc_id) then v_disc_id end,
              v_disc_user, true, array['f1'],
              'Aggiunto dal modulo iscrizioni (' || trim(r->>'submitted') || ', ' || coalesce(r->>'type', '') || ')')
      returning id into d;
      if v_email is not null or v_phone is not null then
        insert into dsp.driver_contacts (driver_id, email, phone) values (d, v_email, v_phone);
      end if;
      v_out := 'pilota nuovo aggiunto all''anagrafica';
      n_new := n_new + 1;
    else
      v_out := 'nessun pilota collegato';
    end if;

    -- staff: chi si iscrive come staff o indica un ruolo
    if v_kind = 'staff' or cardinality(v_roles) > 0 then
      select x.id into s from dsp.staff_members x
       where (v_email is not null and lower(x.email) = v_email)
          or (v_phone_n is not null and length(v_phone_n) >= 8 and dsp.norm_phone(x.phone) = v_phone_n)
          or (v_disc is not null and lower(x.discord) = lower(v_disc))
          or (v_full is not null and lower(x.full_name) = lower(v_full))
       order by x.created_at limit 1;
      if s is null then
        insert into dsp.staff_members (full_name, roles, email, phone, discord, ea_id, driver_id, notes)
        values (coalesce(v_full, v_ea, v_disc, 'senza nome'), v_roles, v_email, v_phone, v_disc, v_ea, d,
                'Dal modulo iscrizioni (' || trim(r->>'submitted') || ')')
        returning id into s;
      else
        update dsp.staff_members x set
          roles = array(select distinct unnest(x.roles || v_roles)),
          email = coalesce(v_email, x.email), phone = coalesce(v_phone, x.phone), discord = coalesce(v_disc, x.discord),
          ea_id = coalesce(v_ea, x.ea_id), driver_id = coalesce(x.driver_id, d), active = true
        where x.id = s;
      end if;
      v_out := v_out || '; staff: ' || coalesce(nullif(array_to_string(v_roles, ', '), ''), 'ruolo da assegnare');
      n_staff := n_staff + 1;
    end if;

    insert into dsp.season_signups (season_id, submitted, kind, kind_text, first_name, last_name, email, phone, ea_id, discord,
                                    unavailability, wished_roles, raw, driver_id, staff_id, outcome)
    values (p_season, trim(r->>'submitted'), v_kind, r->>'type', v_first, v_last, v_email, v_phone, v_ea, v_disc,
            nullif(trim(r->>'unavailability'), ''), nullif(trim(r->>'roles'), ''), coalesce(r->'raw', '{}'::jsonb), d, s, v_out);
  end loop;
  return jsonb_build_object('nuovi', n_new, 'aggiornati', n_upd, 'da_verificare', n_check, 'staff', n_staff, 'gia_importate', n_skip);
end $$;
revoke all on function dsp.signups_import(uuid, jsonb) from public, anon, authenticated;
grant execute on function dsp.signups_import(uuid, jsonb) to service_role;

-- 6) controllo automatico ogni 15 minuti (la funzione non fa nulla se le impostazioni sono spente)
select cron.unschedule(jobid) from cron.job where jobname = 'dsp-iscrizioni-sync';
select cron.schedule('dsp-iscrizioni-sync', '11-59/15 * * * *', $job$
  select net.http_post(
    url := replace((select function_url from dsp.twitch_private where id = 1), '/twitch', '/iscrizioni-sync'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dsp-cron', (select cron_token from dsp.twitch_private where id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000)
$job$);
