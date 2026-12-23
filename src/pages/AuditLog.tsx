import ConsistencyChecks from "../components/ConsistencyChecks";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { MODULES } from "../lib/permissions";
import { supabase } from "../lib/supabase";
import type { Row } from "../components/CrudPage";
import PhoneFold, { HowTo } from "../components/PhoneFold";
import { useAuth } from "../lib/auth";
import { ConfirmModal } from "../components/Modal";

// Registro operazioni: chi ha fatto cosa e quando (il registro non si modifica).
// Gli amministratori possono annullare un'operazione: i dati tornano come prima (funzione dsp.undo_audit).
const PAGE = 200;
const OPS: Record<string, { label: string; cls: string }> = {
  INSERT: { label: "Creato", cls: "success" },
  UPDATE: { label: "Modificato", cls: "info" },
  DELETE: { label: "Eliminato", cls: "danger" },
};
const moduleLabel = (k: unknown) => MODULES.find((m) => m.key === k)?.label ?? String(k ?? "—");
const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

function changes(r: Row): { k: string; from: unknown; to: unknown }[] {
  const o = (r.old_value ?? {}) as Record<string, unknown>;
  const n = (r.new_value ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])];
  const diff = r.operation === "UPDATE" ? keys.filter((k) => JSON.stringify(o[k]) !== JSON.stringify(n[k])) : keys;
  return diff.map((k) => ({ k, from: o[k], to: n[k] }));
}

// Si possono annullare le operazioni su righe di dati, tranne utenti e permessi
const undoable = (r: Row) => !!r.table_name && !!OPS[r.operation as string] && r.module !== "users"
  && !["audit_log", "profiles", "permissions", "judge_categories"].includes(String(r.table_name));

