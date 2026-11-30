import LanguagePicker from "./LanguagePicker";
import DriverRegister from "./DriverRegister";
import { FormEvent, useEffect, useState } from "react";
import { supabase, configMissing, secureStorage, hasKeyring } from "../lib/supabase";
import { signInWithProvider, startPasswordRecovery, type OAuthProvider, type Recovery } from "../lib/oauth";
import { loginEmail } from "../lib/username";
import logo from "../assets/dsp-logo-mascotte.jpg";

type Mode = "login" | "forgot" | "wait" | "newpw";

// Dati salvati nel Windows Credential Manager (cifrato da Windows, valido solo per questo utente Windows).
const KEY_EMAIL = "dsp.login.email";
const KEY_PW = "dsp.login.password";

function friendly(msg: string): string {
  if (/invalid login/i.test(msg)) return "Email (o nome utente) o password non corretti.";
  if (/banned|disabled/i.test(msg)) return "Account disattivato. Contatta un amministratore.";
  if (/token|otp|expired|invalid.*(link|code)|code verifier|flow state/i.test(msg)) return "Link non valido o scaduto: richiedine uno nuovo.";
  if (/rate limit|too many|security purposes/i.test(msg)) return "Troppe richieste: aspetta qualche minuto e riprova.";
  // il servizio email gratuito di Supabase manda le email solo allo staff del progetto
  if (/not authorized|error sending|sending recovery email|smtp/i.test(msg)) return "Non è stato possibile inviarti l'email. Per reimpostare la password contatta lo staff DSP: te ne darà una nuova.";
  return msg;
}

