import { FormEvent, useState } from "react";
import { supabase, configMissing } from "../lib/supabase";
import logo from "../assets/dsp-logo-mascotte.jpg";

type Mode = "login" | "forgot" | "verify";

function friendly(msg: string): string {
  if (/invalid login/i.test(msg)) return "Email o password non corretti.";
  if (/banned|disabled/i.test(msg)) return "Account disattivato. Contatta un amministratore.";
  if (/token|otp|expired/i.test(msg)) return "Codice non valido o scaduto.";
  return msg;
}

export default function Login() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
        if (error) throw error;
        setMode("verify");
        setMsg("Se l'indirizzo è registrato riceverai un'email con un codice.");
      } else {
        if (password.length < 10) throw new Error("La nuova password deve avere almeno 10 caratteri.");
        const { error: vErr } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "recovery" });
        if (vErr) throw vErr;
        const { error: uErr } = await supabase.auth.updateUser({ password });
        if (uErr) throw uErr;
      }
    } catch (err) {
      setMsg(friendly(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <img className="login-logo" src={logo} alt="DSP eSport Community" />
        <h1>DSP eSport Manager</h1>
        {configMissing && (
          <p className="alert">Configurazione mancante: URL e chiave pubblica di Supabase non impostati nell'app.</p>
        )}
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        {mode === "login" && (
          <label>Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
        )}
        {mode === "verify" && (
          <>
            <label>Codice ricevuto per email
              <input value={code} onChange={(e) => setCode(e.target.value)} required inputMode="numeric" />
            </label>
            <label>Nuova password (min. 10 caratteri)
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
          </>
        )}
        {msg && <p className="alert">{msg}</p>}
        <button className="btn primary" disabled={busy || configMissing}>
          {mode === "login" ? "Accedi" : mode === "forgot" ? "Invia codice" : "Imposta nuova password"}
        </button>
        {mode === "login" ? (
          <button type="button" className="link" onClick={() => { setMode("forgot"); setMsg(null); }}>Password dimenticata?</button>
        ) : (
          <button type="button" className="link" onClick={() => { setMode("login"); setMsg(null); }}>Torna al login</button>
        )}
      </form>
    </div>
  );
}
