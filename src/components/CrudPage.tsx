import { useLatest } from "../lib/latest";
import { ReactNode, useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Option = { value: string; label: string };
export type Field = {
  key: string;
  label: string;
  type?: "text" | "number" | "date" | "time" | "checkbox" | "textarea" | "select" | "color" | "multi";  // multi = più scelte (elenco)
  required?: boolean;
  options?: Option[];
  emptyLabel?: string;       // testo della scelta vuota nei menu (es. "— nessuno —")
  help?: string;
};
export type Column = { key: string; label: string; render?: (row: Row) => ReactNode };

type Props = {
  title: string;
  table: string;
  module: string;            // modulo dei permessi
  fields: Field[];
  columns: Column[];
  orderBy?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  scope?: (query: any) => any;   // filtri sulla lettura (es. gioco o stagione selezionati)
  ready?: boolean;           // false = non caricare ancora (es. manca la stagione)
  defaults?: Row;            // valori iniziali di una nuova riga
  warnings?: (rows: Row[]) => string[];  // AVVISI (mai divieti)
  onChanged?: () => void;
  openNew?: Row | null;      // apre subito il modulo "Nuovo" con questi valori già scritti
  onCreated?: (id: string) => void;  // dopo il salvataggio di una riga nuova
  reloadKey?: unknown;
  newLabel?: string;
  searchText?: (row: Row) => string;      // testo aggiuntivo su cui cercare (es. nome collegato)
  sortRows?: (a: Row, b: Row) => number;  // ordinamento in elenco
  rowClass?: (row: Row) => string | undefined;  // classe della riga (es. evento passato o prossimo)
};

// Messaggi comprensibili per gli errori più comuni del database
function explain(message: string): string {
  if (/duplicate key|unique/i.test(message)) return "Esiste già una riga con questo stesso valore (nome, sigla o pilota già presente).";
  if (/foreign key/i.test(message)) return "Operazione non possibile: ci sono altri dati collegati a questa riga (es. iscrizioni o eventi). Rimuovi prima quelli.";
  if (/row-level security|permission denied/i.test(message)) return "Non hai il permesso per questa operazione.";
  return message;
}

const toForm = (fields: Field[], row: Row): Row => {
  const f: Row = {};
  fields.forEach((x) => {
    const v = row[x.key];
    f[x.key] = x.type === "multi" ? (Array.isArray(v) ? [...v] : []) : x.type === "checkbox" ? !!v : v === null || v === undefined ? "" : x.type === "time" ? String(v).slice(0, 5) : String(v);
  });
  return f;
};
const toRow = (fields: Field[], form: Row): Row => {
  const r: Row = {};
  fields.forEach((x) => {
    const v = form[x.key];
    if (x.type === "multi") r[x.key] = Array.isArray(v) ? v : [];
    else if (x.type === "checkbox") r[x.key] = !!v;
    else if (v === "" || v === null || v === undefined) r[x.key] = null;
    else if (x.type === "number") r[x.key] = Number(v);
    else r[x.key] = typeof v === "string" ? v.trim() : v;
  });
  return r;
};

export default function CrudPage(p: Props) {
  const { can, profile } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null); // riga in modifica ({} = nuova)
  const [form, setForm] = useState<Row>({});
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [search, setSearch] = useState("");

  const { table, orderBy, scope, ready, reloadKey } = p;
  const begin = useLatest();
  const load = useCallback(async () => {
    const current = begin();
    if (ready === false) { setRows([]); return; }
    let q = supabase.from(table).select("*");
    if (scope) q = scope(q);
    const { data, error } = await q.order(orderBy ?? "created_at");
    if (!current()) return;
    if (error) setMsg({ ok: false, text: explain(error.message) });
    else setRows((data ?? []) as Row[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, orderBy, ready, reloadKey]);
  useEffect(() => { void load(); }, [load]);

  function open(row: Row | null) {
    setMsg(null);
    setEditing(row ?? {});
    setForm(toForm(p.fields, row ?? { ...Object.fromEntries(p.fields.filter((f) => f.type === "checkbox").map((f) => [f.key, false])), ...(p.defaults ?? {}) }));
  }

  // Modulo "Nuovo" già compilato (arrivo da un'altra pagina)
  useEffect(() => {
    if (!p.openNew) return;
    setMsg(null);
    setEditing({});
    setForm(toForm(p.fields, { ...Object.fromEntries(p.fields.filter((f) => f.type === "checkbox").map((f) => [f.key, false])), ...(p.defaults ?? {}), ...p.openNew }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.openNew]);

  async function save() {
    if (!editing) return;
    const missing = p.fields.filter((f) => f.required && (form[f.key] === "" || form[f.key] === null || form[f.key] === undefined));
    if (missing.length) return setMsg({ ok: false, text: `Campo obbligatorio: ${missing.map((m) => m.label).join(", ")}` });
    setBusy(true);
    setMsg(null);
    const values = toRow(p.fields, form);
    try {
      if (editing.id) {
        // Controllo modifiche concorrenti: salva solo se nessun altro ha cambiato la riga nel frattempo
        const { data, error } = await supabase.from(table).update(values).eq("id", editing.id).eq("version", editing.version).select("id");
        if (error) throw new Error(error.message);
        if (!data || data.length === 0) throw new Error("Riga non salvata: un altro utente l'ha modificata nel frattempo (o non hai il permesso). Chiudi, ricarica e riprova.");
      } else {
        const row = { ...(p.defaults ?? {}), ...values };
        if (p.onCreated) {
          const { data, error } = await supabase.from(table).insert(row).select("id").single();
          if (error) throw new Error(error.message);
          if (data?.id) p.onCreated(String(data.id));
        } else {
          const { error } = await supabase.from(table).insert(row);
          if (error) throw new Error(error.message);
        }
      }
      setEditing(null);
      setMsg({ ok: true, text: "Salvato." });
      await load();
      p.onChanged?.();
    } catch (e) {
      setMsg({ ok: false, text: explain(e instanceof Error ? e.message : String(e)) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.from(table).delete().eq("id", deleting.id).select("id");
    setBusy(false);
    setDeleting(null);
    if (error) return setMsg({ ok: false, text: explain(error.message) });
    if (!data || data.length === 0) return setMsg({ ok: false, text: "Riga non eliminata: non hai il permesso oppure è già stata eliminata." });
    setMsg({ ok: true, text: "Eliminato." });
    await load();
    p.onChanged?.();
  }

  const canCreate = can(p.module, "create");
  const canUpdate = can(p.module, "update");
  const canDelete = can(p.module, "delete");
  const warns = p.warnings ? p.warnings(rows) : [];
  const needle = search.trim().toLowerCase();
  const ordered = p.sortRows ? [...rows].sort(p.sortRows) : rows;
  const shown = needle
    ? ordered.filter((r) => (JSON.stringify(Object.values(r)) + " " + (p.searchText ? p.searchText(r) : "")).toLowerCase().includes(needle))
    : ordered;
  const inModal = !!editing || !!deleting;

  return (
    <section className="crud">
      <div className="row between">
        <h3>{p.title} <span className="muted count">{rows.length}</span></h3>
        <div className="row">
          {rows.length > 8 && <input className="search" placeholder="Cerca…" value={search} onChange={(e) => setSearch(e.target.value)} />}
          {canCreate && p.ready !== false && <button className="btn primary" onClick={() => open(null)}>+ {p.newLabel ?? "Nuovo"}</button>}
        </div>
      </div>
      {msg && !inModal && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {warns.length > 0 && (
        <div className="warn"><strong>Avvisi (non bloccanti):</strong><ul>{warns.map((w) => <li key={w}>{w}</li>)}</ul></div>
      )}
      <div className="card table-wrap crud-cards">
        <table>
          <thead><tr>{p.columns.map((c) => <th key={c.key}>{c.label}</th>)}<th></th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className={p.rowClass?.(r)}>
                {p.columns.map((c) => <td key={c.key} data-label={c.label}>{c.render ? c.render(r) : r[c.key] === null || r[c.key] === undefined || r[c.key] === "" ? "—" : String(r[c.key])}</td>)}
                <td className="actions">
                  {canUpdate && <button className="btn small" onClick={() => open(r)}>Modifica</button>}
                  {canDelete && <button className="btn small danger" onClick={() => { setMsg(null); setDeleting(r); }}>Elimina</button>}
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr className="empty-row"><td colSpan={p.columns.length + 1} className="muted">{p.ready === false ? "Seleziona prima i filtri qui sopra." : "Nessun dato."}</td></tr>}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) { setEditing(null); setMsg(null); } }}
          onKeyDown={(e) => { if (e.key === "Escape" && !busy) { setEditing(null); setMsg(null); } }}>
          <div className="card modal modal-x" role="dialog" aria-modal="true" aria-labelledby="crud-modal-title">
            <header className="modal-head">
              <div>
                <span className="modal-kicker">{editing.id ? "Modifica" : "Nuovo"}</span>
                <h3 id="crud-modal-title">{p.title}</h3>
              </div>
              <button className="modal-close" aria-label="Chiudi" disabled={busy} onClick={() => { setEditing(null); setMsg(null); }}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
            </header>
            <div className="modal-body">
            {profile?.role === "admin" && editing.id && <p className="small-note">Come amministratore puoi modificare ogni campo. La modifica viene annotata nel registro operazioni.</p>}
            <div className="form-grid">
              {p.fields.map((f) => (
                f.type === "multi" ? (
                  <fieldset key={f.key} className="topics">
                    <legend>{f.label}{f.required ? " *" : ""}</legend>
                    {(f.options ?? []).map((o) => {
                      const cur: string[] = Array.isArray(form[f.key]) ? form[f.key] : [];
                      return (
                        <label key={o.value} className="check">
                          <input type="checkbox" checked={cur.includes(o.value)}
                            onChange={(e) => setForm({ ...form, [f.key]: e.target.checked ? [...cur, o.value] : cur.filter((x) => x !== o.value) })} /> {o.label}
                        </label>
                      );
                    })}
                    {f.help && <small className="muted">{f.help}</small>}
                  </fieldset>
                ) :
                <label key={f.key} className={f.type === "textarea" ? "wide" : f.type === "checkbox" ? "check" : ""}>
                  {f.type === "checkbox" ? (
                    <><input type="checkbox" checked={!!form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.checked })} />{f.label}</>
                  ) : (
                    <>
                      {f.label}{f.required ? " *" : ""}
                      {f.type === "select" ? (
                        <select value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                          {(!f.required || !form[f.key]) && <option value="">{f.emptyLabel ?? "—"}</option>}
                          {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : f.type === "textarea" ? (
                        <textarea rows={3} value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                      ) : (
                        <input type={f.type ?? "text"} value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                      )}
                      {f.help && <small className="muted">{f.help}</small>}
                    </>
                  )}
                </label>
              ))}
            </div>
            {msg && !msg.ok && <p className="alert">{msg.text}</p>}
            </div>
            <footer className="modal-foot">
              <button className="btn" disabled={busy} onClick={() => { setEditing(null); setMsg(null); }}>Annulla</button>
              <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvataggio…" : "Salva"}</button>
            </footer>
          </div>
        </div>
      )}

      {deleting && (
        <div className="modal-bg">
          <div className="card modal modal-x narrow" role="alertdialog" aria-modal="true" aria-labelledby="crud-del-title">
            <header className="modal-head">
              <div><span className="modal-kicker danger">Elimina</span><h3 id="crud-del-title">Eliminare questa riga?</h3></div>
              <button className="modal-close" aria-label="Chiudi" disabled={busy} onClick={() => setDeleting(null)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
            </header>
            <div className="modal-body">
              <p className="muted" style={{ margin: 0 }}>L'eliminazione resta annotata nel registro operazioni, ma il dato non sarà più visibile nell'app.</p>
            </div>
            <footer className="modal-foot">
              <button className="btn" disabled={busy} onClick={() => setDeleting(null)}>Annulla</button>
              <button className="btn primary danger-fill" disabled={busy} onClick={() => void remove()}>Elimina</button>
            </footer>
          </div>
        </div>
      )}
    </section>
  );
}
