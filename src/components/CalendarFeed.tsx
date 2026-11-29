import { useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { useAuth } from "../lib/auth";
import { supabase, supabaseUrl } from "../lib/supabase";
import { openLink } from "../lib/twitch";
import { ConfirmModal } from "./Modal";

// Indirizzi del calendario DSP da aggiungere a Google Calendar (o iPhone / Outlook).
// Una volta aggiunto, il calendario si aggiorna da solo (Google lo rilegge ogni qualche ora).
export default function CalendarFeed({ scopes }: { scopes: { code: string; label: string }[] }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const [feed, setFeed] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askKey, setAskKey] = useState(false);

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
    setAskKey(false);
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

  const CopyIco = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 012-2h10" /></svg>;
  const OkIco = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;
  return (
    <div className={`cal-feed${open ? " open" : ""}`}>
      <button className="cal-feed-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="cal-feed-icon" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3" fill="#fff" />
            <path d="M3 8a3 3 0 013-3h12a3 3 0 013 3v2H3z" fill="#4285f4" />
            <path d="M8 3v4M16 3v4" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" />
            <text x="12" y="18.6" textAnchor="middle" fontSize="8" fontWeight="700" fill="#1a73e8" fontFamily="Arial, sans-serif">31</text>
          </svg>
        </span>
        <span className="cal-feed-title">
          <strong>Aggiungi a Google Calendar</strong>
          <small>Le gare DSP nel tuo calendario, sempre aggiornate</small>
        </span>
        {!feed.enabled && <span className="badge off">Disattivato</span>}
        <svg className="cal-feed-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className="cal-feed-body" aria-hidden={!open}>
        <div className="cal-feed-inner">
          {!feed.enabled && <p className="alert">Calendari disattivati: gli indirizzi non funzionano finché un amministratore non li riattiva.</p>}
          <div className="cal-feed-list">
            {scopes.map((s) => {
              const u = urlFor(s.code), done = copied === u;
              return (
                <div key={s.code} className="cal-feed-row">
                  <span className="cal-scope">{s.label}</span>
                  <div className="cal-url">
                    <code title={u}>{u}</code>
                    <button className={`cal-copy${done ? " done" : ""}`} tabIndex={open ? 0 : -1} onClick={() => void copy(u)} aria-label="Copia indirizzo" title="Copia indirizzo">{done ? OkIco : CopyIco}<span>{done ? "Copiato" : "Copia"}</span></button>
                  </div>
                  <button className="btn small primary cal-open" tabIndex={open ? 0 : -1} onClick={() => void openLink(google(s.code))}>
                    Apri in Google Calendar
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="cal-tips">
            <div><strong>Computer</strong><span>"Apri in Google Calendar" → Aggiungi. Oppure calendar.google.com → Altri calendari "+" → Da URL → incolla l'indirizzo.</span></div>
            <div><strong>iPhone</strong><span>Impostazioni → Calendario → Account → Aggiungi account → Altro → Aggiungi calendario sottoscritto.</span></div>
            <div><strong>Aggiornamento</strong><span>Google rilegge i calendari ogni qualche ora. Gli indirizzi si possono condividere con i piloti (per esempio su Discord).</span></div>
          </div>
          {isAdmin && (
            <div className="cal-admin">
              <span className="muted small">Amministrazione</span>
              <button className="btn small" tabIndex={open ? 0 : -1} onClick={() => setAskKey(true)}>Cambia codice</button>
              <button className="btn small" tabIndex={open ? 0 : -1} onClick={() => void toggle()}>{feed.enabled ? "Disattiva i calendari" : "Riattiva i calendari"}</button>
            </div>
          )}
          {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}
          {askKey && <ConfirmModal title="Cambiare il codice dei calendari?" confirmLabel="Cambia codice"
            text="Tutti gli indirizzi attuali smettono di funzionare: chi li ha aggiunti dovrà aggiungere quelli nuovi." onConfirm={() => void newKey()} onClose={() => setAskKey(false)} />}
        </div>
      </div>
    </div>
  );
}
