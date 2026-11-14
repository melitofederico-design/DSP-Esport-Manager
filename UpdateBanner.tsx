import { useEffect, useState } from "react";
import { check, Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isTauri } from "../lib/supabase";

// Controlla gli aggiornamenti all'avvio. Errori (es. chiave non ancora configurata) ignorati.
export default function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri) return;
    check().then((u) => setUpdate(u)).catch(() => {});
  }, []);

  if (!update) return null;
  return (
    <div className="update-banner">
      <span>Nuova versione disponibile: {update.version}</span>
      <button
        className="btn small"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await update.downloadAndInstall();
            await relaunch();
          } catch { setBusy(false); }
        }}
      >
        {busy ? "Aggiornamento…" : "Aggiorna ora"}
      </button>
    </div>
  );
}
