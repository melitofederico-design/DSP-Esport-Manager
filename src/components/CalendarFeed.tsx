import { useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { useAuth } from "../lib/auth";
import { supabase, supabaseUrl } from "../lib/supabase";
import { openLink } from "../lib/twitch";

// Indirizzi del calendario DSP da aggiungere a Google Calendar (o iPhone / Outlook).
// Una volta aggiunto, il calendario si aggiorna da solo (Google lo rilegge ogni qualche ora).
export default function CalendarFeed({ scopes }: { scopes: { code: string; label: string }[] }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [feed, setFeed] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => supabase.from("calendar_feed").select("*").eq("id", 1).maybeSingle().then(({ data }) => setFeed(data as Row | null));
  useEffect(() => { void load(); }, []);
  if (!feed) return null;

  const urlFor = (code: string) => `${supabaseUrl}/functions/v1/calendario?c=${encodeURIComponent(code)}&k=${feed.feed_key}`;
  const google = (code: string) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(urlFor(code).replace(/^https:/, "webcal:"))}`;

  async function copy(u: string) {
    try { await navigator.clipboard.writeText(u); setCopied(u); window.setTimeout(() => setCopied(""), 2500); }
    catch { setMsg({ ok: false, text: "Copia non riuscita: seleziona l'indirizzo e copialo a mano." }); }
  }
  async function newKey() {
    if (!window.confirm("Cambiare il codice? Tutti gli indirizzi attuali smettono di funzionare: chi li ha aggiunti dovrà aggiungere quelli nuovi.")) return;
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await supabase.from("calendar_feed").update({ feed_key: key }).eq("id", 1);
    if (error) setMsg({ ok: false, text: error.message }); else { setMsg({ ok: true, text: "Codice cambiato: condividete i nuovi indirizzi." }); void load(); }
  }
  async function toggle() {
    const { error } = await supabase.from("calendar_feed").update({ enabled: !feed!.enabled }).eq("id", 1);
    if (error) setMsg({ ok: false, text: error.message }); else void load();
  }

  return (
    <div className="card cal-feed">
      <button className="cal-feed-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="cal-icon" aria-hidden>📅</span>
        <span><strong>Aggiungi a Google Calendar</strong><span className="muted small"> · il calendario si aggiorna da solo</span></span>
        <span className="muted">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <>
          {!feed.enabled && <p className="alert">Calendari disattivati: gli indirizzi non funzionano finché un amministratore non li riattiva.</p>}
          <div className="cal-feed-list">
            {scopes.map((s) => (
              <div key={s.code} className="cal-feed-row">
                <strong>{s.label}</strong>
                <code className="clip" title={urlFor(s.code)}>{urlFor(s.code)}</code>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <button className="btn small primary" onClick={() => void openLink(google(s.code))}>Apri in Google Calendar</button>
                  <button className="btn small" onClick={() => void copy(urlFor(s.code))}>{copied === urlFor(s.code) ? "Copiato ✓" : "Copia indirizzo"}</button>
                </div>
              </div>
            ))}
          </div>
          <p className="small-note">
            Da computer: "Apri in Google Calendar" → Aggiungi. Oppure su calendar.google.com → Altri calendari "+" → Da URL → incolla l'indirizzo.
            iPhone: Impostazioni → Calendario → Account → Aggiungi account → Altro → Aggiungi calendario sottoscritto.
            Google aggiorna i calendari aggiunti ogni qualche ora. Gli indirizzi si possono condividere con i piloti (per esempio su Discord).
          </p>
          {isAdmin && (
            <div className="row" style={{ flexWrap: "wrap" }}>
              <button className="btn small" onClick={() => void newKey()}>Cambia codice</button>
              <button className="btn small" onClick={() => void toggle()}>{feed.enabled ? "Disattiva i calendari" : "Riattiva i calendari"}</button>
            </div>
          )}
          {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
        </>
      )}
    </div>
  );
}
