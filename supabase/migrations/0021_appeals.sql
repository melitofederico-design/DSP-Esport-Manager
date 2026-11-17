-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0021 - RECLAMI E RICORSI
-- =====================================================================
-- Il pilota coinvolto in una decisione dei giudici (solo lui) può presentare
-- un reclamo entro 48 ore dalla decisione. Lo staff lo esamina e risponde
-- (accolto / respinto, con una nota); se accolto la decisione va comunque
-- corretta o annullata a mano in Race Control / Penalità, come già oggi.

create table if not exists dsp.appeals (
  id           uuid primary key default gen_random_uuid(),
  decision_id  uuid not null unique references dsp.decisions(id) on delete cascade,
  driver_id    uuid not null references dsp.drivers(id) on delete cascade,
  text         text not null,
  media_urls   text[] not null default '{}',
  status       text not null default 'open' check (status in ('open', 'upheld', 'rejected')),
  response     text,
  decided_by   uuid,
  decided_at   timestamptz,
  filed_at     timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      integer not null default 1
);
create index if not exists appeals_driver_idx on dsp.appeals (driver_id);

alter table dsp.appeals enable row level security;

create trigger appeals_touch before update on dsp.appeals
  for each row execute function dsp.touch_row();
create trigger appeals_audit after insert or update or delete on dsp.appeals
  for each row execute function dsp.audit_row('appeals');

-- Quando lo staff decide (status passa da "open" a un esito), si registra da sola chi e quando
create or replace function dsp.appeal_decided_fill() returns trigger
language plpgsql security definer set search_path = dsp, public as $$
begin
  if new.status <> 'open' and old.status = 'open' then
    new.decided_by := auth.uid();
    new.decided_at := now();
  end if;
  return new;
end $$;
create trigger appeals_decided before update on dsp.appeals
  for each row execute function dsp.appeal_decided_fill();

create policy appeals_select on dsp.appeals for select to authenticated
  using (dsp.has_permission('appeals', 'view') or driver_id = dsp.my_driver_id());
create policy appeals_insert on dsp.appeals for insert to authenticated
  with check (dsp.has_permission('appeals', 'create'));
create policy appeals_update on dsp.appeals for update to authenticated
  using (dsp.has_permission('appeals', 'update')) with check (dsp.has_permission('appeals', 'update'));
create policy appeals_delete on dsp.appeals for delete to authenticated
  using (dsp.has_permission('appeals', 'delete'));

revoke all on dsp.appeals from public, anon;
grant select, insert, update, delete on dsp.appeals to authenticated;
grant all on dsp.appeals to service_role;

-- ---------------------------------------------------------------- il pilota presenta il reclamo
create or replace function dsp.pilota_submit_appeal(p_decision uuid, p_text text, p_media text[] default '{}') returns uuid
language plpgsql security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require(); dec dsp.decisions; v_id uuid;
begin
  select * into dec from dsp.decisions where id = p_decision;
  if dec.id is null or dec.driver_id <> d then raise exception 'Puoi reclamare solo le decisioni che ti riguardano'; end if;
  if dec.status <> 'active' then raise exception 'Questa decisione non è più attiva'; end if;
  if now() > dec.decided_at + interval '48 hours' then
    raise exception 'Sono passate più di 48 ore dalla decisione: il reclamo non è più possibile';
  end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'Scrivi il motivo del reclamo'; end if;
  if exists (select 1 from unnest(coalesce(p_media, '{}')) u where u !~ '^https?://') then
    raise exception 'I link devono iniziare con https://';
  end if;
  insert into dsp.appeals (decision_id, driver_id, text, media_urls) values (p_decision, d, trim(p_text), coalesce(p_media, '{}'))
  on conflict (decision_id) do nothing
  returning id into v_id;
  if v_id is null then raise exception 'Hai già presentato un reclamo per questa decisione'; end if;
  return v_id;
end $$;
revoke all on function dsp.pilota_submit_appeal(uuid, text, text[]) from public, anon;
grant execute on function dsp.pilota_submit_appeal(uuid, text, text[]) to authenticated;

-- ---------------------------------------------------------------- pilota_licence(): aggiunge il reclamo a ogni decisione
create or replace function dsp.pilota_licence() returns jsonb
language plpgsql stable security definer set search_path = dsp, public as $$
declare d uuid := dsp.pilota_require();
begin
  return jsonb_build_object(
    'movements', coalesce((select jsonb_agg(jsonb_build_object('created_at', m.created_at, 'delta', m.delta, 'kind', m.kind, 'reason', m.reason, 'season', se.name)
                                            order by m.created_at desc)
                           from dsp.licence_movements m left join dsp.seasons se on se.id = m.season_id where m.driver_id = d), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'decided_at', x.decided_at, 'outcome', x.outcome, 'time_penalty_seconds', x.time_penalty_seconds,
          'position_penalty', x.position_penalty, 'disqualified', x.disqualified, 'licence_points', x.licence_points,
          'warning', x.warning, 'reprimand', x.reprimand, 'back_of_grid_next', x.back_of_grid_next,
          'standings_points', x.standings_points, 'reason', x.reason, 'round', e.round_number, 'event', e.title,
          'category_code', ca.code, 'report_code', ir.code,
          'can_appeal', x.status = 'active' and now() <= x.decided_at + interval '48 hours'
                        and not exists (select 1 from dsp.appeals ap where ap.decision_id = x.id),
          'appeal_deadline', x.decided_at + interval '48 hours',
          'appeal', (select jsonb_build_object('id', ap.id, 'status', ap.status, 'text', ap.text, 'media_urls', ap.media_urls,
                                                'response', ap.response, 'filed_at', ap.filed_at, 'decided_at', ap.decided_at)
                     from dsp.appeals ap where ap.decision_id = x.id))
          order by x.decided_at desc)
        from dsp.decisions x left join dsp.events e on e.id = x.event_id left join dsp.categories ca on ca.id = x.category_id
        left join dsp.incident_reports ir on ir.id = x.report_id
        where x.driver_id = d and x.status = 'active'), '[]'::jsonb));
end $$;
