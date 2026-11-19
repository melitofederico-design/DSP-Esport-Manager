import { useEffect, useState } from "react";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/options";
import { supabase } from "../lib/supabase";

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
      <h2>Regolamenti</h2>
      <p className="small-note">
        Questo testo è quello che legge anche il Suggerimento IA in Race Control: tienilo aggiornato all'ultima revisione ufficiale.
      </p>
      {canSeeAiStats && aiStats && aiStats.total_suggestions > 0 && (
        <section className="card" style={{ marginBottom: 16, background: "var(--panel)" }}>
          <h3 style={{ marginTop: 0 }}>Suggerimento IA: quanto viene usato</h3>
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
        <section key={r.key as string} className="card" style={{ marginBottom: 16 }}>
          <div className="row between" style={{ flexWrap: "wrap" }}>
            <h3 style={{ margin: 0 }}>{r.title as string}</h3>
            {canEdit && editing !== r.key && <button className="btn small" onClick={() => start(r)}>Modifica</button>}
          </div>
          {editing === r.key ? (
            <>
              <textarea rows={20} style={{ width: "100%", marginTop: 10, fontFamily: "inherit" }}
                value={draft} onChange={(e) => setDraft(e.target.value)} />
              <div className="row end" style={{ marginTop: 10 }}>
                <button className="btn" disabled={busy} onClick={() => setEditing(null)}>Annulla</button>
                <button className="btn primary" disabled={busy} onClick={() => void save(r.key as string)}>Salva</button>
              </div>
            </>
          ) : (
            <p style={{ whiteSpace: "pre-wrap", marginTop: 10 }}>{(r.content as string) || <span className="muted">Vuoto.</span>}</p>
          )}
          <p className="small-note" style={{ marginTop: 10 }}>
            Ultimo aggiornamento: {r.updated_at ? new Date(r.updated_at as string).toLocaleString("it-IT") : "—"}
          </p>
        </section>
      ))}
      {regs.rows.length === 0 && <p className="muted">Nessun regolamento caricato.</p>}
    </>
  );
}