export default function Login() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [savedPw, setSavedPw] = useState("");
  const [rememberEmail, setRememberEmail] = useState(false);
  const [rememberPw, setRememberPw] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [register, setRegister] = useState(false);
  const [social, setSocial] = useState<OAuthProvider | null>(null);
  const [abort, setAbort] = useState<AbortController | null>(null);

  // messaggio lasciato da un accesso rifiutato (es. staff con Discord/Google)
  useEffect(() => {
    try { const n = sessionStorage.getItem("dsp.login.notice"); if (n) { setMsg(n); sessionStorage.removeItem("dsp.login.notice"); } } catch { /* nessun messaggio */ }
  }, []);

  async function socialLogin(p: OAuthProvider) {
    const ac = new AbortController();
    setAbort(ac); setSocial(p); setMsg(null);
    try { await signInWithProvider(p, ac.signal); }
    catch (err) { setMsg(friendly(err instanceof Error ? err.message : String(err))); }
    finally { setSocial(null); setAbort(null); }
  }

  // All'apertura: ricompila email (e password, se l'utente l'aveva chiesto)
  useEffect(() => {
    (async () => {
      try {
        const e = await secureStorage.getItem(KEY_EMAIL);
        if (e) { setEmail(e); setRememberEmail(true); }
        if (hasKeyring) {
          const p = await secureStorage.getItem(KEY_PW);
          if (p) { setPassword(p); setSavedPw(p); setRememberPw(true); setRememberEmail(true); }
        }
      } catch { /* nessun dato salvato */ }
    })();
  }, []);

  async function persistChoices() {
    try {
      if (rememberEmail) await secureStorage.setItem(KEY_EMAIL, email.trim());
      else await secureStorage.removeItem(KEY_EMAIL);
      if (hasKeyring && rememberPw) await secureStorage.setItem(KEY_PW, password);
      else await secureStorage.removeItem(KEY_PW);
    } catch { /* il login resta valido anche se il salvataggio fallisce */ }
  }

  async function forgetSaved() {
    try {
      await secureStorage.removeItem(KEY_EMAIL);
      await secureStorage.removeItem(KEY_PW);
    } catch { /* ignora */ }
    setEmail(""); setPassword(""); setSavedPw("");
    setRememberEmail(false); setRememberPw(false);
    setMsg("Dati salvati rimossi da questo computer.");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "login") {
        // si può entrare con l'email oppure con il nome utente (account senza email, per esempio dei giudici)
        const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(email), password });
        if (error) throw error;
        await persistChoices();
      } else if (mode === "forgot") {
        if (!email.includes("@")) throw new Error("Gli account con nome utente non hanno un'email: la nuova password te la dà un amministratore (pagina Utenti, Reimposta password).");
        const ac = new AbortController();
        setAbort(ac);
        setPassword("");
        try {
          const r = await startPasswordRecovery(email.trim(), () => { setMode("wait"); setBusy(false); }, ac.signal);
          setRecovery(r);
          setMode("newpw");
          setMsg("Link confermato: scegli la nuova password.");
        } catch (err) {
          if (ac.signal.aborted) return;   // l'utente è tornato al login
          setMode("forgot");
          throw err;
        } finally {
          setAbort(null);
        }
      } else if (mode === "newpw" && recovery) {
        if (password.length < 10) throw new Error("La nuova password deve avere almeno 10 caratteri.");
        try { await secureStorage.removeItem(KEY_PW); } catch { /* la vecchia password salvata non vale più */ }
        await recovery.finish(password);
      }
    } catch (err) {
      setMsg(friendly(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  const hasSaved = rememberEmail || rememberPw || !!savedPw;

  if (register) return (
    <div className="login-wrap">
      <DriverRegister onBack={(em) => { setRegister(false); if (em) setEmail(em); setMsg(null); }} />
    </div>
  );

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <img className="login-logo" src={logo} alt="DSP eSport Community" />
        <h1>DSP eSport Manager</h1>
        <LanguagePicker />
        {configMissing && (
          <p className="alert">Configurazione mancante: URL e chiave pubblica di Supabase non impostati nell'app.</p>
        )}
        <label>{mode === "login" ? "Email o nome utente" : "Email"}
          <input type="text" inputMode="email" autoCapitalize="none" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} readOnly={mode === "wait" || mode === "newpw"} required autoFocus />
        </label>
        {mode === "login" && (
          <label>Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
        )}
        {mode === "wait" && (
          <div className="oauth-wait">
            <p>Ti abbiamo mandato un'email. Aprila (anche dal telefono) e premi il link <b>"Reset password"</b>.</p>
            <p className="small-note">Lascia aperta questa schermata: appena premi il link, qui ti verrà chiesta la nuova password. Se l'email non arriva, guarda anche nello spam.</p>
          </div>
        )}
        {mode === "newpw" && (
          <label>Nuova password (min. 10 caratteri)
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
          </label>
        )}

        {mode === "login" && (
          <>
            <label className="check">
              <input type="checkbox" checked={rememberEmail}
                onChange={(e) => { setRememberEmail(e.target.checked); if (!e.target.checked) setRememberPw(false); }} />
              Ricorda la mia email
            </label>
            {hasKeyring && (
              <label className="check">
                <input type="checkbox" checked={rememberPw}
                  onChange={(e) => { setRememberPw(e.target.checked); if (e.target.checked) setRememberEmail(true); }} />
                Ricorda anche la password su questo computer
              </label>
            )}
            {rememberPw && (
              <p className="small-note">
                La password è salvata in Windows Credential Manager, protetta dal tuo utente Windows.
                Non usare questa opzione su computer condivisi.
              </p>
            )}
          </>
        )}

        {msg && <p className="alert">{msg}</p>}
        {mode !== "wait" && (
          <button className="btn primary" disabled={busy || configMissing}>
            {mode === "login" ? "Accedi" : mode === "forgot" ? "Invia email" : "Imposta nuova password"}
          </button>
        )}
        {mode === "login" ? (
          <button type="button" className="link" onClick={() => { setMode("forgot"); setMsg(null); }}>Password dimenticata?</button>
        ) : (
          <button type="button" className="link" onClick={() => { abort?.abort(); setRecovery(null); setMode("login"); setPassword(savedPw); setMsg(null); }}>Torna al login</button>
        )}
        {mode === "login" && (
          <div className="oauth">
            <div className="oauth-sep"><span>oppure, per i piloti</span></div>
            {social ? (
              <div className="oauth-wait">
                <p>Completa l'accesso con {social === "discord" ? "Discord" : "Google"} nel browser, poi torna qui.</p>
                <button type="button" className="btn small" onClick={() => abort?.abort()}>Annulla</button>
              </div>
            ) : (
              <div className="oauth-row">
                <button type="button" className="btn oauth-btn discord" disabled={busy || configMissing} onClick={() => void socialLogin("discord")}>Continua con Discord</button>
                <button type="button" className="btn oauth-btn google" disabled={busy || configMissing} onClick={() => void socialLogin("google")}>
                  <b style={{ color: "#4285F4" }}>G</b><b style={{ color: "#EA4335" }}>o</b><b style={{ color: "#FBBC05" }}>o</b><b style={{ color: "#4285F4" }}>g</b><b style={{ color: "#34A853" }}>l</b><b style={{ color: "#EA4335" }}>e</b>
                  <span style={{ marginLeft: 8 }}>Continua con Google</span>
                </button>
              </div>
            )}
            <p className="small-note" style={{ textAlign: "center" }}>Lo staff entra con email (o nome utente) e password. Il primo accesso con Discord o Google va approvato dallo staff DSP.</p>
          </div>
        )}
        {mode === "login" && (
          <button type="button" className="link" onClick={() => { setRegister(true); setMsg(null); }}>Sei un pilota DSP? Registrati</button>
        )}
        {mode === "login" && hasSaved && (
          <button type="button" className="link" onClick={forgetSaved}>Dimentica i dati salvati su questo computer</button>
        )}
      </form>
    </div>
  );
}
