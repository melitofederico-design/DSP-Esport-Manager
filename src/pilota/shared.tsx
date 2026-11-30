// Parti comuni alle pagine dell'area piloti
import { useEffect, useState } from "react";
import { PODIUM } from "../lib/discord";
import { useCall, type J } from "./api";
import type { PageKey } from "./PilotaApp";

export type Ctx = { me: J | null; seasons: J[]; defaultSeason: string; go: (p: PageKey) => void };

export const STATUS_EV: Record<string, string> = { scheduled: "In programma", completed: "Disputato", postponed: "Rinviato", cancelled: "Annullato" };
export const RES: Record<string, string> = { dnf: "DNF", dnp: "DNP", dsq: "DSQ" };
export const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) => (m ? <p className={m.ok ? "ok" : "alert"}>{m.text}</p> : null);
export const Pos = ({ p }: { p: number | string | null }) => {
  const pod = PODIUM[Number(p)];
  return pod ? <span className="podium" style={{ background: pod.bg, color: pod.fg }}>{p}</span> : <>{p ?? ""}</>;
};

// Stagione + categoria (le categorie del pilota per prime)
export function useSeasonCategory(ctx: Ctx) {
  const [season, setSeason] = useState(ctx.defaultSeason);
  useEffect(() => { if (!season && ctx.defaultSeason) setSeason(ctx.defaultSeason); }, [ctx.defaultSeason, season]);
  const lookup = useCall<J>("pilota_lookup", season ? { p_season: season } : null);
  const myCats: string[] = (ctx.me?.entries ?? []).filter((e: J) => e.season_id === season).map((e: J) => e.category_id);
  const cats: J[] = lookup.data?.categories ?? [];
  const [category, setCategory] = useState("");
  useEffect(() => {
    if (cats.length && !cats.some((c) => c.id === category)) setCategory(cats.find((c) => myCats.includes(c.id))?.id ?? cats[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats.map((c) => c.id).join(",")]);
  const picker = (
    <div className="filters">
      <label>Stagione
        <select value={season} onChange={(e) => setSeason(e.target.value)}>
          {ctx.seasons.map((s) => <option key={s.id} value={s.id}>{s.championship} · {s.name}</option>)}
        </select>
      </label>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.map((c) => <button key={c.id} className={category === c.id ? "active" : ""} onClick={() => setCategory(c.id)}>{c.code}</button>)}
      </div>
    </div>
  );
  const team = (id: string) => (lookup.data?.teams ?? []).find((t: J) => t.id === id);
  return { season, category, cats, picker, team, lookup: lookup.data };
}
