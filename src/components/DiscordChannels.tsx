import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { postToDiscord } from "../lib/discord";
import { supabase } from "../lib/supabase";
import { TOPICS } from "../lib/tables";
import Modal, { ConfirmModal } from "./Modal";

// Canali Discord (solo amministratori). L'indirizzo webhook non viene mai mostrato per intero.
const empty = (): Row => ({ id: "", name: "", webhook_url: "", active: true, topics: [] as string[], notes: "" });
const mask = (u: string) => (u ? `…/webhooks/${u.split("/webhooks/")[1]?.slice(0, 6) ?? ""}••••••` : "");

export default function DiscordChannels() {
  const [rows, setRows] = useState<Row[]>([]);
  const [posts, setPosts] = useState<Row[]>([]);
  const [f, setF] = useState<Row | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: ch }, { data: ps }] = await Promise.all([
      supabase.from("discord_channels").select("*").order("name"),
      supabase.from("discord_posts").select("*").order("posted_at", { ascending: false }).limit(15),
    ]);
    setRows((ch ?? []) as Row[]); setPosts((ps ?? []) as Row[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!f) return;
    const name = String(f.name ?? "").trim();
    const url = String(f.webhook_url ?? "").trim();
    if (!name) return setMsg({ ok: false, text: "Scrivi il nome del canale (es. #classifiche-f1)." });
    if (!f.id && !url) return setMsg({ ok: false, text: "Incolla l'indirizzo webhook del canale." });
    if (url && !/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\//.test(url))
      return setMsg({ ok: false, text: "L'indirizzo deve iniziare con https://discord.com/api/webhooks/" });
    setBusy(true);
    const row: Row = { name, active: !!f.active, topics: f.topics, notes: f.notes || null, ...(url ? { webhook_url: url } : {}) };
    const r = f.id ? await supabase.from("discord_channels").update(row).eq("id", f.id) : await supabase.from("discord_channels").insert(row);
    setBusy(false);
    if (r.error) return setMsg({ ok: false, text: /unique|duplicate/i.test(r.error.message) ? "Esiste già un canale con questo nome." : r.error.message });
    setF(null); setMsg({ ok: true, text: "Canale salvato." }); void load();
  }
  async function remove(c: Row) {
    setDel(null);
    const r = await supabase.from("discord_channels").delete().eq("id", c.id);
    if (r.error) setMsg({ ok: false, text: r.error.message }); else void load();
  }
  async function test(c: Row) {
    setBusy(true);
    try { await postToDiscord(c.id, "Prova", "✅ Prova di collegamento dal DSP eSport Manager."); setMsg({ ok: true, text: `Messaggio di prova inviato in ${c.name}.` }); }
    catch (e) { setMsg({ ok: false, text: `Prova non riuscita: ${e instanceof Error ? e.message : String(e)}` }); }
    setBusy(false); void load();
  }
  const toggleTopic = (t: string) => f && setF({ ...f, topics: (f.topics as string[]).includes(t) ? (f.topics as string[]).filter((x) => x !== t) : [...(f.topics as string[]), t] });
  const chName = (id: unknown) => rows.find((c) => c.id === id)?.name ?? "—";

  return (
    <section className="crud">
      <div className="row between"><h3>Canali Discord <span className="muted count">{rows.length}</span></h3>
        <button className="btn primary small" onClick={() => { setMsg(null); setF(empty()); }}>+ Nuovo canale</button></div>
      <p className="small-note">Visibile solo agli amministratori. Su Discord: Modifica canale → Integrazioni → Webhook → Nuovo webhook → Copia URL webhook. Chi conosce l'indirizzo può scrivere nel canale: non condividerlo.</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {f && (
        <Modal kicker={f.id ? "Modifica" : "Nuovo"} title="Canale Discord" busy={busy} onClose={() => setF(null)}
          footer={<>
            <button className="btn" disabled={busy} onClick={() => setF(null)}>Annulla</button>
            <button className="btn primary" disabled={busy} onClick={() => void save()}>{f.id ? "Salva modifiche" : "Aggiungi canale"}</button>
          </>}>
          <div className="form-grid">
            <label>Nome del canale *<input value={f.name} placeholder="#classifiche-f1" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>Indirizzo webhook{f.id ? " (vuoto = resta quello attuale)" : " *"}<input type="password" autoComplete="off" value={f.webhook_url} placeholder="https://discord.com/api/webhooks/…" onChange={(e) => setF({ ...f, webhook_url: e.target.value })} /></label>
            <label>Note<input value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Attivo</label>
            <fieldset className="topics">
              <legend>Pubblica qui in automatico</legend>
              {TOPICS.map((t) => (
                <label key={t.value} className="check"><input type="checkbox" checked={(f.topics as string[]).includes(t.value)} onChange={() => toggleTopic(t.value)} /> {t.label}</label>
              ))}
            </fieldset>
          </div>
          {msg && !msg.ok && <p className="alert">{msg.text}</p>}
        </Modal>
      )}
      {del && <ConfirmModal title={`Eliminare il canale ${del.name}?`} text="Viene tolto dal gestionale; su Discord non cambia nulla." onConfirm={() => void remove(del)} onClose={() => setDel(null)} />}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Canale</th><th>Indirizzo</th><th>Pubblica</th><th>Stato</th><th></th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.name}</strong>{c.notes ? <div className="small-note">{c.notes}</div> : null}</td>
                <td className="muted">{mask(c.webhook_url)}</td>
                <td>{(c.topics as string[]).map((t) => TOPICS.find((x) => x.value === t)?.label ?? t).join(", ") || "—"}</td>
                <td><span className={`badge${c.active ? " on" : " off"}`}>{c.active ? "Attivo" : "Disattivato"}</span></td>
                <td className="actions">
                  <button className="btn small" disabled={busy || !c.active} onClick={() => void test(c)}>Prova</button>
                  <button className="btn small" onClick={() => { setMsg(null); setF({ ...c, webhook_url: "", notes: c.notes ?? "" }); }}>Modifica</button>
                  <button className="btn small danger" onClick={() => setDel(c)}>Elimina</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="muted">Nessun canale collegato.</td></tr>}
          </tbody>
        </table>
      </div>
      {posts.length > 0 && <>
        <div className="row between" style={{ marginTop: 24 }}><h3>Ultime pubblicazioni <span className="muted count">{posts.length}</span></h3></div>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Quando</th><th>Canale</th><th>Contenuto</th><th>Esito</th></tr></thead>
            <tbody>
              {posts.map((p) => (
                <tr key={p.id}>
                  <td>{new Date(p.posted_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</td>
                  <td>{chName(p.channel_id)}</td>
                  <td>{p.title}</td>
                  <td>{p.ok ? <span className="badge on">Inviato</span> : <span className="badge off" title={p.error ?? ""}>Errore</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </section>
  );
}
