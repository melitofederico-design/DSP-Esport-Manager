import { useState } from "react";
import { openLink } from "../lib/twitch";

// Link a clip e immagini di segnalazioni, difese e ricorsi: si aprono con un tocco nel browser
// (su Android nell'app del sito, es. YouTube o Twitch). Resta anche "Copia link".
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

export default function MediaLinks({ urls }: { urls: string[] }) {
  const [copied, setCopied] = useState("");
  return (
    <div style={{ margin: "6px 0", display: "grid", gap: 6 }}>
      {urls.map((u, i) => {
        const ok = /^https:\/\/\S+$/i.test(u);
        return (
          <div key={u} className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {ok
              ? <a href={u} className="btn small primary" onClick={(e) => { e.preventDefault(); e.stopPropagation(); void openLink(u); }}
                  title={u}>▶ Apri clip {urls.length > 1 ? i + 1 : ""}{host(u) ? ` · ${host(u)}` : ""}</a>
              : <code className="clip" style={{ maxWidth: 520 }}>{u}</code>}
            <button className="btn small" onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(u); setCopied(u); }}>{copied === u ? "Copiato" : "Copia link"}</button>
          </div>
        );
      })}
    </div>
  );
}
