import { useCall, type J } from "../api";
import { type Ctx, useSeasonCategory } from "../shared";

// ------------------------------------------------------------------ Le mie statistiche
const STAT_LABELS: [string, string][] = [
  ["points", "Punti"], ["races", "Gare"], ["sprints", "Sprint"], ["wins", "Vittorie"], ["podiums", "Podi"], ["top10", "Top 10"],
  ["poles", "Pole"], ["fastest_laps", "Giri veloci"], ["driver_of_the_race", "Driver of the Race"], ["avg_finish", "Arrivo medio"],
  ["avg_grid", "Griglia media"], ["positions_gained", "+/- pos."], ["dnf", "DNF"], ["dnp", "DNP"], ["judge_penalties", "Pen. giudici"],
];
export function StatsPage(ctx: Ctx) {
  const sc = useSeasonCategory(ctx);
  const st = useCall<J>("pilota_stats", sc.season && sc.category ? { p_season: sc.season, p_category: sc.category } : null);
  return (
    <>
      <h2>Le mie statistiche</h2>
      {sc.picker}
      {st.data ? (
        <div className="stat-grid">
          {STAT_LABELS.map(([k, l]) => (
            <div key={k} className="card stat"><span className="muted">{l}</span><strong>{st.data[k] ?? 0}</strong></div>
          ))}
        </div>
      ) : <p className="muted">Nessun dato.</p>}
    </>
  );
}
