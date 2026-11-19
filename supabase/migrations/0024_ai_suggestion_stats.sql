-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0024 - TRACCIAMENTO SUGGERIMENTO IA
--
-- Richiesta DSP (19/11/2026, tra i consigli di Claude accettati il 19/11/2026):
-- capire nel tempo se il Suggerimento IA in Race Control viene davvero usato
-- dai giudici o no. Quando si registra una decisione nata da un Suggerimento
-- IA, si salva il collegamento e se i valori sono rimasti uguali o sono stati
-- modificati dal giudice. Un suggerimento generato ma mai collegato a nessuna
-- decisione = ignorato. Nessuna nuova scelta dell'IA: solo un contatore.
-- =====================================================================

alter table dsp.decisions
  add column if not exists ai_suggestion_id uuid references dsp.race_control_ai_suggestions(id) on delete set null,
  add column if not exists ai_suggestion_followed_exactly boolean;

create index if not exists decisions_ai_suggestion_idx on dsp.decisions (ai_suggestion_id);

-- Statistiche aggregate, nessun dato personale: quante proposte, quante usate
-- senza modifiche, quante usate ma modificate, quante mai collegate a una
-- decisione (ignorate). Stesso schema delle altre funzioni pubbliche: la riga
-- esiste sempre, ma è vuota se manca il permesso.
create or replace function dsp.ai_suggestion_stats()
returns table (
  total_suggestions integer,
  used_exact        integer,
  used_modified     integer,
  ignored           integer
)
language sql stable security definer set search_path = dsp, public as $$
  select
    (select count(*) from dsp.race_control_ai_suggestions)::integer,
    (select count(*) from dsp.decisions where ai_suggestion_id is not null and ai_suggestion_followed_exactly)::integer,
    (select count(*) from dsp.decisions where ai_suggestion_id is not null and ai_suggestion_followed_exactly = false)::integer,
    (select count(*) from dsp.race_control_ai_suggestions s
       where not exists (select 1 from dsp.decisions d where d.ai_suggestion_id = s.id))::integer
  where dsp.has_permission('penalties', 'view');
$$;

revoke all on function dsp.ai_suggestion_stats() from public, anon;
grant execute on function dsp.ai_suggestion_stats() to authenticated;
