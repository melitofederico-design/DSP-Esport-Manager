import { useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";
import { AI_SLOW_TEXT, AI_TIMEOUT_MS, invokeErrorText, useElapsed } from "../lib/aiWait";

// Suggerimento IA per Race Control: propone un'analisi e dei valori di decisione,
// ma non decide mai da sola. Il giudice può usarla per precompilare il modulo,
// poi deve sempre verificare, modificare se serve e registrare lui la decisione.
type Proposal = {
  analisi: string;
  esito: "sanzione" | "nessuna_azione";
  secondi_penalita: number | null;
  posizioni_penalita: number | null;
  punti_patente: number | null;
  punti_classifica: number | null;
  squalifica: boolean;
  warning: boolean;
  reprimenda: boolean;
  ultima_posizione_prossimo_gp: boolean;
  motivazione: string;
  confidenza: "bassa" | "media" | "alta";
  immagini_lette: number;
  video_letto: boolean;
  video_nota: string | null;
  link_non_letti: string[];
  fornito_da?: string; // presente solo nelle proposte vecchie date dalla riserva Gemini (tolta il 09/12/2026): ora risponde solo Groq
};

const CONF_LABEL: Record<string, string> = { bassa: "Confidenza bassa", media: "Confidenza media", alta: "Confidenza alta" };

export function proposalToDecisionFields(p: Proposal, driverId: string): Row {
  const sanction = p.esito === "sanzione";
  return {
    driver_id: driverId,
    outcome: sanction ? "sanction" : "no_action",
    time_penalty_seconds: sanction && p.secondi_penalita != null ? String(p.secondi_penalita) : "",
    position_penalty: sanction && p.posizioni_penalita != null ? String(p.posizioni_penalita) : "",
    licence_points: sanction && p.punti_patente != null ? String(p.punti_patente) : "",
    standings_points: sanction && p.punti_classifica != null ? String(p.punti_classifica) : "",
    disqualified: sanction && !!p.squalifica,
    warning: sanction && !!p.warning,
    reprimand: sanction && !!p.reprimenda,
    back_of_grid_next: sanction && !!p.ultima_posizione_prossimo_gp,
    reason: p.motivazione ?? "",
  };
}

export default function AiSuggestion({ reportId, driverId, driverLabel, onUse }: {
  reportId: string; driverId: string; driverLabel: string; onUse: (fields: Row, suggestionId: string | null) => void;
}) {
  const [result, setResult] = useState<Proposal | null>(null);
  const [suggestionId, setSuggestionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const elapsed = useElapsed(busy);

  async function ask() {
    setBusy(true); setErr(""); setResult(null); setSuggestionId(null);
    const { data, error } = await supabase.functions.invoke("race-control-ai", { body: { report_id: reportId, driver_id: driverId }, timeout: AI_TIMEOUT_MS });
    setBusy(false);
    if (error || data?.error) return setErr(await invokeErrorText(error, data, "Il suggerimento IA non è riuscito."));
    setResult(data.suggestion as Proposal);
    setSuggestionId((data.suggestion_id as string) ?? null);
  }

  return (
    <div className="ai-panel">
      <span className="ai-label"><span aria-hidden="true">✦</span> IA · solo proposta</span>
      {!result && (
        <button className="btn small ai" disabled={busy} onClick={() => void ask()}>
          {busy ? `Chiedo all'IA… ${elapsed} s` : `Suggerimento IA per ${driverLabel}`}
        </button>
      )}
      {busy && elapsed >= 20 && <p className="small-note" style={{ marginTop: 8 }}>{AI_SLOW_TEXT}</p>}
      {err && <p className="alert" style={{ marginTop: 8 }}>{err}</p>}
      {result && (
        <div style={{ marginTop: busy ? 0 : 8 }}>
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <strong>Suggerimento IA per {driverLabel}</strong>
            <span className="badge ai">{CONF_LABEL[result.confidenza] ?? result.confidenza}</span>
          </div>
          {result.fornito_da && (
            <p className="warn">
              Il servizio IA principale non era disponibile: questa proposta arriva dalla riserva ({result.fornito_da}). Verificala con un'attenzione in più.
            </p>
          )}
          <p style={{ whiteSpace: "pre-wrap", margin: "8px 0" }}>{result.analisi}</p>
          <p className="small-note" style={{ margin: "0 0 8px" }}>
            Proposta: {result.esito === "nessuna_azione" ? "nessuna azione" : [
              result.secondi_penalita ? `${result.secondi_penalita}s` : null,
              result.posizioni_penalita ? `${result.posizioni_penalita} posizioni` : null,
              result.squalifica ? "squalifica" : null,
              result.punti_patente ? `-${result.punti_patente} patente` : null,
              result.warning ? "warning" : null,
              result.reprimenda ? "reprimenda" : null,
              result.ultima_posizione_prossimo_gp ? "ultima posizione al prossimo GP" : null,
              result.punti_classifica ? `${result.punti_classifica > 0 ? "+" : ""}${result.punti_classifica} punti classifica` : null,
            ].filter(Boolean).join(" · ") || "—"}
          </p>
          {result.immagini_lette > 0 && <p className="small-note">Ha letto {result.immagini_lette} immagine/i allegata/e.</p>}
          {result.video_letto && <p className="small-note">Ha guardato il video allegato.</p>}
          {result.video_nota && <p className="small-note">{result.video_nota}</p>}
          {result.link_non_letti?.length > 0 && (
            <p className="small-note">Altri link non letti dall'IA, da controllare a mano: {result.link_non_letti.join(", ")}</p>
          )}
          <div className="row end" style={{ marginTop: 8 }}>
            <button className="btn small" onClick={() => { setResult(null); setErr(""); }}>Richiudi</button>
            <button className="btn small primary" onClick={() => onUse(proposalToDecisionFields(result, driverId), suggestionId)}>Usa questo suggerimento</button>
          </div>
          <p className="small-note" style={{ marginTop: 8 }}>Questa è solo una proposta dell'IA: non vale come decisione finché un giudice non la registra.</p>
        </div>
      )}
    </div>
  );
}
