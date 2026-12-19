-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0077 - UNIONE DI RUOLI DISCORD (registro e fotografia per tornare indietro)
-- (richiesta DSP del 19/12/2026) Il bot unisce "Pilota F1 PC/Xbox/PS" in "Pilota F1" a passi. Qui restano la
-- fotografia di partenza (ruoli dei membri e impostazioni dei canali dei vecchi ruoli) e il passo raggiunto.
-- Solo il bot (service_role) legge e scrive. Si può rieseguire.
-- =====================================================================
create table if not exists dsp.discord_role_merges (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  new_name     text not null,
  old_names    text[] not null,
  guild_id     text not null,
  new_role_id  text,
  old_role_ids text[] not null,
  snapshot     jsonb not null,          -- { members: {id: [ruoli vecchi]}, overwrites: [{channel, role, allow, deny}] }
  step         text not null default 'creato',
  log          text[] not null default '{}'
);
alter table dsp.discord_role_merges enable row level security;
revoke all on dsp.discord_role_merges from public, anon, authenticated;
grant select, insert, update on dsp.discord_role_merges to service_role;
comment on table dsp.discord_role_merges is 'Unione di ruoli Discord fatta dal bot: fotografia di partenza e passi (migrazione 0077).';
