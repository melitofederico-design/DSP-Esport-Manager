import { useState } from "react";
import DriverTag from "../../components/DriverTag";
import { useCall, type J } from "../api";
import { type Ctx, Pos, useSeasonCategory } from "../shared";
import { fmtPts } from "../../lib/points";

// ------------------------------------------------------------------ Classifiche
export function StandingsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const args = sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null;
  const drv = useCall<J[]>("driver_standings", args);
  const tms = useCall<J[]>("team_standings", args);
  const [tab, setTab] = useState<"drivers" | "teams">("drivers");
  const myId = ctx.me?.driver?.id;
  return (
    <>
      <h2>Classifiche</h2>
      {sc.picker}
      <div className="tabs">
        <button className={tab === "drivers" ? "active" : ""} onClick={() => setTab("drivers")}>Classifica piloti</button>
        <button className={tab === "teams" ? "active" : ""} onClick={() => setTab("teams")}>Classifica costruttori</button>
      </div>
      <div className="card table-wrap">
        {tab === "drivers" ? (
          <table>
            <thead><tr><th>Pos.</th><th>Pilota</th><th>N°</th><th>Team</th><th>Vittorie</th><th>Gare</th><th>Punti</th></tr></thead>
            <tbody>
              {(drv.data ?? []).filter((r: J) => r.listed).map((r: J) => {
                const t = sc.team(r.team_id);
                return (
                  <tr key={r.driver_id} className={r.driver_id === myId ? "me-row" : ""}>
                    <td><Pos p={r.rank_position} /></td>
                    <td><DriverTag name={r.nickname} color={t?.color} /></td>
                    <td>{r.race_number ?? ""}</td>
                    <td>{t ? <span className="team-mark"><span className="team-bar" style={{ background: t.color ?? "var(--neutral)" }} />{t.name}</span> : ""}</td>
                    <td>{r.wins}</td><td>{r.starts}</td><td><strong>{fmtPts(r.points)}</strong></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table>
            <thead><tr><th>Pos.</th><th>Team</th><th>Punti</th></tr></thead>
            <tbody>
              {(tms.data ?? []).map((r: J) => (
                <tr key={r.team_id}><td><Pos p={r.rank_position} /></td><td><DriverTag name={r.name} color={r.color} /></td><td><strong>{fmtPts(r.points)}</strong></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="small-note">Calcolate dai risultati caricati e dalle decisioni dei giudici.</p>
    </>
  );
}
