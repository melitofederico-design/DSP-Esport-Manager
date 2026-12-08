import { useCallback, useEffect, useState } from "react";
import Modal, { ConfirmModal } from "../components/Modal";
import { supabase } from "../lib/supabase";
import { Profile, useAuth } from "../lib/auth";
import { ACTIONS, MODULES } from "../lib/permissions";
import { callAdmin, randomPassword } from "../lib/admin";
import { accountLabel, checkAccountInput } from "../lib/username";

type PermSet = Set<string>; // "modulo:azione"

function PermMatrix({ value, onChange }: { value: PermSet; onChange: (v: PermSet) => void }) {
  const toggle = (k: string) => {
    const n = new Set(value);
    n.has(k) ? n.delete(k) : n.add(k);
    onChange(n);
  };
  const toggleRow = (m: string) => {
    const keys = ACTIONS.map((a) => `${m}:${a.key}`);
    const all = keys.every((k) => value.has(k));
    const n = new Set(value);
    keys.forEach((k) => (all ? n.delete(k) : n.add(k)));
    onChange(n);
  };
  return (
    <div className="table-wrap">
      <table className="matrix">
        <thead>
          <tr><th>Modulo</th>{ACTIONS.map((a) => <th key={a.key}>{a.label}</th>)}<th>Tutti</th></tr>
        </thead>
        <tbody>
          {MODULES.map((m) => (
            <tr key={m.key}>
              <td>{m.label}</td>
              {ACTIONS.map((a) => (
                <td key={a.key}>
                  <input type="checkbox" checked={value.has(`${m.key}:${a.key}`)} onChange={() => toggle(`${m.key}:${a.key}`)} />
                </td>
              ))}
              <td><button type="button" className="link" onClick={() => toggleRow(m.key)}>±</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const toList = (s: PermSet) => [...s].map((k) => { const [module, action] = k.split(":"); return { module, action }; });

type CatRow = { id: string; code: string; name: string; championship_id: string };
type ChampRow = { id: string; name: string };

// Giudici per categoria (23/11/2026): selettore a caselle per limitare un account a una o
// più categorie di Race Control/Penalità. Nessuna selezione = nessuna restrizione (vede e
// gestisce tutto, come oggi): va detto chiaramente, altrimenti sembra "nessun accesso".
function CategoryPicker({ cats, champs, value, onChange }: { cats: CatRow[]; champs: ChampRow[]; value: Set<string>; onChange: (v: Set<string>) => void }) {
  const champName = (id: string) => champs.find((c) => c.id === id)?.name ?? "?";
  const multiChamp = new Set(cats.map((c) => c.championship_id)).size > 1;
  const toggle = (id: string) => {
    const n = new Set(value);
    n.has(id) ? n.delete(id) : n.add(id);
    onChange(n);
  };
  return (
    <div className="wide">
      <p className="small-note" style={{ marginTop: 0 }}>
        Nessuna categoria selezionata = l'account vede e gestisce <strong>tutte</strong> le categorie (comportamento di oggi).
        Selezionane una o più per limitarlo (es. un account "giudice F1" che vede solo le segnalazioni F1).
      </p>
      <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
        {cats.map((c) => (
          <label key={c.id} className="row" style={{ gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={value.has(c.id)} onChange={() => toggle(c.id)} />
            {c.code}{multiChamp ? ` (${champName(c.championship_id)})` : ""}
          </label>
        ))}
        {cats.length === 0 && <span className="muted">Nessuna categoria creata.</span>}
      </div>
    </div>
  );
}

export default function Users() {
  const { profile: me } = useAuth();
  const [users, setUsers] = useState<Profile[]>([]);
  const [perms, setPerms] = useState<Record<string, PermSet>>({});
  const [cats, setCats] = useState<CatRow[]>([]);
  const [champs, setChamps] = useState<ChampRow[]>([]);
  const [judgeCats, setJudgeCats] = useState<Record<string, Set<string>>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [editPerms, setEditPerms] = useState<PermSet>(new Set());
  const [editCats, setEditCats] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<{ title: string; text?: string; label: string; danger: boolean; go: () => void } | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", role: "guest", password: randomPassword() });
  const [newPerms, setNewPerms] = useState<PermSet>(new Set());
  const [newCats, setNewCats] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const { data: p, error } = await supabase.from("profiles").select("*").order("created_at");
    if (error) return setMsg({ ok: false, text: error.message });
    setUsers((p ?? []) as Profile[]);
    const { data: pr } = await supabase.from("permissions").select("user_id,module,action");
    const map: Record<string, PermSet> = {};
    (pr ?? []).forEach((x: { user_id: string; module: string; action: string }) => {
      (map[x.user_id] ??= new Set()).add(`${x.module}:${x.action}`);
    });
    setPerms(map);
    const [{ data: c }, { data: ch }, { data: jc }] = await Promise.all([
      supabase.from("categories").select("id,code,name,championship_id").order("sort_order"),
      supabase.from("championships").select("id,name"),
      supabase.from("judge_categories").select("user_id,category_id"),
    ]);
    setCats((c ?? []) as CatRow[]);
    setChamps((ch ?? []) as ChampRow[]);
    const jmap: Record<string, Set<string>> = {};
    (jc ?? []).forEach((x: { user_id: string; category_id: string }) => { (jmap[x.user_id] ??= new Set()).add(x.category_id); });
    setJudgeCats(jmap);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<unknown>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const admins = users.filter((u) => u.role === "admin").length;

  const account = checkAccountInput(form.email);
  async function createUser() {
    if (!account.ok) return;
    await run(async () => {
      // email vera oppure nome utente (account senza email: si entra con nome utente e password)
      await callAdmin({ action: "create_user", email: account.email, display_name: form.name || (account.username ? form.email.trim().toLowerCase() : ""), role: form.role,
        password: form.password, permissions: form.role === "guest" ? toList(newPerms) : [],
        judge_categories: form.role === "guest" ? [...newCats] : [] });
      setCreating(false);
    }, `Utente creato. ${account.username ? `Accesso con il nome utente "${form.email.trim().toLowerCase()}"` : "Accesso con l'email"} e la password temporanea: ${form.password}`);
    setForm({ email: "", name: "", role: "guest", password: randomPassword() });
    setNewPerms(new Set());
    setNewCats(new Set());
  }

  return (
    <>
      <div className="page-head">
        <h2>Utenti e permessi</h2>
        <button className="btn primary" onClick={() => setCreating(true)}>+ Nuovo utente</button>
      </div>
      <p className="muted">Amministratori: {admins} / 5</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <section className="crud">
      <div className="row between"><h3>Utenti <span className="muted count">{users.length}</span></h3></div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Nome</th><th>Email / nome utente</th><th>Ruolo</th><th>Stato</th><th>Permessi</th><th>Categorie Race Control</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.display_name || "—"}</td>
                <td>{accountLabel(u.email)}</td>
                <td><span className={`badge ${u.role === "admin" ? "brand" : ""}`}>{u.role === "admin" ? "Admin" : "Guest"}</span></td>
                <td>{u.active ? <span className="badge success"><span aria-hidden="true">✓</span>Attivo</span> : <span className="badge"><span aria-hidden="true">–</span>Disattivato</span>}</td>
                <td>{u.role === "admin" ? "Tutti" : `${perms[u.id]?.size ?? 0} assegnati`}</td>
                <td>{u.role === "admin" ? "Tutte" : !judgeCats[u.id]?.size ? "Tutte" : cats.filter((c) => judgeCats[u.id]?.has(c.id)).map((c) => c.code).join(", ") || "—"}</td>
                <td className="actions">
                  {u.role === "guest" && (
                    <button className="btn small" onClick={() => { setEditing(u); setEditPerms(new Set(perms[u.id] ?? [])); setEditCats(new Set(judgeCats[u.id] ?? [])); }}>Permessi</button>
                  )}
                  {u.id !== me?.id && (
                    <>
                      <button className="btn small" disabled={busy}
                        onClick={() => run(() => callAdmin({ action: "update_profile", user_id: u.id, active: !u.active }), u.active ? "Utente disattivato" : "Utente riattivato")}>
                        {u.active ? "Disattiva" : "Riattiva"}
                      </button>
                      <button className="btn small" disabled={busy}
                        onClick={() => run(() => callAdmin({ action: "update_profile", user_id: u.id, role: u.role === "admin" ? "guest" : "admin" }), "Ruolo aggiornato")}>
                        {u.role === "admin" ? "Rendi guest" : "Rendi admin"}
                      </button>
                      <button className="btn small" disabled={busy}
                        onClick={() => setAsk({ title: `Reimpostare la password di ${accountLabel(u.email)}?`, text: "Verrà creata una nuova password temporanea da comunicare all'utente.", label: "Reimposta", danger: false, go: () => { const pw = randomPassword(); run(() => callAdmin({ action: "reset_password", user_id: u.id, password: pw }), `Nuova password temporanea: ${pw}`); } })}>
                        Reset password
                      </button>
                      <button className="btn small danger" disabled={busy}
                        onClick={() => setAsk({ title: `Eliminare definitivamente ${accountLabel(u.email)}?`, text: "L'operazione non è reversibile.", label: "Elimina", danger: true, go: () => run(() => callAdmin({ action: "delete_user", user_id: u.id }), "Utente eliminato") })}>
                        Elimina
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      </section>
      {ask && <ConfirmModal title={ask.title} text={ask.text} confirmLabel={ask.label} danger={ask.danger} onConfirm={() => { const a = ask; setAsk(null); a.go(); }} onClose={() => setAsk(null)} />}

      {editing && (
        <Modal kicker="Permessi" title={editing.display_name || accountLabel(editing.email)} size="wide" busy={busy} onClose={() => setEditing(null)}
          footer={<>
              <button className="btn" onClick={() => setEditing(null)}>Annulla</button>
              <button className="btn primary" disabled={busy}
                onClick={() => run(async () => {
                  await callAdmin({ action: "set_permissions", user_id: editing.id, permissions: toList(editPerms) });
                  await callAdmin({ action: "set_judge_categories", user_id: editing.id, judge_categories: [...editCats] });
                  setEditing(null);
                }, "Permessi salvati")}>
                Salva
              </button>
          </>}>
            <PermMatrix value={editPerms} onChange={setEditPerms} />
            <h4 className="form-card-title" style={{ marginTop: 18 }}>Categorie Race Control</h4>
            <CategoryPicker cats={cats} champs={champs} value={editCats} onChange={setEditCats} />
        </Modal>
      )}

      {creating && (
        <Modal kicker="Nuovo" title="Utente" size="wide" busy={busy} onClose={() => setCreating(false)}
          footer={<>
              <button className="btn" onClick={() => setCreating(false)}>Annulla</button>
              <button className="btn primary" disabled={busy || !account.ok || form.password.length < 10} onClick={createUser}>Crea utente</button>
          </>}>
          <div className="form-grid">
            <label>Email o nome utente
              <input value={form.email} autoCapitalize="none" placeholder="es. giudice.rossi" onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <span className="small-note">{form.email && !account.ok ? account.error : "Senza email (es. per i giudici) basta un nome utente: si entra con nome utente e password, e la password la reimposta un amministratore."}</span>
            </label>
            <label>Nome<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>Ruolo
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="guest">Guest / collaboratore</option>
                <option value="admin">Amministratore</option>
              </select>
            </label>
            <label>Password temporanea (min. 10 caratteri)
              <input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </label>
          </div>
            {form.role === "guest" && <><h4 className="form-card-title" style={{ marginTop: 8 }}>Permessi</h4><PermMatrix value={newPerms} onChange={setNewPerms} /></>}
            {form.role === "guest" && <><h4 className="form-card-title" style={{ marginTop: 18 }}>Categorie Race Control</h4><CategoryPicker cats={cats} champs={champs} value={newCats} onChange={setNewCats} /></>}
        </Modal>
      )}
    </>
  );
}
