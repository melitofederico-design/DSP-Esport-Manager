-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0018 - AGGIORNAMENTI DELL'APP
-- * Le versioni pubblicate (installer) stanno in uno spazio PRIVATO di
--   Supabase (bucket "aggiornamenti"): le carica solo GitHub, con un codice
--   segreto, passando dalla funzione server "aggiornamenti".
-- * Dall'app, "Cerca aggiornamenti" chiede l'ultima versione: chi è collegato
--   riceve un link temporaneo per scaricarla.
-- Si può rieseguire.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('aggiornamenti', 'aggiornamenti', false, 104857600)
on conflict (id) do nothing;

create table if not exists dsp.app_releases (
  version       text primary key check (version ~ '^\d+\.\d+\.\d+$'),
  notes         text,
  storage_path  text not null,
  size_bytes    bigint,
  published     boolean not null default false,
  published_at  timestamptz,
  created_at    timestamptz not null default now()
);
alter table dsp.app_releases enable row level security;
drop policy if exists app_releases_select on dsp.app_releases;
create policy app_releases_select on dsp.app_releases for select to authenticated using (published and dsp.is_active_user());
revoke all on dsp.app_releases from public, anon, authenticated;
grant select on dsp.app_releases to authenticated;
grant all on dsp.app_releases to service_role;

-- Ordine "vero" delle versioni (0.10.0 viene dopo 0.9.1)
create or replace function dsp.version_key(v text) returns int[]
language sql immutable as $$ select array(select x::int from unnest(string_to_array(v, '.')) x) $$;

select to_regclass('dsp.app_releases') is not null as versioni,
       exists (select 1 from storage.buckets where id = 'aggiornamenti') as spazio_privato;
