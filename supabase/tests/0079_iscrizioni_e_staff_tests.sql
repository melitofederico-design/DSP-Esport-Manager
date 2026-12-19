-- =====================================================================
-- TEST ISCRIZIONI DAL MODULO E STAFF (migrazione 0079)
-- Dati finti, termina con un "errore voluto" che annulla tutto.
-- =====================================================================
do $$
declare
  r text[] := '{}'; res jsonb; d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid(); d3 uuid := gen_random_uuid();
  n int; v text; s1 uuid;
begin
  insert into dsp.drivers (id, nickname, full_name, active) values
    (d1, 'ZZ_Esistente', null, false), (d2, 'ZZ_Omonimo1', 'Mario Bianchi', true), (d3, 'ZZ_Omonimo2', 'Mario Bianchi', true);
  insert into dsp.driver_contacts (driver_id, email, phone) values (d1, 'zz.esistente@example.com', '+39 333 1234567');

  res := dsp.signups_import(null, jsonb_build_array(
    jsonb_build_object('submitted', '01/01/2099 10.00.00', 'type', 'Pilota Ufficiale', 'first', 'Zeta', 'last', 'Esistente',
                       'email', 'ZZ.Esistente@example.com', 'phone', '3331234567', 'ea', 'ZZ_EA_Esistente', 'discord', '123456789012345678'),
    jsonb_build_object('submitted', '01/01/2099 10.05.00', 'type', 'Wild Card', 'first', 'Nuovo', 'last', 'Pilota',
                       'email', 'zz.nuovo@example.com', 'phone', '3470000000', 'ea', 'ZZ_EA_Nuovo', 'discord', 'zz_nuovo'),
    jsonb_build_object('submitted', '01/01/2099 10.10.00', 'type', 'Pilota Ufficiale', 'first', 'Mario', 'last', 'Bianchi'),
    jsonb_build_object('submitted', '01/01/2099 10.15.00', 'type', 'Staff', 'first', 'Sara', 'last', 'Staffetta',
                       'email', 'zz.staff@example.com', 'roles', 'Commento (regia), Addetto inviti')));

  r := r || ((case when (res->>'aggiornati')::int = 1 and (res->>'nuovi')::int = 1 and (res->>'da_verificare')::int = 1 and (res->>'staff')::int = 1
             then 'OK     ' else 'FALLITO' end) || ' 1 conteggi: 1 aggiornato, 1 nuovo, 1 da verificare, 1 staff ' || res::text);

  select count(*) into n from dsp.drivers where id = d1 and full_name = 'Zeta Esistente' and active and discord_user_id = '123456789012345678';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 2 pilota esistente: nome, discord e attivo aggiornati');
  select count(*) into n from dsp.driver_aliases where driver_id = d1 and alias = 'ZZ_EA_Esistente';
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 3 ID EA salvato come nome alternativo');

  select count(*) into n from dsp.drivers x join dsp.driver_contacts c on c.driver_id = x.id
   where x.nickname = 'ZZ_EA_Nuovo' and x.full_name = 'Nuovo Pilota' and c.email = 'zz.nuovo@example.com' and 'f1' = any(x.games);
  r := r || ((case when n = 1 then 'OK     ' else 'FALLITO' end) || ' 4 pilota nuovo aggiunto con contatti');

  select outcome into v from dsp.season_signups where submitted = '01/01/2099 10.10.00';
  r := r || ((case when v like 'da verificare%' then 'OK     ' else 'FALLITO' end) || ' 5 omonimi: nessuna modifica, da verificare');

  select id into s1 from dsp.staff_members where email = 'zz.staff@example.com' and roles @> array['Commento (regia)', 'Addetto inviti'];
  r := r || ((case when s1 is not null then 'OK     ' else 'FALLITO' end) || ' 6 staff con i ruoli');

  res := dsp.signups_import(null, jsonb_build_array(jsonb_build_object('submitted', '01/01/2099 10.05.00', 'type', 'Wild Card', 'email', 'zz.nuovo@example.com')));
  r := r || ((case when (res->>'gia_importate')::int = 1 then 'OK     ' else 'FALLITO' end) || ' 7 risposta già importata: saltata');

  r := r || ((case when not has_function_privilege('authenticated', 'dsp.signups_import(uuid,jsonb)', 'execute')
                     and not has_function_privilege('anon', 'dsp.signups_import(uuid,jsonb)', 'execute') then 'OK     ' else 'FALLITO' end) || ' 8 importazione riservata alla funzione server');
  r := r || ((case when dsp.norm_phone('+39 333 123 4567') = '3331234567' and dsp.norm_phone('0039 333-1234567') = '3331234567' then 'OK     ' else 'FALLITO' end) || ' 9 telefoni confrontati senza prefisso');

  raise exception E'\n=== RISULTATO TEST ISCRIZIONI E STAFF (errore voluto: dati di prova annullati) ===\n%\n=== FINE ===', array_to_string(r, E'\n');
end $$;
