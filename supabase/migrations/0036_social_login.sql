-- 0036 - Accesso con Discord / Google (solo piloti, richiesta DSP 29/11/2026)
-- 1) tabella di passaggio per il ritorno dal browser (solo funzione server)
create table if not exists dsp.oauth_bridge (
  nonce_hash text primary key,
  code       text,
  error      text,
  created_at timestamptz not null default now()
);
alter table dsp.oauth_bridge enable row level security;
revoke all on dsp.oauth_bridge from public, anon, authenticated;
grant all on dsp.oauth_bridge to service_role;

-- 2) un account nato dall'accesso con Discord/Google chiede di diventare pilota (lo staff approva come sempre)
create or replace function dsp.request_driver_access(p_nickname text, p_platform text default null, p_message text default null)
returns uuid language plpgsql security definer set search_path = dsp, public as $$
declare uid uuid := auth.uid(); p dsp.profiles; nick text := regexp_replace(trim(coalesce(p_nickname, '')), '\s+', ' ', 'g'); rid uuid;
begin
  if uid is null then raise exception 'Non autenticato'; end if;
  select * into p from dsp.profiles where id = uid;
  if p.id is null or p.active or p.role = 'admin' then raise exception 'Questo account non può inviare una richiesta'; end if;
  if char_length(nick) < 2 or char_length(nick) > 40 then raise exception 'Scrivi il tuo nickname (da 2 a 40 caratteri).'; end if;
  if exists (select 1 from dsp.driver_requests where profile_id = uid) then raise exception 'Hai già inviato una richiesta'; end if;
  if (select count(*) from dsp.driver_requests where created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'Troppe richieste in questo momento: riprova tra qualche minuto.';
  end if;
  insert into dsp.driver_requests (profile_id, requested_nickname, platform, message)
  values (uid, nick, case when p_platform in ('PC', 'PlayStation', 'Xbox') then p_platform end, nullif(left(trim(coalesce(p_message, '')), 500), ''))
  returning id into rid;
  return rid;
end $$;
revoke all on function dsp.request_driver_access(text, text, text) from public, anon;
grant execute on function dsp.request_driver_access(text, text, text) to authenticated;
