-- =====================================================================
-- DSP eSport Manager - MIGRAZIONE 0039 - PERMESSI DELLE FUNZIONI
--
-- In Postgres una funzione nuova è eseguibile da tutti (PUBLIC) finché non
-- si toglie il permesso. La 0001 lo toglieva alle funzioni di allora; alcune
-- funzioni aggiunte dopo sono rimaste aperte:
--
-- * admin_set_judge_categories (0027) doveva essere solo per la funzione
--   server admin-users, che controlla chi è l'utente prima di chiamarla.
--   Essendo aperta, un collaboratore poteva chiamarla direttamente passando
--   l'id di un amministratore (che vede, per esempio, in "granted_by" delle
--   proprie righe) e così togliersi il limite di categoria da giudice o
--   cambiarlo ad altri, con il registro operazioni a nome dell'amministratore.
--
-- * driver_request_list, driver_request_decide, is_driver, my_driver_id (0020)
--   erano già eseguibili dagli utenti collegati come previsto: qui si toglie
--   solo il "tutti" in più, per pulizia (nessun cambiamento per l'app).
--
-- Nessun dato viene modificato. Si può eseguire più volte.
-- =====================================================================

revoke all on function dsp.admin_set_judge_categories(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function dsp.admin_set_judge_categories(uuid, uuid, jsonb, text) to service_role;

revoke all on function dsp.driver_request_list() from public, anon;
revoke all on function dsp.driver_request_decide(uuid, boolean, uuid, text, text) from public, anon;
revoke all on function dsp.is_driver() from public, anon;
revoke all on function dsp.my_driver_id() from public, anon;
grant execute on function dsp.driver_request_list() to authenticated;
grant execute on function dsp.driver_request_decide(uuid, boolean, uuid, text, text) to authenticated;
grant execute on function dsp.is_driver() to authenticated;
grant execute on function dsp.my_driver_id() to authenticated;

-- Controllo: deve rispondere "nessuna"
select coalesce(string_agg(p.proname, ', '), 'nessuna') as funzioni_con_privilegi_aperte_a_tutti
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace
 where s.nspname = 'dsp' and p.prosecdef and p.prorettype <> 'trigger'::regtype
   and (p.proacl is null or p.proacl::text ~ '(^\{|,)=X/');
