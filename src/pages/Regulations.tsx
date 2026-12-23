import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/options";
import { supabase } from "../lib/supabase";
import Modal from "../components/Modal";

type AiStats = { total_suggestions: number; used_exact: number; used_modified: number; ignored: number };

// Testo dei regolamenti DSP: lo stesso usato dal Suggerimento IA in Race Control.
// Chi ha il permesso "Regolamenti → Modifica" può correggerlo qui, senza bisogno di un nuovo rilascio dell'app.
export default function Regulations() {
  const { can } = useAuth();
  const canEdit = can("regulations", "update");
  const canSeeAiStats = can("penalties", "view");
  const regs = useRows("regulations", "key");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiStats, setAiStats] = useState<AiStats | null>(null);

  useEffect(() => {
    if (!canSeeAiStats) return;
    void (async () => {
      const { data } = await supabase.rpc("ai_suggestion_stats");
      setAiStats((data?.[0] as AiStats) ?? null);
    })();
  }, [canSeeAiStats]);

  function start(r: Row) { setEditing(r.key as string); setDraft(r.content as string); setMsg(null); }

  async function save(key: string) {
    setBusy(true);
    const { error } = await supabase.from("regulations").update({ content: draft }).eq("key", key);
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setEditing(null);
    setMsg({ ok: true, text: "Regolamento aggiornato." });
    void regs.reload();
  }

  return (
    <>
      <div className="page-head"><h2>Regolamenti</h2></div>
      <p className="small-note">
        Questo testo è quello che legge anche il Suggerimento IA in Race Control: tienilo aggiornato all'ultima revisione ufficiale.
      </p>
      {canSeeAiStats && aiStats && aiStats.total_suggestions > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <h3>Suggerimento IA: quanto viene usato</h3>
          <p className="small-note" style={{ margin: "0 0 10px" }}>
            Dal Race Control, conteggio di tutte le proposte fatte finora (non solo dell'ultimo periodo).
          </p>
          <div className="row" style={{ gap: 24, flexWrap: "wrap" }}>
            <div><strong>{aiStats.total_suggestions}</strong><div className="small-note">proposte in totale</div></div>
            <div><strong>{aiStats.used_exact}</strong><div className="small-note">usate senza modifiche</div></div>
            <div><strong>{aiStats.used_modified}</strong><div className="small-note">usate ma modificate</div></div>
            <div><strong>{aiStats.ignored}</strong><div className="small-note">mai usate in una decisione</div></div>
          </div>
        </section>
      )}
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {regs.rows.map((r) => (
        <section key={r.key as string} className="card panel" style={{ marginBottom: 16 }}>
          <header className="panel-head">
            <h3>{r.title as string}</h3>
            {canEdit && <button className="btn small" onClick={() => start(r)}>Modifica</button>}
          </header>
          <div className="panel-body">
            <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{(r.content as string) || <span className="muted">Vuoto.</span>}</p>
            <p className="small-note" style={{ margin: "12px 0 0" }}>Ultimo aggiornamento: {r.updated_at ? new Date(r.updated_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome" }) : "—"}</p>
          </div>
        </section>
      ))}
      {editing && (
        <Modal kicker="Modifica" title={(regs.rows.find((r) => r.key === editing)?.title as string) ?? "Regolamento"} size="wide" busy={busy} onClose={() => setEditing(null)}
          footer={<>
            <button className="btn" disabled={busy} onClick={() => setEditing(null)}>Annulla</button>
            <button className="btn primary" disabled={busy} onClick={() => void save(editing)}>{busy ? "Salvataggio…" : "Salva"}</button>
          </>}>
          <label>Testo del regolamento
            <textarea rows={22} style={{ fontFamily: "inherit" }} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {regs.rows.length === 0 && <p className="muted">Nessun regolamento caricato.</p>}
    </>
  );
}
