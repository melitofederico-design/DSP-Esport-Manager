import { useMemo } from "react";
import { useCall, type J } from "../api";
import { type Ctx, Pos } from "../shared";

// ------------------------------------------------------------------ Hall of Fame
export function Hall(_ctx: Ctx) {
  const h = useCall<J>("pilota_hall_of_fame", {});
  const years = useMemo(() => {
    const m = new Map<string, J[]>();
    (h.data?.titles ?? []).forEach((t: J) => { const k = `${t.year}${t.season_label ? ` · ${t.season_label}` : ""}`; m.set(k, [...(m.get(k) ?? []), t]); });
    return [...m.entries()];
  }, [h.data]);
  return (
    <>
      <h2>Hall of Fame</h2>
      <div className="grid twitch-grid">
        <div className="card">
          <h3>Vittorie di sempre</h3>
          <table>
            <tbody>
              {(h.data?.wins ?? []).slice(0, 15).map((w: J, i: number) => <tr key={i}><td><Pos p={i + 1} /></td><td>{w.name}</td><td><strong>{w.total}</strong></td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>Albo d'oro</h3>
          {years.map(([y, ts]) => (
            <div key={y} className="hof-year">
              <strong>{y}</strong>
              {ts.map((t, i) => <p key={i} className="small">{t.category_code} · {t.kind === "driver" ? "Campione piloti" : "Campione costruttori"}: {t.kind === "driver" ? (t.driver_names ?? []).join(", ") : t.team_name}{t.status === "to_verify" ? " (da verificare)" : ""}</p>)}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
