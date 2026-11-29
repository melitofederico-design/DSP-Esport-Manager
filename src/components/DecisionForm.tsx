import type React from "react";
import { useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";
import Modal from "./Modal";
import { parseNewSession } from "../lib/sessionOptions";

// Modulo per registrare la decisione dei giudici su un pilota.
// La decisione aggiorna da sola risultato, classifica e patente (vedi migrazione 0010).
type Props = {
  seasonId: string;
  categoryId: string;
  eventId?: string;
  reportId?: string;
  drivers: Row[];                 // piloti proposti per primi (coinvolti)
  allDrivers: Row[];
  sessions: { id: string; label: string }[];
  defaultSessionId?: string;
  initial?: Row;                  // per precompilare dal Suggerimento IA (il giudice verifica/modifica comunque)
  aiSuggestionId?: string | null;  // se la decisione nasce da un Suggerimento IA: per capire quanto viene seguito nel tempo
  onSaved: () => void;
  onCancel: () => void;
  title?: string;
  children?: React.ReactNode;   // contenuto in cima alla finestra (es. scelta della gara)
};

const num = (v: string): number | null => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));

// Campi sostanziali di una sanzione (non la motivazione, spesso riformulata anche
// quando il valore resta lo stesso): usati solo per capire se il Suggerimento IA
// è stato seguito esattamente o modificato, mai per bloccare o correggere nulla.
const AI_COMPARE_KEYS = [
  "outcome", "time_penalty_seconds", "position_penalty", "licence_points", "standings_points",
  "disqualified", "warning", "reprimand", "back_of_grid_next",
] as const;

