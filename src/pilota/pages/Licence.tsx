import { useState } from "react";
import { describeDecision } from "../../components/DecisionForm";
import Modal from "../../components/Modal";
import { call, fmtDateTime, useCall, type J } from "../api";
import { type Ctx, Msg } from "../shared";

// ------------------------------------------------------------------ Patente e decisioni
const KIND: Record<string, string> = { opening: "Saldo iniziale", decision: "Decisione dei giudici", warnings: "Warning", recharge: "Ricarica", manual: "Rettifica manuale" };
const APPEAL_ST: Record<string, string> = { open: "Reclamo in corso", upheld: "Reclamo accolto", rejected: "Reclamo respinto" };
export function Licence(ctx: Ctx) {
  const lic = useCall<J>("pilota_licence", {});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [appealing, setAppealing] = useState<J | null>(null);
  async function appeal(d: J) {
    const text = (draft[d.id] ?? "").trim();
    if (!text) return setMsg({ ok: false, text: "Scrivi il motivo del reclamo." });
    setBusy(d.id);
    try { await call("pilota_submit_appeal", { p_decision: d.id, p_text: text }); setMsg({ ok: true, text: "Reclamo inviato allo staff." }); setDraft({ ...draft, [d.id]: "" }); setAppealing(null); lic.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy("");
  }
  return (
    <>
      <div className="page-head"><h2>Patente e decisioni</h2></div>
      <div className="grid twitch-grid">
        {(ctx.me?.licence ?? []).map((l: J) => (
          <div key={l.season_id} className="card licence-card">
            <span className="muted small">{l.season}</span>
            <strong className="licence-big">{l.balance}<small> su 8</small></strong>
            <span className="muted small">Warning: {l.warnings ?? 0} · Reprimende: {l.reprimands ?? 0}</span>
          </div>
        ))}
      </div>
      <p className="small-note">Tabella penalità 1.3: 5 punti iniziali, massimo 8. A ogni nuova Season +1 a chi era pilota ufficiale nella Season precedente. A zero si salta un GP e poi si riparte da 3. Ogni 2 warning della stagione: -1 punto.</p>
      <Msg m={msg} />
      <section className="crud">
        <div className="row between"><h3>Decisioni dei giudici <span className="muted count">{(lic.data?.decisions ?? []).length}</span></h3></div>
        {(lic.data?.decisions ?? []).map((d: J) => (
          <div key={d.id} className="card decision-card">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong>{d.category_code ? `${d.category_code} · ` : ""}{d.round ? `R${d.round} ` : ""}{d.event ?? ""}{d.report_code ? ` · ${d.report_code}` : ""}</strong>
              <span className="muted small">{fmtDateTime(d.decided_at)}</span>
            </div>
            <p><strong>{d.outcome === "no_action" ? "Nessuna azione" : describeDecision(d)}</strong></p>
            {d.reason && <p className="decision-reason">{d.reason}</p>}
            {d.appeal ? (
              <div className="card" style={{ background: "var(--panel)", marginTop: 6 }}>
                <span className={`badge${d.appeal.status === "upheld" ? " on" : ""}`}>{APPEAL_ST[d.appeal.status] ?? d.appeal.status}</span>
                <p className="decision-reason" style={{ marginTop: 6 }}>Il tuo reclamo: {d.appeal.text}</p>
                {d.appeal.response && <p className="decision-reason ok-text">Risposta dello staff: {d.appeal.response}</p>}
              </div>
            ) : d.can_appeal ? (
              <div className="row between" style={{ flexWrap: "wrap", marginTop: 4 }}>
                <span className="small-note" style={{ margin: 0 }}>Puoi reclamare entro il {fmtDateTime(d.appeal_deadline)}.</span>
                <button className="btn small" onClick={() => { setMsg(null); setAppealing(d); }}>Reclama</button>
              </div>
            ) : (
              <p className="small-note">Reclamo non più possibile: sono passate più di 48 ore dalla decisione.</p>
            )}
          </div>
        ))}
        {!(lic.data?.decisions ?? []).length && <p className="muted">Nessuna decisione.</p>}
      </section>
      {appealing && (
        <Modal kicker="Reclamo" title={`${appealing.category_code ? `${appealing.category_code} · ` : ""}${appealing.round ? `R${appealing.round} ` : ""}${appealing.event ?? ""}`} busy={busy === appealing.id} onClose={() => setAppealing(null)}
          footer={<><button className="btn" onClick={() => setAppealing(null)}>Annulla</button><button className="btn primary" disabled={busy === appealing.id} onClick={() => void appeal(appealing)}>Invia reclamo</button></>}>
          <div className="info-box" style={{ marginBottom: 14 }}><span className="muted small">Decisione</span><strong>{appealing.outcome === "no_action" ? "Nessuna azione" : describeDecision(appealing)}</strong>{appealing.reason && <span className="small">{appealing.reason}</span>}</div>
          <label>Motivo del reclamo *<textarea rows={4} value={draft[appealing.id] ?? ""} onChange={(e) => setDraft({ ...draft, [appealing.id]: e.target.value })} /></label>
          <p className="small-note" style={{ margin: 0 }}>Entro il {fmtDateTime(appealing.appeal_deadline)}. Lo staff risponde nella tua area.</p>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      <section className="crud">
        <div className="row between"><h3>Movimenti della patente</h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Quando</th><th>Stagione</th><th>Tipo</th><th>Punti</th><th>Motivo</th></tr></thead>
            <tbody>
              {(lic.data?.movements ?? []).map((m: J, i: number) => (
                <tr key={i}><td>{fmtDateTime(m.created_at)}</td><td>{m.season ?? ""}</td><td>{KIND[m.kind] ?? m.kind}</td>
                  <td><strong className={m.delta < 0 ? "neg" : "pos"}>{m.delta > 0 ? `+${m.delta}` : m.delta}</strong></td><td>{m.reason ?? ""}</td></tr>
              ))}
              {!(lic.data?.movements ?? []).length && <tr><td colSpan={5} className="muted">Nessun dato.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
