-- =====================================================================
-- TEST PREFERENZE DELLE NOTIFICHE PUSH (migrazione 0067)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}';
  a1 uuid; v text[]; n int; ok boolean;
begin
  select id into a1 from dsp.profiles where role = 'admin' and active order by created_at limit 1;

  ok := a1 in (select dsp.push_recipients('admin', 'discord_link'));
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 1 senza preferenze riceve tutto');

  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a1::text, true);
  execute 'set local role authenticated';
  v := dsp.push_set_preferences(array['discord_link', 'sconosciuta', 'discord_link']);
  select count(*) into n from dsp.push_preferences;   -- vede solo la propria riga
  execute 'reset role';
  r := r || ((case when v = array['discord_link'] and n = 1 then 'OK     ' else 'FALLITO' end) || ' 2 salva solo i tipi conosciuti, una volta sola');

  ok := a1 not in (select dsp.push_recipients('admin', 'discord_link')) and a1 in (select dsp.push_recipients('admin', 'driver_request'));
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 3 spenta "nuovo pilota su Discord": non la riceve, le altre sì');

  ok := a1 in (select dsp.push_recipients('admin'));
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 4 senza tipo (notifica di sistema): la riceve');

  begin
    execute 'set local role anon';
    perform dsp.push_set_preferences('{}');
    ok := false;
  exception when insufficient_privilege then ok := true;
  end;
  execute 'reset role';
  r := r || ((case when ok then 'OK     ' else 'FALLITO' end) || ' 5 dall''esterno non si cambia niente');

  raise exception E'\n=== RISULTATO TEST PREFERENZE NOTIFICHE (errore voluto: i dati di prova sono stati annullati) ===\n%\n=== FINE ===',
    array_to_string(r, E'\n');
end $$;
