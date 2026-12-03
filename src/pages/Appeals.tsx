import { useCallback, useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { describeDecision } from "../components/DecisionForm";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import Modal from "../components/Modal";
import { HowTo } from "../components/PhoneFold";

const STATUS: Record<string, string> = { open: "Da decidere", upheld: "Accolto", rejected: "Respinto" };
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "");

// Reclami e ricorsi: solo il pilota coinvolto in una decisione può reclamarla, entro 48 ore (regolamento interno DSP).
// Un reclamo accolto non annulla da solo la decisione: va corretta/annullata a mano in Penalità/Race Control, come oggi.
export default function Appeals() {
  const { can } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Row>>({});
  const [drivers, setDrivers] = useState<Record<string, Row>>({});
  const [events, setEvents] = useState<Record<string, Row>>({});
  const [categories, setCategories] = useState<Record<string, Row>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [response, setResponse] = useState<Record<string, string>>({});
  const [showDone, setShowDone] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);
  const canDecide = can("appeals", "update");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("appeals").select("*").order("filed_at", { ascending: false });
    if (error) return setMsg({ ok: false, text: error.message });
    const list = (data ?? []) as Row[];
    setRows(list);
    const decIds = [...new Set(list.map((r) => r.decision_id))];
    if (!decIds.length) { setDecisions({}); return; }
    const { data: decs } = await supabase.from("decisions").select("*").in("id", decIds);
    const decList = (decs ?? []) as Row[];
    setDecisions(Object.fromEntries(decList.map((d) => [d.id as string, d])));
    const driverIds = [...new Set(decList.map((d) => d.driver_id).filter(Boolean))];
    const eventIds = [...new Set(decList.map((d) => d.event_id).filter(Boolean))];
    const catIds = [...new Set(decList.map((d) => d.category_id).filter(Boolean))];
    const [{ data: ds }, { data: es }, { data: cs }] = await Promise.all([
      driverIds.length ? supabase.from("drivers").select("id, nickname").in("id", driverIds) : Promise.resolve({ data: [] }),
      eventIds.length ? supabase.from("events").select("id, title, round_number").in("id", eventIds) : Promise.resolve({ data: [] }),
      catIds.length ? supabase.from("categories").select("id, code").in("id", catIds) : Promise.resolve({ data: [] }),
    ]);
    setDrivers(Object.fromEntries(((ds ?? []) as Row[]).map((d) => [d.id as string, d])));
    setEvents(Object.fromEntries(((es ?? []) as Row[]).map((e) => [e.id as string, e])));
    setCategories(Object.fromEntries(((cs ?? []) as Row[]).map((c) => [c.id as string, c])));
  }, []);
  useEffect(() => { void load(); }, [load, tick]);

  async function decide(r: Row, status: "upheld" | "rejected") {
    const text = (response[r.id as string] ?? "").trim();
    if (!text) return setMsg({ ok: false, text: "Scrivi una risposta per il pilota." });
    const { error } = await supabase.from("appeals").update({ status, response: text }).eq("id", r.id);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: status === "upheld" ? "Reclamo accolto: ricordati di correggere la decisione in Penalità/Race Control." : "Reclamo respinto." });
    setResponse({ ...response, [r.id as string]: "" });
    setOpen(null);
    setTick((t) => t + 1);
  }

  const pending = rows.filter((r) => r.status === "open");
  const done = rows.filter((r) => r.status !== "open");

  const sel = pending.find((r) => r.id === open) ?? null;
  const selDec = sel ? decisions[sel.decision_id as string] : undefined;
  const info = (r: Row) => {
    const dec = decisions[r.decision_id as string];
    return { driver: dec ? drivers[dec.driver_id as string] : undefined, ev: dec ? events[dec.event_id as string] : undefined, cat: dec ? categories[dec.category_id as string] : undefined };
  };

  return (
    <>
      <div className="page-head"><h2>Reclami e ricorsi</h2></div>
      <HowTo>
        Solo il pilota coinvolto in una decisione può reclamarla, entro 48 ore dalla decisione (dalla sua area pilota).
        Accogliere un reclamo registra solo l'esito: la decisione va comunque corretta o annullata a mano in Penalità o Race Control.
      </HowTo>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <section className="crud">
        <div className="row between"><h3>Da decidere <span className="muted count">{pending.length}</span></h3></div>
        <div className="list-cards">
          {pending.map((r) => {
            const { driver, ev, cat } = info(r);
            return (
              <article key={r.id as string} className="card list-card">
                <div className="list-card-main">
                  <div className="list-card-tags"><span className="badge on">{STATUS[r.status as string]}</span></div>
                  <strong>{driver?.nickname as string ?? "?"}</strong>
                  <span className="muted small">{cat?.code as string ?? ""} {ev ? `R${ev.round_number} ${ev.title}` : ""} · reclamo del {fmt(r.filed_at as string)}</span>
                </div>
                <div className="list-card-actions"><button className="btn small primary" onClick={() => { setMsg(null); setOpen(r.id as string); }}>{canDecide ? "Esamina" : "Dettagli"}</button></div>
              </article>
            );
          })}
          {pending.length === 0 && <p className="muted">Nessun reclamo da decidere.</p>}
        </div>
      </section>

      {sel && (
        <Modal kicker="Reclamo" title={`${info(sel).driver?.nickname as string ?? "?"} · ${info(sel).ev ? `R${info(sel).ev!.round_number} ${info(sel).ev!.title}` : ""}`} onClose={() => setOpen(null)}
          footer={canDecide ? <>
            <button className="btn" onClick={() => setOpen(null)} style={{ marginRight: "auto" }}>Chiudi</button>
            <button className="btn" onClick={() => void decide(sel, "rejected")}>Respingi</button>
            <button className="btn primary" onClick={() => void decide(sel, "upheld")}>Accogli</button>
          </> : <button className="btn" onClick={() => setOpen(null)}>Chiudi</button>}>
          {selDec && <div className="info-box"><span className="muted small">Decisione reclamata</span><strong>{describeDecision(selDec)}</strong>{selDec.reason ? <span className="small">{selDec.reason as string}</span> : null}</div>}
          <h4 className="form-card-title" style={{ marginTop: 16 }}>Testo del reclamo</h4>
          <p style={{ whiteSpace: "pre-wrap", marginTop: 0 }}>{sel.text as string}</p>
          {((sel.media_urls as string[] | undefined) ?? []).map((u) => <div key={u}><code className="clip" style={{ maxWidth: "100%" }}>{u}</code></div>)}
          {canDecide && (
            <label style={{ marginTop: 14 }}>Risposta per il pilota *
              <textarea rows={3} value={response[sel.id as string] ?? ""} onChange={(e) => setResponse({ ...response, [sel.id as string]: e.target.value })} />
            </label>
          )}
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}

      <section className="crud">
        <div className="row between"><h3>Storico <span className="muted count">{done.length}</span></h3>
          <button className="btn small" onClick={() => setShowDone(!showDone)}>{showDone ? "Nascondi" : "Mostra"}</button></div>
        {showDone && (
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Pilota</th><th>Gara</th><th>Esito</th><th>Risposta</th><th>Deciso il</th></tr></thead>
              <tbody>
                {done.map((r) => {
                  const { driver, ev } = info(r);
                  return (
                    <tr key={r.id as string}>
                      <td>{driver?.nickname as string ?? "?"}</td>
                      <td>{ev ? `R${ev.round_number} ${ev.title}` : "—"}</td>
                      <td><span className={`badge${r.status === "upheld" ? " on" : ""}`}>{STATUS[r.status as string]}</span></td>
                      <td className="clip">{(r.response as string) ?? "—"}</td>
                      <td>{fmt(r.decided_at as string)}</td>
                    </tr>
                  );
                })}
                {done.length === 0 && <tr><td colSpan={5} className="muted">Nessun reclamo deciso.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
