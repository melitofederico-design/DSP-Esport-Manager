import { useCallback, useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import { supabase } from "../lib/supabase";
import { channelUrl, openLink, twitch } from "../lib/twitch";

// Stato di DSP Live TV (aggiornato dal server ogni 2 minuti, anche ad app chiusa)
export function useTwitchStatus() {
  const [status, setStatus] = useState<Row | null>(null);
  const [settings, setSettings] = useState<Row | null>(null);
  const load = useCallback(async () => {
    const [{ data: st }, { data: se }] = await Promise.all([
      supabase.from("twitch_status").select("*").eq("id", 1).maybeSingle(),
      supabase.from("twitch_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    setStatus(st as Row | null); setSettings(se as Row | null);
  }, []);
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, [load]);
  return { status, settings, load };
}

const since = (iso?: string | null) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export default function TwitchStatus({ compact }: { compact?: boolean }) {
  const { status, settings, load } = useTwitchStatus();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const login = settings?.channel_login as string | undefined;

  async function refresh() {
    setBusy(true); setErr("");
    try { await twitch("refresh"); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    await load(); setBusy(false);
  }

  if (!settings) return null;
  if (!login) return (
    <div className="card twitch-card">
      <h3>DSP Live TV</h3>
      <p className="muted">Canale Twitch non ancora collegato{compact ? "." : ": un amministratore lo imposta qui sotto."}</p>
    </div>
  );
  const live = !!status?.is_live;
  return (
    <div className={`card twitch-card${live ? " is-live" : ""}`}>
      <div className="twitch-head">
        <h3>DSP Live TV</h3>
        {live ? <span className="badge live">● IN DIRETTA</span> : <span className="badge">Offline</span>}
      </div>
      {live ? (
        <>
          <p className="twitch-title">{status?.title}</p>
          <p className="muted small">{[status?.game, status?.viewers != null ? `${status.viewers} spettatori` : "", status?.started_at ? `da ${since(status.started_at)}` : ""].filter(Boolean).join(" · ")}</p>
        </>
      ) : (
        <p className="muted small">{status?.title ? `Ultimo titolo: ${status.title}` : "Nessuna diretta in corso."}</p>
      )}
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className={`btn small${live ? " primary" : ""}`} onClick={() => void openLink(channelUrl(login))}>Apri su Twitch</button>
        {!compact && <button className="btn small" disabled={busy} onClick={() => void refresh()}>{busy ? "Controllo…" : "Controlla adesso"}</button>}
      </div>
      {!compact && <p className="small-note">Controllato {status?.checked_at ? new Date(status.checked_at).toLocaleString("it-IT", { timeZone: "Europe/Rome" }) : "mai"} · twitch.tv/{login}</p>}
      {!compact && status?.last_error && <p className="alert">{status.last_error}</p>}
      {err && <p className="alert">{err}</p>}
    </div>
  );
}
