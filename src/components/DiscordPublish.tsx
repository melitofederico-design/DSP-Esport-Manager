import { useEffect, useState } from "react";
import { defaultMessage, listChannels, publishTable, renderTablePng, type Channel } from "../lib/discord";
import type { Table } from "../lib/exporter";
import type { Topic } from "../lib/tables";

// Pubblica la tabella mostrata (come immagine + testo) nei canali Discord scelti.
export default function DiscordPublish({ table, topic, logo }: { table: Table | null; topic: Topic; logo?: string }) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { listChannels().then(setChannels).catch(() => setChannels([])); }, []);
  // canali proposti: quelli impostati per questo tipo di contenuto
  useEffect(() => { if (channels) setChosen(channels.filter((c) => c.topics.includes(topic)).map((c) => c.id)); }, [channels, topic]);
  // il testo torna quello predefinito solo quando cambia il contenuto scelto (non a ogni aggiornamento della pagina)
  const key = table ? `${table.title}|${table.subtitle ?? ""}` : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setText(table ? defaultMessage(table) : ""); setMsg(null); }, [key]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (channels === null) return null;
  if (channels.length === 0) return <p className="small-note">Discord: nessun canale collegato. Un amministratore lo aggiunge in Esportazioni → Canali Discord.</p>;

  async function showPreview() {
    if (!table) return;
    const b = await renderTablePng(table, logo);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(b));
  }
  async function publish() {
    if (!table || chosen.length === 0) return setMsg({ ok: false, text: "Scegli almeno un canale." });
    setBusy(true); setMsg(null);
    try {
      const r = await publishTable(chosen, table, text, logo);
      setMsg(r.failed.length ? { ok: false, text: `Pubblicato in: ${r.ok.join(", ") || "nessuno"}. Non riuscito: ${r.failed.join(" · ")}` } : { ok: true, text: `Pubblicato in ${r.ok.join(", ")}.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
    setBusy(false);
  }

  return (
    <div className="card discord-box">
      <h3>Pubblica su Discord</h3>
      <div className="pills" role="group" aria-label="Canali">
        {channels.map((c) => (
          <button key={c.id} className={chosen.includes(c.id) ? "active" : ""} aria-pressed={chosen.includes(c.id)}
            onClick={() => setChosen(chosen.includes(c.id) ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}>{c.name}</button>
        ))}
      </div>
      <label>Testo del messaggio<textarea rows={3} maxLength={1900} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="row" style={{ flexWrap: "wrap", marginTop: 10 }}>
        <button className="btn primary" disabled={busy || !table?.rows.length || chosen.length === 0} onClick={() => void publish()}>{busy ? "Invio…" : "Pubblica su Discord"}</button>
        <button className="btn" disabled={!table?.rows.length} onClick={() => void showPreview()}>Anteprima immagine</button>
      </div>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
      {preview && <img className="discord-preview" src={preview} alt="Anteprima dell'immagine che verrà pubblicata" />}
    </div>
  );
}
