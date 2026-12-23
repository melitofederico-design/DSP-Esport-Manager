import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";
import Modal, { ConfirmModal } from "./Modal";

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
    setOpenId(null); setRejecting(null);
    onDecided();
    void load();
  }

  const [openId, setOpenId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Row | null>(null);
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
        <div className="row between"><h3>Da valutare <span className="muted count">{pending.length}</span></h3></div>
        <div className="list-cards">
          {pending.map((r) => (
            <article key={r.id as string} className="card list-card">
              <div className="list-card-main">
                <strong>{r.requested_nickname as string}</strong>
                <span className="muted small">{r.display_name as string} · {r.email as string}{r.platform ? ` · ${r.platform as string}` : ""} · {new Date(r.created_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</span>
              </div>
              <div className="list-card-actions">
                <button className="btn small" disabled={busy === r.id} onClick={() => { setMsg(null); setRejecting(r); }}>Respingi</button>
                <button className="btn small primary" disabled={busy === r.id} onClick={() => { setMsg(null); setOpenId(r.id as string); }}>Approva…</button>
              </div>
            </article>
          ))}
          {pending.length === 0 && <p className="muted">Nessuna richiesta da valutare.</p>}
        </div>
      </section>
      {(() => {
        const r = pending.find((x) => x.id === openId);
        if (!r) return null;
        const p = row(r.id as string);
        return (
          <Modal kicker="Richiesta di accesso" title={r.requested_nickname as string} busy={busy === r.id} onClose={() => setOpenId(null)}
            footer={<>
              <button className="btn" disabled={busy === r.id} onClick={() => setOpenId(null)}>Annulla</button>
              <button className="btn primary" disabled={busy === r.id} onClick={() => void decide(r, true)}>Approva</button>
            </>}>
            <div className="info-box" style={{ marginBottom: 16 }}>
              <span className="muted small">{r.display_name as string} · {r.email as string}{r.platform ? ` · ${r.platform as string}` : ""}</span>
              {r.message ? <span>{r.message as string}</span> : <span className="muted small">Nessun messaggio.</span>}
            </div>
            <div className="form-grid">
              <div className="radio-group">
                <label className="check"><input type="radio" checked={p.mode === "new"} onChange={() => set(r.id as string, { mode: "new" })} /> Nuova scheda</label>
                <label className="check"><input type="radio" checked={p.mode === "existing"} onChange={() => set(r.id as string, { mode: "existing" })} /> Scheda già presente</label>
              </div>
              {p.mode === "new" ? (
                <label className="wide">Nickname della scheda *
                  <input value={p.nickname || (r.requested_nickname as string)} onChange={(e) => set(r.id as string, { nickname: e.target.value })} />
                </label>
              ) : (
                <label className="wide">Scheda pilota *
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
            {msg && !msg.ok && <p className="alert">{msg.text}</p>}
          </Modal>
        );
      })()}
      {rejecting && <ConfirmModal title={`Respingere la richiesta di ${(rejecting.display_name ?? rejecting.email) as string}?`} confirmLabel="Respingi"
        text="L'account resterà senza accesso." busy={busy === rejecting.id} onConfirm={() => void decide(rejecting, false)} onClose={() => setRejecting(null)} />}
      <section className="crud">
        <div className="row between"><h3>Storico richieste <span className="muted count">{done.length}</span></h3>
          <button className="btn small" onClick={() => setShowDone(!showDone)}>{showDone ? "Nascondi" : "Mostra"}</button></div>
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
                    <td>{r.decided_at ? new Date(r.decided_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome" }) : "—"}</td>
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
