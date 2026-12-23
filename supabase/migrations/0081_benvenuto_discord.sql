-- =====================================================================
-- 0081 – Messaggio di benvenuto in #benvenuto (approvato da DSP il 23/12/2026)
-- Il bot saluta una volta sola chi entra dopo "welcome_since" (vuoto = spento). Si registra solo l'id Discord.
-- =====================================================================
alter table dsp.discord_ingresso_settings add column if not exists welcome_since timestamptz;

create table if not exists dsp.discord_benvenuti (
  user_id text primary key,
  sent_at timestamptz not null default now()
);
alter table dsp.discord_benvenuti enable row level security;
revoke all on dsp.discord_benvenuti from public, anon, authenticated;
grant select, insert, delete on dsp.discord_benvenuti to service_role;
