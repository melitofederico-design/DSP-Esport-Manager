import { useState } from "react";
import CalendarFeed from "../../components/CalendarFeed";
import { itDate } from "../../lib/options";
import { openLink } from "../../lib/twitch";
import { useCall, type J } from "../api";
import { type Ctx, STATUS_EV, useSeasonCategory } from "../shared";

// ------------------------------------------------------------------ Calendario
export function CalendarPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const cal = useCall<J[]>("pilota_calendar", sc.season ? { p_season: sc.season } : null);
  const [all, setAll] = useState(false);
  const code = sc.cats.find((c) => c.id === sc.category)?.code;
  const rows = (cal.data ?? []).filter((e: J) => all || !e.category_id || e.category_id === sc.category);
  return (
    <>
      <h2>Calendario</h2>
      {sc.picker}
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tutte le categorie</label>
      <CalendarFeed scopes={[...sc.cats.map((c) => ({ code: String(c.code).toLowerCase(), label: `Solo ${c.code}` })), { code: "tutto", label: "Tutto DSP (F1, F2 e Le Mans Ultimate)" }]} />
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Data</th><th>Ora</th><th>Cat.</th><th>Round</th><th>Evento</th><th>Circuito</th><th>Stato</th><th>Twitch</th></tr></thead>
          <tbody>
            {rows.map((e: J) => (
              <tr key={e.id} className={e.status !== "scheduled" ? "muted-row" : ""}>
                <td>{itDate(e.starts_on)}{e.ends_on && e.ends_on !== e.starts_on ? ` – ${itDate(e.ends_on)}` : ""}</td>
                <td>{e.start_time ? String(e.start_time).slice(0, 5) : ""}</td>
                <td>{e.category_code ?? "Tutte"}</td>
                <td>{e.round ? `R${e.round}` : ""}</td>
                <td><strong>{e.title}</strong>{e.has_sprint ? " (Sprint)" : ""}</td>
                <td>{e.circuit ?? ""}</td>
                <td>{STATUS_EV[e.status] ?? e.status}</td>
                <td>{e.vod_url ? <button className="btn small" onClick={() => void openLink(e.vod_url)}>▶ Video</button> : e.stream_url ? <button className="btn small" onClick={() => void openLink(e.stream_url)}>● Diretta</button> : ""}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">Nessun evento.</td></tr>}
          </tbody>
        </table>
      </div>
      {code && <p className="small-note">Orari in ora italiana.</p>}
    </>
  );
}
