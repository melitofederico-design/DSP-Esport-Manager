import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { Profile, useAuth } from "../lib/auth";
import { ACTIONS, MODULES } from "../lib/permissions";
import { callAdmin, randomPassword } from "../lib/admin";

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

export default function Users() {
  const { profile: me } = useAuth();
  const [users, setUsers] = useState<Profile[]>([]);
  const [perms, setPerms] = useState<Record<string, PermSet>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [editPerms, setEditPerms] = useState<PermSet>(new Set());
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", role: "guest", password: randomPassword() });
  const [newPerms, setNewPerms] = useState<PermSet>(new Set());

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

  async function createUser() {
    await run(async () => {
      await callAdmin({ action: "create_user", email: form.email, display_name: form.name, role: form.role,
        password: form.password, permissions: form.role === "guest" ? toList(newPerms) : [] });
      setCreating(false);
    }, `Utente creato. Password temporanea da comunicare: ${form.password}`);
    setForm({ email: "", name: "", role: "guest", password: randomPassword() });
    setNewPerms(new Set());
  }

  return (
    <>
      <div className="row between">
        <h2>Utenti e permessi</h2>
        <button className="btn primary" onClick={() => setCreating(true)}>+ Nuovo utente</button>
      </div>
      <p className="muted">Amministratori: {admins} / 5</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      <div className="card table-wrap">
        <table>
          <thead><tr><th>Nome</th><th>Email</th><th>Ruolo</th><th>Stato</th><th>Permessi</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.display_name || "—"}</td>
                <td>{u.email}</td>
                <td><span className={`badge ${u.role}`}>{u.role === "admin" ? "Admin" : "Guest"}</span></td>
                <td><span className={`badge ${u.active ? "on" : "off"}`}>{u.active ? "Attivo" : "Disattivato"}</span></td>
                <td>{u.role === "admin" ? "Tutti" : `${perms[u.id]?.size ?? 0} assegnati`}</td>
                <td className="actions">
                  {u.role === "guest" && (
                    <button className="btn small" onClick={() => { setEditing(u); setEditPerms(new Set(perms[u.id] ?? [])); }}>Permessi</button>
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
                        onClick={() => { const pw = randomPassword(); if (confirm(`Reimpostare la password di ${u.email}?`)) run(() => callAdmin({ action: "reset_password", user_id: u.id, password: pw }), `Nuova password temporanea: ${pw}`); }}>
                        Reset password
                      </button>
                      <button className="btn small danger" disabled={busy}
                        onClick={() => { if (confirm(`Eliminare definitivamente ${u.email}? L'operazione non è reversibile.`)) run(() => callAdmin({ action: "delete_user", user_id: u.id }), "Utente eliminato"); }}>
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

      {editing && (
        <div className="modal-bg">
          <div className="card modal">
            <h3>Permessi di {editing.display_name || editing.email}</h3>
            <PermMatrix value={editPerms} onChange={setEditPerms} />
            <div className="row end">
              <button className="btn" onClick={() => setEditing(null)}>Annulla</button>
              <button className="btn primary" disabled={busy}
                onClick={() => run(async () => { await callAdmin({ action: "set_permissions", user_id: editing.id, permissions: toList(editPerms) }); setEditing(null); }, "Permessi salvati")}>
                Salva
              </button>
            </div>
          </div>
        </div>
      )}

      {creating && (
        <div className="modal-bg">
          <div className="card modal">
            <h3>Nuovo utente</h3>
            <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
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
            {form.role === "guest" && <PermMatrix value={newPerms} onChange={setNewPerms} />}
            <div className="row end">
              <button className="btn" onClick={() => setCreating(false)}>Annulla</button>
              <button className="btn primary" disabled={busy || !form.email || form.password.length < 10} onClick={createUser}>Crea utente</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
