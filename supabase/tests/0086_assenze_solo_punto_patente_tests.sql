-- Test 0086: assenze non segnalate = solo 1 punto patente, annullamento entro le 20:00. Termina con un errore voluto.
-- Il comportamento con gare e risultati è nei test 0011 (punto 06) e 0065 (punto 5), rieseguiti dopo questa migrazione.
do $$
declare r text[] := '{}'; t text; f text;
begin
  select content into t from dsp.regulations where key = 'campionati';
  r := r || ((case when t like '%entro le 20:00 del giorno di gara; cancellabile entro la stessa ora%' and t not like '%entro le 21:00%' then 'OK     ' else 'FALLITO' end) || ' 1 regolamento 5.1: annullamento entro le 20:00');
  foreach f in array array['dsp.absence_proposals(uuid, uuid)', 'dsp.absence_auto_sanctions(uuid)'] loop
    t := pg_get_functiondef(f::regprocedure);
    r := r || ((case when t !~ 'unannounced_no > 1' and t !~ 'c\.prior > 0' and has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') then 'OK     ' else 'FALLITO' end) || ' 2 niente ultima posizione, permessi invariati: ' || f);
  end loop;
  raise exception E'\n=== RISULTATO TEST ASSENZE SOLO PUNTO PATENTE (errore voluto) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
