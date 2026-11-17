import { useState } from "react";
import type { Row } from "../components/CrudPage";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/options";
import { supabase } from "../lib/supabase";

// Testo dei regolamenti DSP: lo stesso usato dal Suggerimento IA in Race Control.
// Chi ha il permesso "Regolamenti → Modifica" può correggerlo qui, senza bisogno di un nuovo rilascio dell'app.
export default function Regulations() {
  const { can } = useAuth();
  const canEdit = can("regulations", "update");
  const regs = useRows("regulations", "key");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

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
