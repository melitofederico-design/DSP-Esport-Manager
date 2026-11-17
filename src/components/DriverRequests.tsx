import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";

const STATUS: Record<string, string> = { pending: "Da valutare", approved: "Approvata", rejected: "Respinta" };

// Richieste di accesso dei piloti (si registrano da soli): lo staff abbina l'account a una scheda
// esistente (nuovo pilota o uno già presente nell'anagrafica, magari inserito a mano prima) oppure la rifiuta.
export default function DriverRequests({ drivers, onDecided }: { drivers: Row[]; onDecided: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [pick, setPick] = useState<Record<string, { mode: "existing" | "new"; driver: string; nickname: string; note: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [showDone, setShowDone] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("driver_request_list");
    if (error) return setMsg({ ok: false, text: error.message });
    setRows((data ?? []) as Row[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  function row(id: string) {
    return pick[id] ?? { mode: "new" as const, driver: "", nickname: "", note: "" };
  }
  function set(id: string, patch: Partial<{ mode: "existing" | "new"; driver: string; nickname: string; note: string }>) {
    setPick({ ...pick, [id]: { ...row(id), ...patch } });
  }

  async function decide(r: Row, approve: boolean) {
    const p = row(r.id as string);
    if (approve && p.mode === "existing" && !p.driver) return setMsg({ ok: false, text: "Scegli la scheda a cui collegare l'account." });
    if (approve && p.mode === "new" && !p.nickname.trim()) return setMsg({ ok: false, text: "Scrivi il nickname per la nuova scheda." });
    if (!approve && !window.confirm(`Respingere la richiesta di ${r.display_name ?? r.email}?`)) return;
    setBusy(r.id as string);
    const { error } = await supabase.rpc("driver_request_decide", {
      p_request: r.id, p_approve: approve,
      p_driver: approve && p.mode === "existing" ? p.driver : null,
      p_new_nickname: approve && p.mode === "new" ? p.nickname.trim() : null,
      p_note: p.note.trim() || null,
    });
    setBusy("");
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: approve ? "Richiesta approvata: il pilota può accedere." : "Richiesta respinta." });
    setPick({ ...pick, [r.id as string]: { mode: "new", driver: "", nickname: "", note: "" } });
    onDecided();
    void load();
  }

  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");
  const byName = [...drivers].sort((a, b) => String(a.nickname ?? "").localeCompare(String(b.nickname ?? ""), "it", { sensitivity: "base" }));

  return (
    <>
      <p className="small-note">
        I piloti si registrano da soli nell'app (email, password e nickname): finché non approvi la richiesta qui, l'account non vede nulla.
        Collega la richiesta a una scheda già presente in anagrafica se il pilota c'è già, oppure crea una nuova scheda con un nickname.
      </p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      <section className="crud">
        <h3>Da valutare <span className="muted count">{pending.length}</span></h3>
        {pending.map((r) => {
          const p = row(r.id as string);
          return (
            <div key={r.id as string} className="card decision-card">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <strong>{r.requested_nickname as string}</strong>
                <span className="muted small">{new Date(r.created_at as string).toLocaleString("it-IT")}</span>
              </div>
              <p className="muted small">{r.display_name as string} · {r.email as string}{r.platform ? ` · ${r.platform as string}` : ""}</p>
              {r.message ? <p className="decision-reason">{r.message as string}</p> : null}
              <div className="form-grid">
                <div className="radio-group">
                  <label className="check"><input type="radio" checked={p.mode === "new"} onChange={() => set(r.id as string, { mode: "new" })} /> Nuova scheda</label>
                  <label className="check"><input type="radio" checked={p.mode === "existing"} onChange={() => set(r.id as string, { mode: "existing" })} /> Scheda già presente</label>
                </div>
                {p.mode === "new" ? (
                  <label>Nickname della scheda
                    <input value={p.nickname || (r.requested_nickname as string)} onChange={(e) => set(r.id as string, { nickname: e.target.value })} />
                  </label>
                ) : (
                  <label>Scheda pilota
                    <select value={p.driver} onChange={(e) => set(r.id as string, { driver: e.target.value })}>
                      <option value="">— scegli —</option>
                      {byName.map((d) => <option key={d.id as string} value={d.id as string}>{d.nickname as string}{d.full_name ? ` (${d.full_name as string})` : ""}</option>)}
                    </select>
                  </label>
                )}
                <label className="wide">Nota (facoltativa, resta nello storico)
                  <input value={p.note} onChange={(e) => set(r.id as string, { note: e.target.value })} />
                </label>
              </div>
              <div className="row">
                <button className="btn small primary" disabled={busy === r.id} onClick={() => void decide(r, true)}>Approva</button>
                <button className="btn small" disabled={busy === r.id} onClick={() => void decide(r, false)}>Respingi</button>
              </div>
            </div>
          );
        })}
        {pending.length === 0 && <p className="muted">Nessuna richiesta da valutare.</p>}
      </section>
      <section className="crud">
        <h3>Storico richieste <span className="muted count">{done.length}</span></h3>
        <button className="btn small" onClick={() => setShowDone(!showDone)}>{showDone ? "Nascondi" : "Mostra"}</button>
        {showDone && (
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Nickname richiesto</th><th>Account</th><th>Esito</th><th>Decisa il</th><th>Nota</th></tr></thead>
              <tbody>
                {done.map((r) => (
                  <tr key={r.id as string}>
                    <td>{r.requested_nickname as string}</td>
                    <td>{r.email as string}</td>
                    <td><span className={`badge${r.status === "approved" ? " on" : ""}`}>{STATUS[r.status as string] ?? (r.status as string)}</span></td>
                    <td>{r.decided_at ? new Date(r.decided_at as string).toLocaleString("it-IT") : "—"}</td>
                    <td className="clip">{(r.decision_note as string) ?? "—"}</td>
                  </tr>
                ))}
                {done.length === 0 && <tr><td colSpan={5} className="muted">Nessuna richiesta decisa.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
