-- =====================================================================
-- 0058 – Salute del sistema: un amministratore può "rendere verde" una voce a mano
-- Per un problema già noto o risolto fuori dall'app (es. segnalazioni decise su Discord):
-- la voce resta verde fino alla scadenza scelta (1-90 giorni), oppure finché non peggiora
-- (gialla segnata verde che diventa rossa → torna rossa). Si può togliere quando si vuole.
-- La logica dei colori è nell'app (src/lib/systemHealth.ts): qui solo la memoria della scelta.
-- Nessun dato esistente viene modificato. Si può eseguire più volte.
-- =====================================================================

create table if not exists dsp.health_acks (
  key        text primary key check (length(key) between 1 and 120),
  level      text not null check (level in ('warn', 'bad')),       -- colore che aveva quando è stata segnata verde
  until      timestamptz not null,
  note       text check (note is null or length(note) <= 300),
  acked_by   uuid,
  acked_name text,
  acked_at   timestamptz not null default now()
);
alter table dsp.health_acks enable row level security;
drop policy if exists health_acks_select on dsp.health_acks;
create policy health_acks_select on dsp.health_acks for select to authenticated using (dsp.is_admin());
revoke all on dsp.health_acks from public, anon;
grant select on dsp.health_acks to authenticated;

create or replace function dsp.health_ack(p_key text, p_level text, p_days int, p_note text default null)
returns void language plpgsql security definer set search_path = dsp, public as $$
begin
  if not dsp.is_admin() then raise exception 'Solo un amministratore può segnare verde una voce'; end if;
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'Durata da 1 a 90 giorni'; end if;
  insert into dsp.health_acks (key, level, until, note, acked_by, acked_name, acked_at)
  values (p_key, p_level, now() + make_interval(days => p_days), nullif(trim(p_note), ''), auth.uid(),
          coalesce((select display_name from dsp.profiles where id = auth.uid()), 'Amministratore'), now())
  on conflict (key) do update set level = excluded.level, until = excluded.until, note = excluded.note,
    acked_by = excluded.acked_by, acked_name = excluded.acked_name, acked_at = excluded.acked_at;
end $$;
revoke all on function dsp.health_ack(text, text, int, text) from public, anon;
grant execute on function dsp.health_ack(text, text, int, text) to authenticated;

create or replace function dsp.health_unack(p_key text)
returns void language plpgsql security definer set search_path = dsp, public as $$
begin
  if not dsp.is_admin() then raise exception 'Solo un amministratore può togliere il verde a mano'; end if;
  delete from dsp.health_acks where key = p_key;
end $$;
revoke all on function dsp.health_unack(text) from public, anon;
grant execute on function dsp.health_unack(text) to authenticated;
