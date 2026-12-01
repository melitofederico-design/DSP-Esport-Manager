import { useEffect, useState } from "react";
import { defaultMessage, listChannels, publishTables, renderTablesPng, type Channel } from "../lib/discord";
import type { Table } from "../lib/exporter";
import type { Topic } from "../lib/tables";
import { tr } from "../lib/i18n";
import Modal from "./Modal";
import ZoomImage from "./ZoomImage";

// Pubblica la tabella mostrata (come immagine + testo) nei canali Discord scelti.
// Con più tabelle (es. "Gara + classifiche") esce un solo messaggio con un'immagine per tabella.
export default function DiscordPublish({ table, tables, topic, logo }: { table?: Table | null; tables?: Table[]; topic: Topic; logo?: string }) {
  const list: Table[] = tables ?? (table ? [table] : []);
  const hasRows = list.some((t) => t.rows.length > 0);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => { listChannels().then(setChannels).catch(() => setChannels([])); }, []);
  // canali proposti: quelli impostati per questo tipo di contenuto
  useEffect(() => { if (channels) setChosen(channels.filter((c) => c.topics.includes(topic)).map((c) => c.id)); }, [channels, topic]);
  // il testo torna quello predefinito solo quando cambia il contenuto scelto (non a ogni aggiornamento della pagina)
  const key = list.map((t) => `${t.title}|${t.subtitle ?? ""}`).join("§");
  const message = () => (list.length > 1 ? `**${list.map((t) => tr(t.title)).join(" · ")}**${list[0].subtitle ? `\n${tr(list[0].subtitle)}` : ""}` : list[0] ? defaultMessage(list[0]) : "");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setText(message()); setMsg(null); }, [key]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (channels === null) return null;
  if (channels.length === 0) return <p className="small-note">Discord: nessun canale collegato. Un amministratore lo aggiunge in Esportazioni → Canali Discord.</p>;

  async function showPreview() {
    if (!list.length) return;
    const b = await renderTablesPng(list, logo);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(b));
  }
  async function publish() {
    if (!list.length || chosen.length === 0) return setMsg({ ok: false, text: "Scegli almeno un canale." });
    setBusy(true); setMsg(null);
    try {
      const r = await publishTables(chosen, list, text, logo);
      setMsg(r.failed.length ? { ok: false, text: `Pubblicato in: ${r.ok.join(", ") || "nessuno"}. Non riuscito: ${r.failed.join(" · ")}` } : { ok: true, text: `Pubblicato in ${r.ok.join(", ")}.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  }

  return (
    <div className="discord-bar">
      <button className="btn discord-btn" disabled={!hasRows} onClick={() => { setMsg(null); setOpen(true); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.3 4.4A19.6 19.6 0 0015.4 3l-.6 1.3a18 18 0 00-5.6 0L8.6 3a19.6 19.6 0 00-4.9 1.4C.6 9 0 13.5.3 18a19.8 19.8 0 006 3l1.3-2.1a12.8 12.8 0 01-2-1l.5-.4a14 14 0 0011.8 0l.5.4a12.8 12.8 0 01-2 1l1.3 2.1a19.8 19.8 0 006-3c.4-5.2-.7-9.7-3.4-13.6zM8.7 15.3c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4zm6.6 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.1 1.1 2.1 2.4-.9 2.4-2.1 2.4z" /></svg>
        Pubblica su Discord
      </button>
      {msg && !open && <p className={msg.ok ? "ok" : "alert"} style={{ margin: 0 }}>{msg.text}</p>}
      {open && (
        <Modal kicker="Discord" title={list.length > 1 ? list.map((t) => tr(t.title)).join(" · ") : list[0] ? tr(list[0].title) : "Pubblica"} size="wide" busy={busy} onClose={() => setOpen(false)}
          footer={<>
            <button className="btn" disabled={!hasRows} onClick={() => void showPreview()} style={{ marginRight: "auto" }}>Anteprima {list.length > 1 ? "immagini" : "immagine"}</button>
            <button className="btn" disabled={busy} onClick={() => setOpen(false)}>Chiudi</button>
            <button className="btn primary" disabled={busy || !hasRows || chosen.length === 0} onClick={() => void publish()}>{busy ? "Invio…" : "Pubblica"}</button>
          </>}>
          <span className="muted small">Canali</span>
          <div className="pills" role="group" aria-label="Canali" style={{ marginTop: 6 }}>
            {channels.map((c) => (
              <button key={c.id} className={chosen.includes(c.id) ? "active" : ""} aria-pressed={chosen.includes(c.id)}
                onClick={() => setChosen(chosen.includes(c.id) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}>{c.name}</button>
            ))}
          </div>
          <label>Testo del messaggio<textarea rows={4} maxLength={1900} value={text} onChange={(e) => setText(e.target.value)} /></label>
          {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
          {preview && <ZoomImage src={preview} alt="Anteprima dell'immagine che verrà pubblicata" />}
        </Modal>
      )}
    </div>
  );
}
