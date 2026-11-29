import { FormEvent, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { isOAuthSession } from "../lib/oauth";

// Account senza accesso: se è un pilota in attesa, lo dice chiaramente.
export default function PendingAccess({ onSignOut }: { onSignOut: () => void }) {
  const { session } = useAuth();
  const [req, setReq] = useState<Row | null | undefined>(undefined);
  const load = () => supabase.from("driver_requests").select("*").order("created_at", { ascending: false }).limit(1)
    .then(({ data }) => setReq(((data ?? []) as Row[])[0] ?? null));
  useEffect(() => { void load(); }, []);

  // Account nato con Discord/Google: non ha ancora chiesto di essere pilota
  const social = isOAuthSession(session?.access_token);
  const md = (session?.user.user_metadata ?? {}) as Record<string, string>;
  const [f, setF] = useState({ nickname: "", platform: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setF((x) => (x.nickname ? x : { ...x, nickname: (md.custom_claims as unknown as { global_name?: string })?.global_name ?? md.full_name ?? md.name ?? "" })); }, [session?.user.id]);
  async function send(e: FormEvent) {
    e.preventDefault(); setErr(null); setBusy(true);
    const { error } = await supabase.rpc("request_driver_access", { p_nickname: f.nickname, p_platform: f.platform || null, p_message: f.message || null });
    setBusy(false);
    if (error) return setErr(error.message);
    void load();
  }
  return (
    <div className="login-wrap">
      <div className="card login">
        {req?.status === "pending" ? (
          <>
            <h1>Richiesta in attesa</h1>
            <p>La tua richiesta come pilota (<strong>{req.requested_nickname}</strong>) è arrivata allo staff DSP.</p>
            <p className="muted">Potrai entrare appena sarà approvata. Riprova più tardi.</p>
          </>
        ) : req?.status === "rejected" ? (
          <>
            <h1>Richiesta non approvata</h1>
            <p className="muted">Lo staff DSP non ha approvato la richiesta{req.decision_note ? `: ${req.decision_note}` : "."} Per chiarimenti contatta lo staff su Discord.</p>
          </>
        ) : social && req === null ? (
          <form onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h1>Richiesta di accesso pilota</h1>
            <p className="muted">Sei entrato con {session?.user.app_metadata?.provider === "discord" ? "Discord" : "Google"}. Per usare l'app lo staff DSP deve collegare il tuo account alla tua scheda pilota.</p>
            <label>Il tuo nickname<input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} required minLength={2} maxLength={40} /></label>
            <label>Piattaforma
              <select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>
                <option value="">—</option><option>PC</option><option>PlayStation</option><option>Xbox</option>
              </select>
            </label>
            <label>Messaggio per lo staff (facoltativo)<textarea rows={2} maxLength={500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
            {err && <p className="alert">{err}</p>}
            <button className="btn primary" disabled={busy}>Invia la richiesta</button>
          </form>
        ) : (
          <>
            <h1>Accesso non attivo</h1>
            <p className="muted">Il tuo account non è ancora abilitato. Contatta un amministratore DSP.</p>
          </>
        )}
        <button className="btn" onClick={onSignOut}>Esci</button>
      </div>
    </div>
  );
}
