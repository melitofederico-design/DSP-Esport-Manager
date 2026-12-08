import { useEffect, useState } from "react";
import DriverTag from "../../components/DriverTag";
import { useCall, type J } from "../api";
import { type Ctx, RES, Pos, useSeasonCategory } from "../shared";
import { fmtPts } from "../../lib/points";

// ------------------------------------------------------------------ Risultati ufficiali
export function ResultsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const sessions = useCall<J[]>("pilota_sessions", sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null);
  const [sid, setSid] = useState("");
  useEffect(() => { const l = sessions.data ?? []; if (l.length && !l.some((s: J) => s.id === sid)) setSid(l[0].id); }, [sessions.data, sid]);
  const cls = useCall<J[]>("pilota_classification", sid ? { p_session: sid } : null);
  const s = (sessions.data ?? []).find((x: J) => x.id === sid);
  const myId = ctx.me?.driver?.id;
  return (
    <>
      <h2>Risultati di gara</h2>
      {sc.picker}
      <p className="small-note">Solo i risultati ufficiali.</p>
      <label>Gara
        <select value={sid} onChange={(e) => setSid(e.target.value)}>
          {(sessions.data ?? []).map((x: J) => <option key={x.id} value={x.id}>R{x.round} {x.title} · {x.kind === "sprint" ? "Sprint" : "Gara"}</option>)}
          {!(sessions.data ?? []).length && <option value="">— nessun risultato caricato —</option>}
        </select>
      </label>
      {s && <p className="muted small">{[s.pole ? `Pole: ${s.pole}${s.pole_time ? ` (${s.pole_time})` : ""}` : "", s.fastest_lap ? `Giro veloce: ${s.fastest_lap}${s.fastest_lap_time ? ` (${s.fastest_lap_time})` : ""}` : "", s.driver_of_the_race ? `Driver of the Race: ${s.driver_of_the_race}` : ""].filter(Boolean).join(" · ")}</p>}
      {cls.error && <p className="alert">{cls.error}</p>}
      <p className="legend-note"><span><b>Distacco</b>: il tempo mostrato dal gioco.</span> <span><span className="pen-chip">+5 s</span> <b>Pen. giudici</b>: secondi decisi dai giudici dopo la gara.</span></p>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Pos.</th><th>Pilota</th><th>Team</th><th className="num">Griglia</th><th className="num">Pit</th><th className="num">Distacco</th><th>Pen. giudici</th><th className="num">Punti</th></tr></thead>
          <tbody>
            {(cls.data ?? []).map((r: J) => (
              <tr key={r.result_id} className={r.driver_id === myId ? "me-row" : ""}>
                <td><Pos p={r.final_position ?? RES[r.status] ?? ""} /></td>
                <td><DriverTag name={r.nickname} color={r.team_color} /></td>
                <td>{r.team ? <span className="team-mark"><span className="team-bar" style={{ background: r.team_color ?? "var(--neutral)" }} />{r.team}</span> : ""}</td>
                <td className="num">{r.grid ?? ""}</td>
                <td className="num">{r.pits ?? ""}</td>
                <td className="num gap">{r.status === "classified" ? r.gap_text ?? "" : <span className="badge">{RES[r.status]}</span>}</td>
                <td>{r.penalty_seconds ? <span className="pen-chip">+{r.penalty_seconds} s</span> : ""}</td>
                <td className="num"><strong>{fmtPts(r.points)}</strong></td>
              </tr>
            ))}
            {sid && !(cls.data ?? []).length && !cls.error && <tr><td colSpan={8} className="muted">Nessun dato.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