function UndoBox({ r, onDone }: { r: Row; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const what = r.operation === "INSERT" ? "la riga creata verrà eliminata" : r.operation === "DELETE" ? "la riga eliminata verrà ripristinata" : "i campi cambiati torneranno come prima";
  const [ask, setAsk] = useState(false);
  async function undo() {
    setAsk(false);
    setBusy(true);
    const { data, error } = await supabase.rpc("undo_audit", { p_id: r.id, p_reason: reason.trim() || null });
    setBusy(false);
    if (error) { setRes({ ok: false, text: error.message }); return; }
    setRes({ ok: true, text: String(data ?? "Operazione annullata.") });
    onDone();
  }
  return (
    <div className="row" style={{ gap: 8, alignItems: "end", flexWrap: "wrap", marginTop: 10 }}>
      <label style={{ flex: "1 1 220px", margin: 0 }}>Motivo dell'annullamento (facoltativo)
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="es. modifica fatta per sbaglio" />
      </label>
      <button className="btn danger" disabled={busy} onClick={() => setAsk(true)}>{busy ? "Annullo…" : "Annulla questa operazione"}</button>
      {ask && <ConfirmModal title="Annullare questa operazione?" text={`${what[0].toUpperCase()}${what.slice(1)}.`} confirmLabel="Annulla l'operazione"
        onConfirm={() => void undo()} onClose={() => setAsk(false)} />}
      {res && <p className={res.ok ? "ok" : "alert"} style={{ flexBasis: "100%", margin: 0 }}>{res.text}</p>}
    </div>
  );
}

function AuditList() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [rows, setRows] = useState<Row[]>([]);
  const [limit, setLimit] = useState(PAGE);
  const [more, setMore] = useState(false);
  const [mod, setMod] = useState("");
  const [op, setOp] = useState("");
  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const activeFilters = [mod, op, text.trim(), from, to].filter(Boolean).length;

  const load = useCallback(async () => {
    let q = supabase.from("audit_log").select("*").order("at", { ascending: false }).limit(limit + 1);
    if (mod) q = q.eq("module", mod);
    if (op) q = q.eq("operation", op);
    if (from) q = q.gte("at", `${from}T00:00:00`);
    if (to) q = q.lte("at", `${to}T23:59:59`);
    const { data, error } = await q;
    if (error) { setErr(error.message); return; }
    setErr("");
    const list = (data ?? []) as Row[];
    setMore(list.length > limit);
    setRows(list.slice(0, limit));
  }, [limit, mod, op, from, to]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const t = text.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => [r.actor_email, r.table_name, r.row_id, r.reason, r.module].some((v) => String(v ?? "").toLowerCase().includes(t)));
  }, [rows, text]);

  return (
    <>
      <HowTo>
        Elenco di tutto ciò che viene creato, modificato o eliminato nell'app, con chi l'ha fatto e quando. Il registro non si può modificare né cancellare. Clicca una riga per vedere cosa è cambiato.
        Gli amministratori, aprendo una riga, possono annullare quell'operazione: i dati tornano come prima. Se dopo ci sono state altre modifiche alla stessa riga, si annullano prima quelle più recenti.
        Anche l'annullamento finisce nel registro.
      </HowTo>
      <PhoneFold label={activeFilters ? `Filtri (${activeFilters} attivi)` : "Filtri e ricerca"}>
      <div className="filters">
        <label>Modulo
          <select value={mod} onChange={(e) => { setMod(e.target.value); setLimit(PAGE); }}>
            <option value="">Tutti</option>
            {MODULES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </label>
        <label>Operazione
          <select value={op} onChange={(e) => { setOp(e.target.value); setLimit(PAGE); }}>
            <option value="">Tutte</option>
            {Object.entries(OPS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label>Dal<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setLimit(PAGE); }} /></label>
        <label>Al<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setLimit(PAGE); }} /></label>
        <label>Cerca<input value={text} placeholder="utente, tabella, motivo…" onChange={(e) => setText(e.target.value)} /></label>
        <button className="btn small" style={{ alignSelf: "end" }} onClick={() => void load()}>Aggiorna</button>
      </div>
      </PhoneFold>
      {err && <p className="alert">{err}</p>}
      <section className="crud">
        <h3>Operazioni <span className="muted count">{shown.length}{more ? "+" : ""}</span></h3>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Quando</th><th>Utente</th><th>Modulo</th><th>Operazione</th><th>Dati</th><th>Motivo</th></tr></thead>
            <tbody>
              {shown.map((r) => {
                const id = String(r.id);
                const o = OPS[r.operation as string] ?? { label: String(r.operation), cls: "" };
                const isOpen = open === id;
                return (
                  <Fragment key={id}>
                    <tr onClick={() => setOpen(isOpen ? null : id)} style={{ cursor: "pointer" }} className={`audit-row${isOpen ? " is-open" : ""}`}
                      tabIndex={0} aria-expanded={isOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(isOpen ? null : id); } }}>
                      <td style={{ whiteSpace: "nowrap" }}>{new Date(r.at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td>
                      <td>{r.actor_email ?? "sistema"}</td>
                      <td>{moduleLabel(r.module)}</td>
                      <td><span className={`badge ${o.cls}`}><span aria-hidden="true">{r.operation === "INSERT" ? "+" : r.operation === "DELETE" ? "✕" : "✎"}</span>{o.label}</span></td>
                      <td className="muted">{r.table_name}</td>
                      <td title={r.reason ?? ""}><span className="clip">{r.reason ?? "—"}</span></td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={6}>
                          <table>
                            <thead><tr><th>Campo</th>{r.operation !== "INSERT" && <th>Prima</th>}{r.operation !== "DELETE" && <th>Dopo</th>}</tr></thead>
                            <tbody>
                              {changes(r).map((c) => (
                                <tr key={c.k}>
                                  <td><strong>{c.k}</strong></td>
                                  {r.operation !== "INSERT" && <td>{show(c.from)}</td>}
                                  {r.operation !== "DELETE" && <td>{show(c.to)}</td>}
                                </tr>
                              ))}
                              {changes(r).length === 0 && <tr><td colSpan={3} className="muted">Nessun dettaglio registrato.</td></tr>}
                            </tbody>
                          </table>
                          {isAdmin && undoable(r) && <UndoBox r={r} onDone={() => void load()} />}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={6} className="muted">Nessuna operazione.</td></tr>}
            </tbody>
          </table>
        </div>
        {more && <button className="btn" style={{ marginTop: 10 }} onClick={() => setLimit((l) => l + PAGE)}>Carica altre</button>}
      </section>
    </>
  );
}

// Registro operazioni + controlli di coerenza dei dati (stesso permesso)
export default function AuditLog() {
  const [tab, setTab] = useState<"log" | "checks">("log");
  return (
    <div>
      <h2>Registro operazioni</h2>
      <div className="seg stats-tabs" role="tablist" aria-label="Registro operazioni">
        <button role="tab" aria-selected={tab === "log"} className={tab === "log" ? "on" : ""} onClick={() => setTab("log")}>Operazioni</button>
        <button role="tab" aria-selected={tab === "checks"} className={tab === "checks" ? "on" : ""} onClick={() => setTab("checks")}>Controlli di coerenza</button>
      </div>
      {tab === "log" ? <AuditList /> : <ConsistencyChecks />}
    </div>
  );
}
