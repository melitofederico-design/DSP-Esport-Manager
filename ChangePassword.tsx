import { FormEvent, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

// Mostrata al primo accesso (password temporanea scelta dall'amministratore).
export default function ChangePassword() {
  const { reload, signOut } = useAuth();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (p1.length < 10) return setMsg("La password deve avere almeno 10 caratteri.");
    if (p1 !== p2) return setMsg("Le due password non coincidono.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: p1 });
    if (error) { setMsg(error.message); setBusy(false); return; }
    const { error: rErr } = await supabase.rpc("clear_must_change_password");
    if (rErr) { setMsg(rErr.message); setBusy(false); return; }
    await reload();
    setBusy(false);
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <h1>Scegli la tua password</h1>
        <p className="muted">Al primo accesso devi sostituire la password temporanea.</p>
        <label>Nuova password
          <input type="password" value={p1} onChange={(e) => setP1(e.target.value)} required />
        </label>
        <label>Ripeti password
          <input type="password" value={p2} onChange={(e) => setP2(e.target.value)} required />
        </label>
        {msg && <p className="alert">{msg}</p>}
        <button className="btn primary" disabled={busy}>Salva</button>
        <button type="button" className="link" onClick={signOut}>Esci</button>
      </form>
    </div>
  );
}
