import { useEffect, useRef, useState } from "react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { AI_SLOW_TEXT, AI_TIMEOUT_MS, invokeErrorText, useElapsed } from "../lib/aiWait";

// Chat persistente tra giudici su una segnalazione. Un giudice può scrivere un
// messaggio semplice (visibile agli altri giudici) oppure, se vuole, girarlo
// all'IA e ricevere una risposta nella stessa conversazione: l'IA vede tutta
// la chat precedente, non solo l'ultima domanda. L'IA risponde solo quando
// interpellata: non entra mai di sua iniziativa nella chat.
type ChatMsg = {
  id: string;
  author_kind: "staff" | "ai";
  author_name: string | null;
  message: string;
  ai_model: string | null;
  created_at: string;
};

export default function RaceControlChat({ reportId }: { reportId: string }) {
  const { can } = useAuth();
  const canChat = can("race_control", "create");
  const canAskAi = can("penalties", "create");
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "ask">("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState("");          // domanda all'IA in attesa di risposta (mostrata subito)
  const elapsed = useElapsed(busy === "ask");
  const bottomRef = useRef<HTMLDivElement>(null);

  async function load() {
    const { data } = await supabase.from("race_control_chat").select("*").eq("report_id", reportId).order("created_at");
    setMsgs((data ?? []) as ChatMsg[]);
    setLoading(false);
  }

  useEffect(() => { void load(); }, [reportId]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length, pending]);

  async function send(ask: boolean) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(ask ? "ask" : "send");
    setErr("");
    if (ask) { setPending(message); setText(""); }
    const { data, error } = await supabase.functions.invoke("race-control-ai", {
      body: { action: ask ? "ask" : "message", report_id: reportId, message },
      timeout: AI_TIMEOUT_MS,
    });
    setBusy(""); setPending("");
    if (error || data?.error) {
      if (ask) setText(message);
      setErr(await invokeErrorText(error, data, "Invio non riuscito."));
      await load();   // la domanda può essere già stata salvata
      return;
    }
    setText("");
    if (data?.ai_error) setErr(`Messaggio inviato, ma l'IA non ha risposto: ${data.ai_error}`);
    await load();
  }

  if (!canChat) return null;

  return (
    <div className="card chat-panel" style={{ marginTop: 16 }}>
      <h3 style={{ marginTop: 0 }}>Chat tra giudici</h3>
      {loading && <p className="muted">Carico la chat…</p>}
      {!loading && msgs.length === 0 && !pending && <p className="muted">Nessun messaggio ancora. Scrivi il primo.</p>}
      {(msgs.length > 0 || pending) && (
        <div className="chat-scroll">
          {msgs.map((m) => (
            <div key={m.id} className={`chat-bubble${m.author_kind === "ai" ? " ai" : ""}`}>
              <div className="row between" style={{ gap: 8 }}>
                <strong>{m.author_kind === "ai" ? <><span aria-hidden="true">✦ </span>{`IA${m.ai_model ? ` (${m.ai_model})` : ""}`} <span className="badge ai">solo proposta</span></> : m.author_name || "Staff"}</strong>
                <span className="small-note">{new Date(m.created_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</span>
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: "4px 0 0" }}>{m.message}</p>
            </div>
          ))}
          {pending && (
            <>
              <div className="chat-bubble"><strong>Tu</strong><p style={{ whiteSpace: "pre-wrap", margin: "4px 0 0" }}>{pending}</p></div>
              <div className="chat-bubble ai">
                <strong><span aria-hidden="true">✦ </span>IA</strong>
                <p className="muted" style={{ margin: "4px 0 0" }}>Sta rispondendo… {elapsed} s</p>
                {elapsed >= 20 && <p className="small-note" style={{ margin: "4px 0 0" }}>{AI_SLOW_TEXT}</p>}
              </div>
            </>
          )}
          <div ref={bottomRef} />
        </div>
      )}
      {err && <p className="alert" style={{ marginTop: 8 }}>{err}</p>}
      <textarea
        rows={2}
        placeholder="Scrivi un messaggio ai giudici…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ marginTop: 10 }}
      />
      <div className="row end" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <button className="btn small" disabled={!text.trim() || !!busy} onClick={() => void send(false)}>
          {busy === "send" ? "Invio…" : "Invia messaggio"}
        </button>
        {canAskAi && (
          <button className="btn small primary" disabled={!text.trim() || !!busy} onClick={() => void send(true)}>
            {busy === "ask" ? `Chiedo all'IA… ${elapsed} s` : "Invia e chiedi all'IA"}
          </button>
        )}
      </div>
    </div>
  );
}
