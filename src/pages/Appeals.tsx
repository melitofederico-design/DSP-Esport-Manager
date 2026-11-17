import { useCallback, useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { describeDecision } from "../components/DecisionForm";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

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
    setTick((t) => t + 1);
  }

  const pending = rows.filter((r) => r.status === "open");
  const done = rows.filter((r) => r.status !== "open");

  return (
    <>
      <h2>Reclami e ricorsi</h2>
      <p className="small-note">
        Solo il pilota coinvolto in una decisione può reclamarla, entro 48 ore dalla decisione (dalla sua area pilota).
        Accogliere un reclamo registra solo l'esito: la decisione va comunque corretta o annullata a mano in Penalità o Race Control.
      </p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <section className="crud">
        <h3>Da decidere <span className="muted count">{pending.length}</span></h3>
        {pending.map((r) => {
          const dec = decisions[r.decision_id as string];
          const driver = dec ? drivers[dec.driver_id as string] : undefined;
          const ev = dec ? events[dec.event_id as string] : undefined;
          const cat = dec ? categories[dec.category_id as string] : undefined;
          const isOpen = open === (r.id as string);
          return (
            <div key={r.id as string} className="card decision-card">
              <div className="row between" style={{ flexWrap: "wrap", cursor: "pointer" }} onClick={() => setOpen(isOpen ? null : (r.id as string))}>
                <div>
                  <strong>{driver?.nickname as string ?? "?"}</strong>{" "}
                  <span className="muted">· {cat?.code as string ?? ""} {ev ? `R${ev.round_number} ${ev.title}` : ""} · reclamo del {fmt(r.filed_at as string)}</span>
                </div>
                <span className="badge on">{STATUS[r.status as string]}</span>
              </div>
              {isOpen && (
                <div style={{ marginTop: 10 }}>
                  {dec && <p className="small-note" style={{ margin: "0 0 8px" }}>Decisione: {describeDecision(dec)}{dec.reason ? ` — ${dec.reason as string}` : ""}</p>}
                  <p style={{ whiteSpace: "pre-wrap" }}>{r.text as string}</p>
                  {((r.media_urls as string[] | undefined) ?? []).map((u) => (
                    <div key={u} className="row" style={{ gap: 6 }}><code className="clip" style={{ maxWidth: 520 }}>{u}</code></div>
                  ))}
                  {canDecide && (
                    <div className="form-grid" style={{ marginTop: 10 }}>
                      <label className="wide">Risposta per il pilota
                        <textarea rows={2} value={response[r.id as string] ?? ""} onChange={(e) => setResponse({ ...response, [r.id as string]: e.target.value })} />
                      </label>
                      <div className="row end wide">
                        <button className="btn" onClick={() => void decide(r, "rejected")}>Respingi</button>
                        <button className="btn primary" onClick={() => void decide(r, "upheld")}>Accogli</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {pending.length === 0 && <p className="muted">Nessun reclamo da decidere.</p>}
      </section>

      <section className="crud">
        <h3>Storico <span className="muted count">{done.length}</span></h3>
        <button className="btn small" onClick={() => setShowDone(!showDone)}>{showDone ? "Nascondi" : "Mostra"}</button>
        {showDone && (
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Pilota</th><th>Gara</th><th>Esito</th><th>Risposta</th><th>Deciso il</th></tr></thead>
              <tbody>
                {done.map((r) => {
                  const dec = decisions[r.decision_id as string];
                  const driver = dec ? drivers[dec.driver_id as string] : undefined;
                  const ev = dec ? events[dec.event_id as string] : undefined;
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
