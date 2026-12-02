import { useEffect, useState } from "react";
import Modal from "./Modal";
import type { Row } from "./CrudPage";
import { announcementPng } from "../pages/Announcements";
import { saveBytes, savedText } from "../lib/exporter";
import { listChannels, postToDiscord, type Channel } from "../lib/discord";
import { kindOf } from "../lib/announcementImage";
import { itDate, useRows } from "../lib/options";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";

// Esportazione di un comunicato: immagine da scaricare o da pubblicare nei canali Discord "Comunicati".
export default function AnnouncementExport({ champId, seasonId }: { champId?: string; seasonId: string }) {
  const { can } = useAuth();
  const list = useRows("announcements", "number", (q) => q.eq("championship_id", champId), champId, !!champId);
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", seasonId), seasonId, !!seasonId);
  const [id, setId] = useState("");
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rows = [...list.rows].reverse();
  const a: Row | undefined = rows.find((r) => r.id === id) ?? rows[0];

  useEffect(() => { listChannels().then(setChannels).catch(() => setChannels([])); }, []);
  useEffect(() => { if (channels) setChosen(channels.filter((c) => c.topics.includes("announcements")).map((c) => c.id)); }, [channels]);
  useEffect(() => { if (a) setText(`**Comunicato N. ${a.number} · ${a.title}**`); setMsg(null); }, [a?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let alive = true; let url = "";
    if (!a) { setPreview(""); return; }
    announcementPng(a, cats.rows, events.rows).then((b) => { if (alive) { url = URL.createObjectURL(b); setPreview(url); } }).catch(() => undefined);
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [a?.id, a?.version, cats.rows, events.rows]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function download() {
    if (!a) return;
    setMsg({ ok: true, text: "Salvataggio in corso…" });
    try {
      const png = new Uint8Array(await (await announcementPng(a, cats.rows, events.rows)).arrayBuffer());
      const where = await saveBytes(`Comunicato ${a.number}.png`, png);
      setMsg(where === null ? null : { ok: true, text: savedText("image", where) });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  }
  async function publish() {
    if (!a || chosen.length === 0) return setMsg({ ok: false, text: "Scegli almeno un canale." });
    setBusy(true); setMsg(null);
    const okN: string[] = [], bad: string[] = [];
    try {
      const png = await announcementPng(a, cats.rows, events.rows);
      for (const cid of chosen) {
        const name = channels?.find((c) => c.id === cid)?.name ?? "canale";
        try { await postToDiscord(cid, `Comunicato ${a.number}`, text, png, [`Comunicato_${a.number}`]); okN.push(name); }
        catch (e) { bad.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (okN.length) { await supabase.from("announcements").update({ discord_posted_at: new Date().toISOString() }).eq("id", a.id); list.reload(); }
      setMsg(bad.length ? { ok: false, text: `Pubblicato in: ${okN.join(", ") || "nessuno"}. Non riuscito: ${bad.join(" · ")}` } : { ok: true, text: `Pubblicato in ${okN.join(", ")}.` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
    setBusy(false);
  }

  const [pubOpen, setPubOpen] = useState(false);
  if (rows.length === 0) return <p className="muted">Nessun comunicato: creane uno dalla pagina Comunicati.</p>;
  return (
    <>
      <div className="filters">
        <label>Comunicato
          <select value={a?.id ?? ""} onChange={(e) => setId(e.target.value)}>
            {rows.map((r) => <option key={r.id} value={r.id}>N. {r.number} · {kindOf(r.kind).label} · {r.title} ({itDate(r.issued_on)})</option>)}
          </select>
        </label>
      </div>
      <div className="discord-bar">
        <button className="btn primary" onClick={() => void download()}>Scarica immagine</button>
        {can("exports", "create") && channels && channels.length > 0 && (
          <button className="btn discord-btn" onClick={() => { setMsg(null); setPubOpen(true); }}>Pubblica su Discord</button>
        )}
        {a?.discord_posted_at && <span className="muted small">Già pubblicato il {itDate(String(a.discord_posted_at).slice(0, 10))}.</span>}
      </div>
      {msg && !pubOpen && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {can("exports", "create") && channels && (channels.length === 0
        ? <p className="small-note">Discord: nessun canale collegato. Un amministratore lo aggiunge in Esportazioni → Canali Discord.</p>
        : pubOpen && (
          <Modal kicker="Discord" title={a ? `Comunicato N. ${a.number}` : "Comunicato"} busy={busy} onClose={() => setPubOpen(false)}
            footer={<><button className="btn" disabled={busy} onClick={() => setPubOpen(false)}>Chiudi</button>
              <button className="btn primary" disabled={busy || chosen.length === 0} onClick={() => void publish()}>{busy ? "Invio…" : "Pubblica"}</button></>}>
            <span className="muted small">Canali</span>
            <div className="pills" role="group" aria-label="Canali" style={{ marginTop: 6 }}>
              {channels.map((c) => (
                <button key={c.id} className={chosen.includes(c.id) ? "active" : ""} aria-pressed={chosen.includes(c.id)}
                  onClick={() => setChosen(chosen.includes(c.id) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}>{c.name}</button>
              ))}
            </div>
            <label>Testo del messaggio<textarea rows={4} maxLength={1900} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
          </Modal>
        ))}
      {preview && <img className="discord-preview" src={preview} alt="Anteprima del comunicato" />}
    </>
  );
}
