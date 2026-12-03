-- =====================================================================
-- 0049 – Annullare un'operazione dal Registro operazioni (solo amministratori)
--
-- dsp.undo_audit(id, motivo) riporta i dati come erano prima dell'operazione registrata:
--   Modificato → rimette i valori di prima, solo nei campi che quell'operazione aveva cambiato;
--   Eliminato  → ricrea la riga cancellata;
--   Creato     → cancella la riga creata.
-- Per non perdere lavoro si ferma se, dopo quell'operazione, la riga è stata cambiata di nuovo
-- (bisogna annullare prima le operazioni più recenti) o se non esiste più.
-- L'annullamento è a sua volta un'operazione registrata, con il motivo "Annullata l'operazione n. …",
-- quindi si può annullare anche lui. Restano esclusi utenti e permessi, e il registro stesso.
-- Si può rieseguire.
-- =====================================================================

create or replace function dsp.undo_audit(p_id bigint, p_reason text default null) returns text
language plpgsql security definer set search_path = dsp, public as $$
declare
  a       dsp.audit_log%rowtype;
  v_key   text;
  v_rowid text;
  v_cur   jsonb;
  v_ref   jsonb;
  v_cols  text[];
  v_bad   text[];
  v_n     int;
begin
  if not dsp.is_admin() then
    raise exception 'Solo un amministratore può annullare un''operazione' using errcode = '42501';
  end if;
  select * into a from dsp.audit_log where id = p_id;
  if not found then raise exception 'Operazione n. % non trovata nel registro', p_id; end if;
  if a.table_name is null or a.operation not in ('INSERT', 'UPDATE', 'DELETE') then
    raise exception 'Questa operazione non riguarda una riga di dati: non si può annullare da qui';
  end if;
  if a.module = 'users' or a.table_name in ('audit_log', 'profiles', 'permissions', 'judge_categories') then
    raise exception 'Utenti e permessi non si annullano da qui: correggili dalla pagina Utenti';
  end if;
  if to_regclass(format('dsp.%I', a.table_name)) is null then
    raise exception 'La tabella % non esiste più', a.table_name;
  end if;

  v_ref := coalesce(a.old_value, a.new_value);
  v_key := case when v_ref ? 'id' then 'id' when v_ref ? 'user_id' then 'user_id' end;
  v_rowid := v_ref ->> v_key;
  if v_key is null or v_rowid is null then
    raise exception 'La riga non ha un identificativo: non si può annullare da qui';
  end if;

  -- la riga come è adesso
  execute format('select to_jsonb(t) from dsp.%I t where t.%I::text = $1', a.table_name, v_key) into v_cur using v_rowid;

  perform set_config('dsp.reason', left(format('Annullata l''operazione n. %s del %s%s', a.id,
    to_char(a.at at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'),
    case when nullif(trim(p_reason), '') is not null then ': ' || trim(p_reason) else '' end), 500), true);

  if a.operation = 'UPDATE' then
    if v_cur is null then raise exception 'La riga è stata eliminata dopo questa modifica: annulla prima l''eliminazione'; end if;
    -- i campi che quell'operazione aveva cambiato (e che la tabella ha ancora)
    select array_agg(k order by k) into v_cols
      from jsonb_object_keys(a.new_value) k
      join pg_attribute at on at.attrelid = format('dsp.%I', a.table_name)::regclass and at.attname = k
                           and at.attnum > 0 and not at.attisdropped and at.attgenerated = ''
     where k not in ('id', 'created_at', 'updated_at', 'version')
       and (a.old_value -> k) is distinct from (a.new_value -> k);
    if v_cols is null then raise exception 'Questa modifica non ha cambiato nessun dato: niente da annullare'; end if;
    select array_agg(k) into v_bad from unnest(v_cols) k where (v_cur -> k) is distinct from (a.new_value -> k);
    if v_bad is not null then
      raise exception 'Dopo questa operazione la riga è stata cambiata di nuovo (%): annulla prima le operazioni più recenti', array_to_string(v_bad, ', ');
    end if;
    execute format('update dsp.%I t set (%s) = (select %s from jsonb_populate_record(null::dsp.%I, $1) r) where t.%I::text = $2',
      a.table_name,
      (select string_agg(format('%I', k), ', ') from unnest(v_cols) k),
      (select string_agg(format('r.%I', k), ', ') from unnest(v_cols) k),
      a.table_name, v_key) using a.old_value, v_rowid;
    return format('Modifica annullata: %s riportati come prima.', array_to_string(v_cols, ', '));

  elsif a.operation = 'DELETE' then
    if v_cur is not null then raise exception 'La riga esiste già di nuovo: niente da ripristinare'; end if;
    select array_agg(at.attname::text order by at.attnum) into v_cols
      from pg_attribute at
     where at.attrelid = format('dsp.%I', a.table_name)::regclass and at.attnum > 0 and not at.attisdropped
       and at.attgenerated = '' and at.attidentity <> 'a' and a.old_value ? at.attname;
    execute format('insert into dsp.%I (%s) select %s from jsonb_populate_record(null::dsp.%I, $1) r',
      a.table_name,
      (select string_agg(format('%I', k), ', ') from unnest(v_cols) k),
      (select string_agg(format('r.%I', k), ', ') from unnest(v_cols) k),
      a.table_name) using a.old_value;
    return 'Eliminazione annullata: la riga è stata ripristinata.';

  else -- INSERT
    if v_cur is null then raise exception 'La riga creata è già stata eliminata: niente da annullare'; end if;
    select array_agg(k) into v_bad
      from jsonb_object_keys(a.new_value) k
     where k not in ('created_at', 'updated_at', 'version') and v_cur ? k
       and (v_cur -> k) is distinct from (a.new_value -> k);
    if v_bad is not null then
      raise exception 'Dopo essere stata creata la riga è stata modificata (%): annulla prima le modifiche più recenti', array_to_string(v_bad, ', ');
    end if;
    execute format('delete from dsp.%I t where t.%I::text = $1', a.table_name, v_key) using v_rowid;
    get diagnostics v_n = row_count;
    return case when v_n = 1 then 'Creazione annullata: la riga è stata eliminata.' else 'Niente da annullare.' end;
  end if;
end $$;

revoke all on function dsp.undo_audit(bigint, text) from public, anon;
grant execute on function dsp.undo_audit(bigint, text) to authenticated;
