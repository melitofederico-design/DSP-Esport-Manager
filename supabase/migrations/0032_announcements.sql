-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0032 - COMUNICATI
-- Richiesta DSP del 26/11/2026: gli amministratori scrivono un comunicato
-- (numero progressivo, tipo, titolo, testo con elenchi e grassetto, gara/categoria
-- collegate, firma) e lo pubblicano su Discord da Esportazioni con il template DSP.
-- * Nuovo modulo permessi "announcements"; nuovo contenuto Discord "announcements".
-- =====================================================================
alter table dsp.permissions drop constraint if exists permissions_module_check;
alter table dsp.permissions add constraint permissions_module_check check (module in (
  'championships','categories','drivers','teams','calendar','results',
  'standings','race_control','penalties','appeals','licenses',
  'regulations','exports','audit','endurance','announcements'));

alter table dsp.discord_channels drop constraint if exists discord_channels_topics_check;
alter table dsp.discord_channels add constraint discord_channels_topics_check
  check (topics <@ array['results','standings','calendar','decisions','stats','live','lmu','announcements']::text[]);

create table if not exists dsp.announcements (
  id               uuid primary key default gen_random_uuid(),
  championship_id  uuid not null references dsp.championships(id) on delete cascade,
  number           integer not null,
  kind             text not null default 'info' check (kind in ('info', 'regolamento', 'penalita', 'urgente')),
  title            text not null check (length(btrim(title)) > 0),
  body             text not null default '',
  category_id      uuid references dsp.categories(id) on delete set null,
  event_id         uuid references dsp.events(id) on delete set null,
  signature        text not null default 'La Direzione Gara · DSP eSport Community',
  issued_on        date not null default current_date,
  discord_posted_at timestamptz,
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  version          integer not null default 1,
  unique (championship_id, number)
);
create index if not exists announcements_champ_idx on dsp.announcements (championship_id, number desc);

-- numero progressivo per campionato (non si decide a mano) e autore
create or replace function dsp.announcements_before_insert() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  select coalesce(max(a.number), 0) + 1 into new.number from dsp.announcements a where a.championship_id = new.championship_id;
  new.created_by := auth.uid();
  return new;
end $$;
create trigger announcements_number before insert on dsp.announcements
  for each row execute function dsp.announcements_before_insert();

alter table dsp.announcements enable row level security;
create trigger announcements_touch before update on dsp.announcements
  for each row execute function dsp.touch_row();
create trigger announcements_audit after insert or update or delete on dsp.announcements
  for each row execute function dsp.audit_row('announcements');

create policy announcements_select on dsp.announcements for select to authenticated
  using (dsp.has_permission('announcements', 'view'));
create policy announcements_insert on dsp.announcements for insert to authenticated
  with check (dsp.has_permission('announcements', 'create'));
create policy announcements_update on dsp.announcements for update to authenticated
  using (dsp.has_permission('announcements', 'update') or dsp.has_permission('exports', 'create'))
  with check (dsp.has_permission('announcements', 'update') or dsp.has_permission('exports', 'create'));
create policy announcements_delete on dsp.announcements for delete to authenticated
  using (dsp.has_permission('announcements', 'delete'));

revoke all on dsp.announcements from public, anon;
grant select, insert, update, delete on dsp.announcements to authenticated;
grant all on dsp.announcements to service_role;
