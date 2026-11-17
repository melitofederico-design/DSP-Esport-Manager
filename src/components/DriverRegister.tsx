import { FormEvent, useState } from "react";
import { supabase } from "../lib/supabase";

// Registrazione di un pilota: crea la richiesta che lo staff approva.
export default function DriverRegister({ onBack }: { onBack: (email?: string) => void }) {
  const [f, setF] = useState({ email: "", password: "", password2: "", nickname: "", platform: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (f.password.length < 10) return setMsg("La password deve avere almeno 10 caratteri.");
    if (f.password !== f.password2) return setMsg("Le due password non coincidono.");
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("registrazione", {
      body: { email: f.email, password: f.password, nickname: f.nickname, platform: f.platform, message: f.message },
    });
    setBusy(false);
    if (error) {
      let text = error.message;
      try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* generico */ }
      return setMsg(text);
    }
    if ((data as { ok?: boolean })?.ok) setDone(true);
  }

  if (done) return (
    <div className="card login">
      <h1>Richiesta inviata</h1>
      <p>Grazie! Lo staff DSP controllerà la richiesta e la collegherà alla tua scheda pilota.</p>
      <p className="muted">Potrai entrare con la tua email e la tua password appena la richiesta sarà approvata.</p>
      <button className="btn primary" onClick={() => onBack(f.email)}>Torna al login</button>
    </div>
  );

  return (
    <form className="card login" onSubmit={submit}>
      <h1>Registrazione pilota</h1>
      <p className="small-note">Per i piloti DSP: dopo la registrazione lo staff approva la richiesta e ti collega alla tua scheda.</p>
      <label>Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoFocus /></label>
      <label>Nickname (come in gara)<input value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} required maxLength={40} /></label>
      <label>Piattaforma
        <select value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>
          <option value="">—</option><option value="PC">PC</option><option value="PlayStation">PlayStation</option><option value="Xbox">Xbox</option>
        </select>
      </label>
      <label>Password (min. 10 caratteri)<input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
      <label>Ripeti password<input type="password" value={f.password2} onChange={(e) => setF({ ...f, password2: e.target.value })} required /></label>
      <label>Messaggio per lo staff (facoltativo)<textarea rows={2} maxLength={500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
      {msg && <p className="alert">{msg}</p>}
      <button className="btn primary" disabled={busy}>{busy ? "Invio…" : "Invia richiesta"}</button>
      <button type="button" className="link" onClick={() => onBack()}>Torna al login</button>
    </form>
  );
}
