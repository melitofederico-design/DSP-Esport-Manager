import { useEffect, useState } from "react";
import { checkUpdates, installUpdate, type UpdateInfo } from "../lib/updates";
import { isTauri } from "../lib/supabase";

// Avviso in alto quando c'è una versione nuova (controllo all'avvio e ogni 6 ore).
export default function UpdateBanner() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!isTauri) return;
    const run = () => checkUpdates().then(setInfo).catch(() => undefined);
    void run();
    const t = window.setInterval(run, 6 * 3600_000);
    const onCheck = (e: Event) => setInfo((e as CustomEvent<UpdateInfo>).detail);
    window.addEventListener("dsp-update", onCheck);
    return () => { window.clearInterval(t); window.removeEventListener("dsp-update", onCheck); };
  }, []);

  if (!info?.available || !info.latest || !info.download) return null;
  return (
    <div className="update-banner">
      <span>
        <strong>Nuova versione {info.latest.version}</strong> disponibile (hai la {info.current}).
        {info.latest.notes ? <span className="update-notes"> {info.latest.notes}</span> : null}
      </span>
      <button className="btn small primary" disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        try { await installUpdate(info.download!); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
      }}>{busy ? "Scarico…" : "Aggiorna ora"}</button>
      {err && <span className="alert">{err}</span>}
    </div>
  );
}
