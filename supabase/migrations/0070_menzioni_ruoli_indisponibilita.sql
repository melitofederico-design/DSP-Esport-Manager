-- =====================================================================
-- 0070 – Messaggio delle indisponibilità su Discord: menzione dei ruoli di categoria
-- (scelta DSP del 10/12/2026). Per ogni categoria il nome del ruolo Discord da avvisare
-- (es. {"F1": "categoria F1", "F2": "categoria f2"}) o direttamente il suo id.
-- Il bot (discord-bot) cerca l'id tra i ruoli del server e lo menziona in cima al messaggio
-- della settimana: Discord avvisa solo alla pubblicazione, non agli aggiornamenti dell'elenco.
-- Vuoto = nessuna menzione (come prima). Rieseguibile.
-- =====================================================================
alter table dsp.availability_settings
  add column if not exists mention_roles jsonb not null default '{}'::jsonb;

do $$ begin
  alter table dsp.availability_settings
    add constraint availability_settings_mention_roles_obj check (jsonb_typeof(mention_roles) = 'object');
exception when duplicate_object then null; end $$;

comment on column dsp.availability_settings.mention_roles is
  'Ruoli Discord da menzionare nel messaggio delle indisponibilità, per codice categoria: nome del ruolo o id.';