export default function DecisionForm(p: Props) {
  const [f, setF] = useState<Row>({
    driver_id: p.drivers[0]?.id ?? "", outcome: "sanction", target_session_id: p.defaultSessionId ?? "",
    time_penalty_seconds: "", position_penalty: "", licence_points: "", standings_points: "",
    disqualified: false, warning: false, reprimand: false, back_of_grid_next: false, reason: "",
    ...p.initial,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  const others = p.allDrivers.filter((d) => !p.drivers.some((x) => x.id === d.id));
  const sanction = f.outcome === "sanction";
  const needsSession = sanction && (num(f.time_penalty_seconds) || num(f.position_penalty) || f.disqualified);

  async function save() {
    setErr("");
    if (!f.driver_id) return setErr("Scegli il pilota.");
    if (needsSession && !f.target_session_id) return setErr("Secondi, posizioni e squalifica vanno applicati a una gara: scegli quale.");
    if (sanction && !needsSession && !num(f.licence_points) && !num(f.standings_points) && !f.warning && !f.reprimand && !f.back_of_grid_next)
      return setErr("Indica almeno una sanzione, oppure scegli \"Nessuna azione\".");
    setBusy(true);
    // Gara scelta senza risultato ancora caricato: si crea la sessione (vuota) e la penalità
    // si applica da sola quando il risultato viene caricato.
    let targetId: string | null = sanction ? f.target_session_id || null : null;
    const fresh = targetId ? parseNewSession(targetId) : null;
    if (fresh) {
      const r = await supabase.rpc("ensure_session", { p_event: fresh.eventId, p_kind: fresh.kind });
      if (r.error) { setBusy(false); return setErr(r.error.message); }
      targetId = r.data as string;
    }
    const row = {
      season_id: p.seasonId, category_id: p.categoryId || null, event_id: p.eventId || null, report_id: p.reportId || null,
      driver_id: f.driver_id, outcome: f.outcome, target_session_id: targetId,
      time_penalty_seconds: sanction ? num(f.time_penalty_seconds) : null,
      position_penalty: sanction ? num(f.position_penalty) : null,
      licence_points: sanction ? num(f.licence_points) : null,
      standings_points: sanction ? num(f.standings_points) : null,
      disqualified: sanction && !!f.disqualified, warning: sanction && !!f.warning,
      reprimand: sanction && !!f.reprimand, back_of_grid_next: sanction && !!f.back_of_grid_next,
      reason: f.reason || null,
    };
    if (p.aiSuggestionId && p.initial && f.driver_id === p.initial.driver_id) {
      (row as Record<string, unknown>).ai_suggestion_id = p.aiSuggestionId;
      (row as Record<string, unknown>).ai_suggestion_followed_exactly =
        AI_COMPARE_KEYS.every((k) => String(f[k] ?? "") === String(p.initial![k] ?? ""));
    }
    const { error } = await supabase.from("decisions").insert(row);
    if (!error && p.reportId) await supabase.from("incident_reports").update({ status: "decided" }).eq("id", p.reportId);
    setBusy(false);
    if (error) return setErr(error.message);
    p.onSaved();
  }

  return (
    <Modal kicker="Nuova" title={p.title ?? "Decisione dei giudici"} busy={busy} onClose={p.onCancel}
      footer={<>
        <button className="btn" disabled={busy} onClick={p.onCancel}>Annulla</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvataggio…" : "Registra decisione"}</button>
      </>}>
      {p.children}
      <div className="form-grid">
        <label>Pilota *
          <select value={f.driver_id} onChange={(e) => set("driver_id", e.target.value)}>
            <option value="">—</option>
            {p.drivers.length > 0 && <optgroup label="Coinvolti">{p.drivers.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</optgroup>}
            <optgroup label="Tutti i piloti">{others.map((d) => <option key={d.id} value={d.id}>{d.nickname}</option>)}</optgroup>
          </select>
        </label>
        <label>Esito
          <select value={f.outcome} onChange={(e) => set("outcome", e.target.value)}>
            <option value="sanction">Sanzione</option>
            <option value="no_action">Nessuna azione</option>
          </select>
        </label>
        {sanction && <>
          <label>Secondi di penalità<input type="number" min="0" value={f.time_penalty_seconds} onChange={(e) => set("time_penalty_seconds", e.target.value)} /></label>
          <label>Posizioni di penalità<input type="number" min="0" value={f.position_penalty} onChange={(e) => set("position_penalty", e.target.value)} /></label>
          <label>Punti patente tolti<input type="number" min="0" value={f.licence_points} onChange={(e) => set("licence_points", e.target.value)} /></label>
          <label>Punti in classifica piloti<input type="number" value={f.standings_points} placeholder="es. -10" onChange={(e) => set("standings_points", e.target.value)} /></label>
          <label className="wide">Gara su cui applicare secondi, posizioni o squalifica
            <select value={f.target_session_id} onChange={(e) => set("target_session_id", e.target.value)}>
              <option value="">— nessuna —</option>
              {p.sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <small className="muted">Regolamento 7.5: se il pilota si è ritirato nella Sprint, scegli la prima gara utile. Puoi scegliere qualsiasi gara del calendario: se il risultato non è ancora stato caricato, la penalità si applica da sola appena lo carichi.</small>
          </label>
          <label className="check"><input type="checkbox" checked={!!f.warning} onChange={(e) => set("warning", e.target.checked)} />Warning (2 = -1 punto patente)</label>
          <label className="check"><input type="checkbox" checked={!!f.reprimand} onChange={(e) => set("reprimand", e.target.checked)} />Reprimenda (2 = ultima posizione)</label>
          <label className="check"><input type="checkbox" checked={!!f.disqualified} onChange={(e) => set("disqualified", e.target.checked)} />Squalifica dalla gara</label>
          <label className="check"><input type="checkbox" checked={!!f.back_of_grid_next} onChange={(e) => set("back_of_grid_next", e.target.checked)} />Partenza dall'ultima posizione al prossimo GP</label>
        </>}
        <label className="wide">Motivazione<textarea rows={3} value={f.reason} onChange={(e) => set("reason", e.target.value)} /></label>
      </div>
      {err && <p className="alert">{err}</p>}
    </Modal>
  );
}

// Descrizione breve di una decisione, per gli elenchi
export function describeDecision(d: Row): string {
  if (d.outcome === "no_action") return "Nessuna azione";
  const out: string[] = [];
  if (d.time_penalty_seconds) out.push(`+${d.time_penalty_seconds} s`);
  if (d.position_penalty) out.push(`${d.position_penalty} posizioni`);
  if (d.disqualified) out.push("squalifica");
  if (d.licence_points) out.push(`-${d.licence_points} patente`);
  if (d.warning) out.push("warning");
  if (d.reprimand) out.push("reprimenda");
  if (d.back_of_grid_next) out.push("ultima posizione al prossimo GP");
  if (d.standings_points) out.push(`${d.standings_points > 0 ? "+" : ""}${d.standings_points} punti in classifica`);
  return out.join(" · ") || "—";
}
