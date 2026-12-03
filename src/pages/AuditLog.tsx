import ConsistencyChecks from "../components/ConsistencyChecks";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { MODULES } from "../lib/permissions";
import { supabase } from "../lib/supabase";
import type { Row } from "../components/CrudPage";
import PhoneFold, { HowTo } from "../components/PhoneFold";

// Registro operazioni: chi ha fatto cosa e quando (sola lettura, non modificabile).
const PAGE = 200;
const OPS: Record<string, { label: string; cls: string }> = {
  INSERT: { label: "Creato", cls: "on" },
  UPDATE: { label: "Modificato", cls: "" },
  DELETE: { label: "Eliminato", cls: "off" },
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

function AuditList() {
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
      <h2>Registro operazioni</h2>
      <HowTo>Elenco di tutto ciò che viene creato, modificato o eliminato nell'app, con chi l'ha fatto e quando. È di sola lettura: nessuno può modificarlo o cancellarlo. Clicca una riga per vedere cosa è cambiato.</HowTo>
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
                    <tr onClick={() => setOpen(isOpen ? null : id)} style={{ cursor: "pointer" }}>
                      <td style={{ whiteSpace: "nowrap" }}>{new Date(r.at).toLocaleString("it-IT")}</td>
                      <td>{r.actor_email ?? "sistema"}</td>
                      <td>{moduleLabel(r.module)}</td>
                      <td><span className={`badge ${o.cls}`}>{o.label}</span></td>
                      <td className="muted">{r.table_name}</td>
                      <td className="clip" title={r.reason ?? ""}>{r.reason ?? "—"}</td>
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
      <div className="pills">
        <button className={tab === "log" ? "active" : ""} onClick={() => setTab("log")}>Registro operazioni</button>
        <button className={tab === "checks" ? "active" : ""} onClick={() => setTab("checks")}>Controlli di coerenza</button>
      </div>
      {tab === "log" ? <AuditList /> : <ConsistencyChecks />}
    </div>
  );
}
