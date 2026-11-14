-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0002 - GESTIONALE SPORTIVO (Fase 2)
-- Giochi, campionati, stagioni, categorie, team, piloti, iscrizioni,
-- circuiti, calendario/eventi.
--
-- PRINCIPI
--  * Multi-gioco: ogni campionato appartiene a un gioco (F1, Le Mans Ultimate...).
--  * Gli AMMINISTRATORI possono modificare QUALSIASI dato, sempre:
--    nessun campo è "bloccato". Le uniche regole nel database sono quelle di
--    integrità tecnica (es. una categoria deve appartenere al campionato
--    giusto). Tutto ciò che è "attenzione" (numeri doppi, patente fuori 0-8,
--    più di 2 piloti per team...) è solo un AVVISO nell'app, mai un divieto.
--  * Ogni modifica finisce nel registro operazioni (dsp.audit_log).
--  * I guest hanno i permessi che l'admin assegna (vedi/crea/modifica/elimina).
-- Si può rieseguire senza danni (idempotente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. FUNZIONI DI SUPPORTO
-- ---------------------------------------------------------------------
create or replace function dsp.is_active_user() returns boolean
language sql stable security definer set search_path = dsp, public as $$
  select exists (select 1 from dsp.profiles p where p.id = auth.uid() and p.active);
$$;

-- Registro dei dati iniziali già caricati (per non ricaricarli e non
-- sovrascrivere mai le modifiche fatte a mano dagli amministratori).
create table if not exists dsp.seed_log (
  name       text primary key,
  applied_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. TABELLE
-- ---------------------------------------------------------------------
create table if not exists dsp.games (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

create table if not exists dsp.championships (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references dsp.games(id) on delete restrict,
  name        text not null,
  description text,
  status      text not null default 'active' check (status in ('draft','active','archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  unique (game_id, name)
);

create table if not exists dsp.seasons (
  id                uuid primary key default gen_random_uuid(),
  championship_id   uuid not null references dsp.championships(id) on delete restrict,
  name              text not null,
  status            text not null default 'active' check (status in ('draft','active','archived')),
  starts_on         date,
  ends_on           date,
  race_start_time   time,           -- orario di partenza gara (ora italiana)
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  version           integer not null default 1,
  unique (championship_id, name)
);

create table if not exists dsp.categories (
  id              uuid primary key default gen_random_uuid(),
  championship_id uuid not null references dsp.championships(id) on delete restrict,
  code            text not null,     -- es. F1, F2, F3
  name            text not null,
  logo_key        text,              -- logo incluso nell'app (f1, f2...)
  sort_order      integer not null default 0,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         integer not null default 1,
  unique (championship_id, code)
);

create table if not exists dsp.teams (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references dsp.games(id) on delete restrict,
  name        text not null,
  short_name  text,
  color       text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  active      boolean not null default true,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1,
  unique (game_id, name)
);

-- Anagrafica piloti: una persona, valida per tutti i giochi e le stagioni.
create table if not exists dsp.drivers (
  id                  uuid primary key default gen_random_uuid(),
  nickname            text not null,
  full_name           text,
  platform            text check (platform is null or platform in ('PC','PlayStation','Xbox')),
  licence_points      integer,       -- saldo patente a punti attuale (regolamento: 5 iniziali, max 8; nessun blocco)
  registration_ref    text,          -- n. registrazione del modulo iscrizione
  registered_nickname text,          -- testo originale del campo "Nickname" del modulo
  discord_username    text,          -- utente Discord (per la futura integrazione col server DSP)
  active              boolean not null default true,
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             integer not null default 1
);
create unique index if not exists drivers_nickname_uq on dsp.drivers (lower(nickname));

create table if not exists dsp.circuits (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  country     text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     integer not null default 1
);

-- Iscrizione di un pilota (o di un posto vacante) a una categoria in una stagione.
create table if not exists dsp.entries (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references dsp.seasons(id) on delete restrict,
  category_id  uuid not null references dsp.categories(id) on delete restrict,
  driver_id    uuid references dsp.drivers(id) on delete restrict,   -- NULL = sedile vacante
  team_id      uuid references dsp.teams(id) on delete restrict,
  race_number  integer,
  status       text not null default 'active' check (status in ('active','vacant','withdrawn')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1
);
create unique index if not exists entries_driver_uq
  on dsp.entries (season_id, category_id, driver_id) where driver_id is not null;
create index if not exists entries_team_idx on dsp.entries (team_id);

create table if not exists dsp.events (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references dsp.seasons(id) on delete restrict,
  category_id  uuid references dsp.categories(id) on delete restrict,  -- NULL = tutte le categorie
  round_number integer,
  kind         text not null default 'race' check (kind in ('race','test','break','show','other')),
  has_sprint   boolean not null default false,
  title        text not null,
  circuit_id   uuid references dsp.circuits(id) on delete restrict,
  starts_on    date not null,
  ends_on      date,
  start_time   time,
  status       text not null default 'scheduled' check (status in ('scheduled','completed','postponed','cancelled')),
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1,
  check (ends_on is null or ends_on >= starts_on)
);
create index if not exists events_season_idx on dsp.events (season_id, starts_on);

-- ---------------------------------------------------------------------
-- 3. INTEGRITÀ TECNICA (non sono regole sportive)
-- ---------------------------------------------------------------------
create or replace function dsp.check_scope() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
declare v_champ uuid; v_game uuid;
begin
  select s.championship_id into v_champ from dsp.seasons s where s.id = new.season_id;

  if new.category_id is not null
     and not exists (select 1 from dsp.categories c
                     where c.id = new.category_id and c.championship_id = v_champ) then
    raise exception 'La categoria scelta non appartiene al campionato di questa stagione';
  end if;

  if tg_table_name = 'entries' then
    if new.team_id is not null then
      select ch.game_id into v_game from dsp.championships ch where ch.id = v_champ;
      if not exists (select 1 from dsp.teams t where t.id = new.team_id and t.game_id = v_game) then
        raise exception 'Il team scelto appartiene a un altro gioco';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists entries_scope on dsp.entries;
create trigger entries_scope before insert or update on dsp.entries
  for each row execute function dsp.check_scope();
drop trigger if exists events_scope on dsp.events;
create trigger events_scope before insert or update on dsp.events
  for each row execute function dsp.check_scope();

-- ---------------------------------------------------------------------
-- 4. VERSIONE, REGISTRO OPERAZIONI, RLS (uguali per tutte le tabelle)
--    tabella -> modulo dei permessi
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select * from (values
      ('games',         'championships'),
      ('championships', 'championships'),
      ('seasons',       'championships'),
      ('categories',    'categories'),
      ('teams',         'teams'),
      ('drivers',       'drivers'),
      ('entries',       'drivers'),
      ('circuits',      'calendar'),
      ('events',        'calendar')
    ) as v(t, m)
  loop
    execute format('alter table dsp.%I enable row level security', r.t);

    execute format('drop trigger if exists %I on dsp.%I', r.t || '_touch', r.t);
    execute format('create trigger %I before update on dsp.%I for each row execute function dsp.touch_row()',
                   r.t || '_touch', r.t);

    execute format('drop trigger if exists %I on dsp.%I', r.t || '_audit', r.t);
    execute format('create trigger %I after insert or update or delete on dsp.%I for each row execute function dsp.audit_row(%L)',
                   r.t || '_audit', r.t, r.m);

    execute format('drop policy if exists %I on dsp.%I', r.t || '_select', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_insert', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_update', r.t);
    execute format('drop policy if exists %I on dsp.%I', r.t || '_delete', r.t);

    -- I giochi si leggono da qualunque utente attivo (servono al selettore);
    -- si scrivono solo da amministratori. Le altre tabelle seguono i permessi del modulo.
    if r.t = 'games' then
      execute 'create policy games_select on dsp.games for select to authenticated using (dsp.is_active_user())';
      execute 'create policy games_insert on dsp.games for insert to authenticated with check (dsp.is_admin())';
      execute 'create policy games_update on dsp.games for update to authenticated using (dsp.is_admin()) with check (dsp.is_admin())';
      execute 'create policy games_delete on dsp.games for delete to authenticated using (dsp.is_admin())';
    else
      execute format('create policy %I on dsp.%I for select to authenticated using (dsp.has_permission(%L, ''view''))',
                     r.t || '_select', r.t, r.m);
      execute format('create policy %I on dsp.%I for insert to authenticated with check (dsp.has_permission(%L, ''create''))',
                     r.t || '_insert', r.t, r.m);
      execute format('create policy %I on dsp.%I for update to authenticated using (dsp.has_permission(%L, ''update'')) with check (dsp.has_permission(%L, ''update''))',
                     r.t || '_update', r.t, r.m, r.m);
      execute format('create policy %I on dsp.%I for delete to authenticated using (dsp.has_permission(%L, ''delete''))',
                     r.t || '_delete', r.t, r.m);
    end if;
  end loop;
end $$;

alter table dsp.seed_log enable row level security;   -- nessuna policy: solo il server/SQL Editor la usa

-- ---------------------------------------------------------------------
-- 5. PRIVILEGI
-- ---------------------------------------------------------------------
revoke all on dsp.games, dsp.championships, dsp.seasons, dsp.categories, dsp.teams,
              dsp.drivers, dsp.circuits, dsp.entries, dsp.events, dsp.seed_log
  from public, anon, authenticated;

grant select, insert, update, delete
  on dsp.games, dsp.championships, dsp.seasons, dsp.categories, dsp.teams,
     dsp.drivers, dsp.circuits, dsp.entries, dsp.events
  to authenticated;

grant all on dsp.games, dsp.championships, dsp.seasons, dsp.categories, dsp.teams,
             dsp.drivers, dsp.circuits, dsp.entries, dsp.events, dsp.seed_log
  to service_role;

revoke all on function dsp.is_active_user() from public, anon;
revoke all on function dsp.check_scope()    from public, anon, authenticated;
grant execute on function dsp.is_active_user() to authenticated;

-- Fine migrazione 0002
