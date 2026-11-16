import { useEffect, useState } from "react";
import { checkUpdates, currentVersion, installUpdate } from "../lib/updates";

// Pulsante "Cerca aggiornamenti" nella barra laterale, con la versione installata.
export default function UpdateCheckButton() {
  const [version, setVersion] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "ok" | "new" | "error">("idle");
  const [text, setText] = useState("");
  const [download, setDownload] = useState<string | null>(null);

  useEffect(() => { void currentVersion().then(setVersion); }, []);

  async function check() {
    setState("checking"); setText("");
    try {
      const info = await checkUpdates();
      window.dispatchEvent(new CustomEvent("dsp-update", { detail: info }));
      if (info.available && info.latest && info.download) {
        setState("new"); setDownload(info.download); setText(`Disponibile la ${info.latest.version}`);
      } else {
        setState("ok"); setText(info.latest ? "Hai già l'ultima versione" : "Nessuna versione pubblicata");
      }
    } catch (e) { setState("error"); setText(e instanceof Error ? e.message : String(e)); }
  }

  return (
    <div className="update-check">
      <small className="muted">Versione {version || "…"}</small>
      {state === "new" && download
        ? <button className="btn small primary" onClick={() => void installUpdate(download).catch((e) => { setState("error"); setText(String(e)); })}>Aggiorna ora</button>
        : <button className="btn small" disabled={state === "checking"} onClick={() => void check()}>{state === "checking" ? "Controllo…" : "Cerca aggiornamenti"}</button>}
      {text && <small className={state === "error" ? "alert-text" : state === "new" ? "ok-text" : "muted"}>{text}</small>}
    </div>
  );
}
