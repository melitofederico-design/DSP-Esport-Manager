import { type FormEvent, useMemo, useState } from "react";
import { itDate } from "../../lib/options";
import { openLink } from "../../lib/twitch";
import Modal from "../../components/Modal";
import { call, fmtDateTime, linesToUrls, useCall, type J } from "../api";
import { type Ctx, Msg } from "../shared";

// ------------------------------------------------------------------ Segnalazioni e difese
const SESSIONS = [{ v: "race", l: "Gara" }, { v: "sprint", l: "Sprint" }, { v: "qualifying", l: "Qualifica" }, { v: "other", l: "Altro" }];
const REP_ST: Record<string, string> = { open: "Aperta", decided: "Decisa", dismissed: "Archiviata" };
export function Reports(_ctx: Ctx) {
  const evs = useCall<J[]>("pilota_report_events", {});
  const mine = useCall<J[]>("pilota_reports", {});
  const [f, setF] = useState({ event: "", session: "race", lap: "", corner: "", involved: [] as string[], description: "", media: "" });
  const [def, setDef] = useState<Record<string, { text: string; media: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [defending, setDefending] = useState<J | null>(null);
  const ev = (evs.data ?? []).find((e: J) => e.id === f.event);
  const late = ev && new Date(ev.report_deadline).getTime() < Date.now();
  const sorted = useMemo(() => mine.data ?? [], [mine.data]);

  async function submit(x: FormEvent) {
    x.preventDefault();
    if (!f.event) return setMsg({ ok: false, text: "Scegli la gara." });
    if (!f.involved.length) return setMsg({ ok: false, text: "Scegli almeno un pilota segnalato." });
    if (!f.description.trim()) return setMsg({ ok: false, text: "Scrivi la tua versione dei fatti." });
    setBusy(true);
    try {
      const code = await call<string>("pilota_submit_report", { p_event: f.event, p_session_kind: f.session, p_lap: f.lap, p_corner: f.corner,
        p_involved: f.involved, p_description: f.description, p_media: linesToUrls(f.media) });
      setMsg({ ok: true, text: `Segnalazione inviata: codice ${code}.` });
      setF({ event: "", session: "race", lap: "", corner: "", involved: [], description: "", media: "" });
      setNewOpen(false);
      mine.reload();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  }
  async function defend(r: J) {
    const d = def[r.id] ?? { text: "", media: "" };
    if (!d.text.trim()) return setMsg({ ok: false, text: "Scrivi la tua versione dei fatti." });
    try {
      await call("pilota_submit_defense", { p_report: r.id, p_text: d.text, p_media: linesToUrls(d.media) });
      setMsg({ ok: true, text: "Difesa inviata." }); setDef({ ...def, [r.id]: { text: "", media: "" } }); setDefending(null); mine.reload();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }

  return (
    <>
      <div className="page-head">
        <h2>Segnalazioni</h2>
        <button className="btn primary" onClick={() => { setMsg(null); setNewOpen(true); }}>+ Nuova segnalazione</button>
      </div>
      <Msg m={msg} />
      {newOpen && (
        <Modal kicker="Nuova" title="Segnalazione" size="wide" busy={busy} onClose={() => setNewOpen(false)}
          footer={<><button className="btn" disabled={busy} onClick={() => setNewOpen(false)}>Annulla</button>
            <button className="btn primary" form="new-report" type="submit" disabled={busy}>{busy ? "Invio…" : late ? "Invia comunque" : "Invia segnalazione"}</button></>}>
          <form id="new-report" className="form-grid" onSubmit={submit}>
          <label>Gara *
            <select value={f.event} onChange={(e) => setF({ ...f, event: e.target.value, involved: [] })}>
              <option value="">— scegli —</option>
              {(evs.data ?? []).map((e: J) => <option key={e.id} value={e.id}>{e.category_code} · R{e.round} {e.title} ({itDate(e.starts_on)})</option>)}
            </select>
          </label>
          <label>Sessione
            <select value={f.session} onChange={(e) => setF({ ...f, session: e.target.value })}>
              {SESSIONS.filter((s) => s.v !== "sprint" || ev?.has_sprint).map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
            </select>
          </label>
          <label>Giro<input value={f.lap} onChange={(e) => setF({ ...f, lap: e.target.value })} /></label>
          <label>Curva<input value={f.corner} onChange={(e) => setF({ ...f, corner: e.target.value })} /></label>
          {ev && (
            <fieldset className="topics">
              <legend>Piloti segnalati *</legend>
              {(ev.drivers ?? []).map((d: J) => (
                <label key={d.id} className="check"><input type="checkbox" checked={f.involved.includes(d.id)}
                  onChange={(x) => setF({ ...f, involved: x.target.checked ? [...f.involved, d.id] : f.involved.filter((y) => y !== d.id) })} /> {d.nickname}</label>
              ))}
            </fieldset>
          )}
          <label className="wide">Descrizione / versione dei fatti *<textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
          <label className="wide">Link clip video/immagini (uno per riga)<textarea rows={2} value={f.media} onChange={(e) => setF({ ...f, media: e.target.value })} /></label>
          <p className="small-note wide">Un video allegato viene guardato anche dall'IA che aiuta i giudici; se ce ne sono più di uno, viene letto solo il primo.</p>
          {ev && <p className={`small-note wide${late ? " alert-text" : ""}`}>Scadenza (regolamento 7.3): {fmtDateTime(ev.report_deadline)}{late ? " – scaduta: lo staff valuterà" : ""}</p>}
        </form>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      <section className="crud">
        <div className="row between"><h3>Le mie segnalazioni e quelle che mi riguardano <span className="muted count">{sorted.length}</span></h3></div>
        {sorted.map((r: J) => (
          <div key={r.id} className="card decision-card">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <strong>{r.code} · {r.category_code} R{r.round} {r.event}</strong>
              <span className={`badge${r.status === "open" ? " on" : ""}`}>{REP_ST[r.status] ?? r.status}</span>
            </div>
            <p className="muted small">{r.i_reported ? "Segnalata da me" : `Segnalato da ${r.reporter ?? "?"}`} · Coinvolti: {r.involved ?? ""} · {fmtDateTime(r.submitted_at)}{r.lap ? ` · giro ${r.lap}` : ""}{r.corner ? ` · curva ${r.corner}` : ""}</p>
            <p className="decision-reason">{r.description}</p>
            {(r.media_urls ?? []).map((u: string) => <button key={u} className="btn small" onClick={() => void openLink(u)}>Clip</button>)}
            {(r.my_defenses ?? []).map((d: J, i: number) => <p key={i} className="ok-text">La mia difesa ({fmtDateTime(d.submitted_at)}): {d.text}</p>)}
            {r.i_am_involved && r.status === "open" && (
              <div className="row between" style={{ flexWrap: "wrap" }}>
                <span className="small-note" style={{ margin: 0 }}>Scadenza difesa: {fmtDateTime(r.defense_deadline)}</span>
                <button className="btn small primary" onClick={() => { setMsg(null); setDefending(r); }}>Scrivi la difesa</button>
              </div>
            )}
          </div>
        ))}
        {!sorted.length && <p className="muted">Nessuna segnalazione.</p>}
      </section>
      {defending && (() => {
        const r = defending;
        const lateD = new Date(r.defense_deadline).getTime() < Date.now();
        return (
          <Modal kicker="Difesa" title={`${r.code} · ${r.category_code} R${r.round} ${r.event}`} onClose={() => setDefending(null)}
            footer={<><button className="btn" onClick={() => setDefending(null)}>Annulla</button><button className="btn primary" onClick={() => void defend(r)}>{lateD ? "Invia comunque" : "Invia difesa"}</button></>}>
            <div className="info-box" style={{ marginBottom: 14 }}><span className="muted small">Segnalazione</span><span>{r.description}</span></div>
            <label>La mia difesa *<textarea rows={4} value={def[r.id]?.text ?? ""} onChange={(e) => setDef({ ...def, [r.id]: { text: e.target.value, media: def[r.id]?.media ?? "" } })} /></label>
            <label>Link clip video/immagini (uno per riga)<textarea rows={2} value={def[r.id]?.media ?? ""} onChange={(e) => setDef({ ...def, [r.id]: { text: def[r.id]?.text ?? "", media: e.target.value } })} /></label>
            <p className="small-note">Un video allegato viene guardato anche dall'IA che aiuta i giudici; se ce ne sono più di uno, viene letto solo il primo.</p>
            <p className={`small-note${lateD ? " alert-text" : ""}`} style={{ margin: 0 }}>Scadenza difesa: {fmtDateTime(r.defense_deadline)}{lateD ? " – scaduta: lo staff valuterà" : ""}</p>
            {msg && !msg.ok && <p className="alert">{msg.text}</p>}
          </Modal>
        );
      })()}
    </>
  );
}
