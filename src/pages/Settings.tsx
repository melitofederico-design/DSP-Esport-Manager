import { FormEvent, useState } from "react";
import LanguagePicker from "../components/LanguagePicker";
import UpdateCheckButton from "../components/UpdateCheckButton";
import { supabase } from "../lib/supabase";
import { useTheme } from "../lib/theme";

// Pagina Impostazioni (staff e piloti): profilo, password, tema, lingua, aggiornamenti.
export default function Settings({ name, email, roleLabel, onSignOut }: {
  name: string; email?: string | null; roleLabel: string; onSignOut: () => void;
}) {
  const [theme, toggleTheme] = useTheme();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (p1.length < 10) return setMsg({ ok: false, text: "La password deve avere almeno 10 caratteri." });
    if (p1 !== p2) return setMsg({ ok: false, text: "Le due password non coincidono." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setP1(""); setP2("");
    setMsg({ ok: true, text: "Password aggiornata." });
  }

  return (
    <>
      <h2>Impostazioni</h2>
      <div className="settings-grid">
        <section className="card">
          <h3>Profilo</h3>
          <dl className="kv">
            <dt>Nome</dt><dd>{name}</dd>
            {email && <><dt>Email</dt><dd>{email}</dd></>}
            <dt>Ruolo</dt><dd>{roleLabel}</dd>
          </dl>
          <button className="btn small" onClick={onSignOut}>Esci dall'account</button>
        </section>

        <section className="card">
          <h3>Aspetto</h3>
          <div className="setting-row">
            <div>
              <strong>Tema scuro</strong>
              <small className="muted">Ricordato su questo dispositivo.</small>
            </div>
            <button className={`switch${theme === "dark" ? " on" : ""}`} role="switch" aria-checked={theme === "dark"} aria-label="Tema scuro" onClick={toggleTheme}>
              <span />
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Lingua</strong>
              <small className="muted">Salvata nel tuo profilo.</small>
            </div>
            <LanguagePicker saveToProfile />
          </div>
        </section>

        <section className="card">
          <h3>Aggiornamenti</h3>
          <p className="muted small" style={{ marginTop: 0 }}>Controlla se è disponibile una nuova versione dell'app.</p>
          <UpdateCheckButton />
        </section>

        {email && (
          <section className="card">
            <h3>Cambia password</h3>
            <form className="form-grid" onSubmit={changePassword} style={{ gridTemplateColumns: "1fr" }}>
              <label>Nuova password<input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} /></label>
              <label>Ripeti la password<input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
              {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
              <div><button className="btn primary" disabled={busy || !p1}>Salva password</button></div>
            </form>
          </section>
        )}
      </div>
    </>
  );
}
