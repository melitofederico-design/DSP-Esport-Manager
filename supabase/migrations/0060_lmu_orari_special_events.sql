-- =====================================================================
-- 0060 – Le Mans Ultimate: orari degli special events riempiti in automatico
-- La pagina ufficiale non pubblica gli orari di partenza; la funzione "lmu-sync" li legge da
-- LMU Helper (calendario del Discord ufficiale) e li passa qui.
-- Si riempiono SOLO le fasce orarie vuote di eventi "In programma": mai sovrascritte quelle
-- già presenti (scritte dallo staff o scelte dai piloti nelle presenze). Si può rieseguire.
-- =====================================================================
create or replace function dsp.lmu_fill_slots(p_items jsonb) returns int
language plpgsql security definer set search_path = dsp, public as $$
declare it jsonb; n int; total int := 0;
begin
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if jsonb_typeof(it->'slots') <> 'array' or jsonb_array_length(it->'slots') = 0 then continue; end if;
    update dsp.lmu_events x
       set slots = array(select jsonb_array_elements_text(it->'slots'))
     where x.week_start = (it->>'week_start')::date
       and x.status = 'scheduled'
       and cardinality(x.slots) = 0
       -- stesso evento: stessa durata, oppure stesso circuito
       and (x.duration_hours is not distinct from (it->>'duration_hours')::numeric
            or (x.track is not null and lower(x.track) = lower(it->>'track')));
    get diagnostics n = row_count;
    total := total + n;
  end loop;
  return total;
end $$;
revoke all on function dsp.lmu_fill_slots(jsonb) from public, anon, authenticated;
grant execute on function dsp.lmu_fill_slots(jsonb) to service_role;
