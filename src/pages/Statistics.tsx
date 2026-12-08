import { useEffect, useState } from "react";
import { CareerRecords, CareerView } from "../components/Career";
import DriverTag from "../components/DriverTag";
import type { Row } from "../components/CrudPage";
import { useGame } from "../lib/game";
import { useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";

type Col = { key: string; label: string; title: string; low?: boolean };
const COLS: Col[] = [
  { key: "points", label: "Punti", title: "Punti (tutti i risultati, anche da wild card o sostituto)" },
  { key: "races", label: "Gare", title: "Gare disputate" },
  { key: "points_per_race", label: "Punti/gara", title: "Media punti per gara disputata" },
  { key: "laps", label: "Giri", title: "Giri completati (servono i giri della gara scritti nei risultati)" },
  { key: "finishes", label: "Arrivi", title: "Gare concluse classificato" },
  { key: "points_finishes", label: "A punti", title: "Arrivi in zona punti" },
  { key: "wins", label: "Vitt.", title: "Vittorie in Gara" },
  { key: "podiums", label: "Podi", title: "Podi in Gara" },
  { key: "top10", label: "Top 10", title: "Arrivi nei primi 10 in Gara" },
  { key: "best_finish", label: "Miglior arrivo", title: "Miglior posizione d'arrivo", low: true },
  { key: "sprint_wins", label: "Vitt. Sprint", title: "Vittorie nelle Sprint" },
  { key: "sprint_podiums", label: "Podi Sprint", title: "Podi nelle Sprint" },
  { key: "front_rows", label: "Prima fila", title: "Partenze dalla prima fila (griglia 1 o 2)" },
  { key: "hat_tricks", label: "Hat-trick", title: "Pole, vittoria e giro veloce nello stesso weekend" },
  { key: "poles", label: "Pole", title: "Pole position" },
  { key: "fastest_laps", label: "Giri v.", title: "Giri veloci" },
  { key: "driver_of_the_race", label: "DOTR", title: "Driver of the Race" },
  { key: "avg_finish", label: "Arrivo medio", title: "Posizione media d'arrivo in Gara", low: true },
  { key: "avg_grid", label: "Griglia media", title: "Posizione media in griglia", low: true },
  { key: "positions_gained", label: "+/- pos.", title: "Posizioni guadagnate (+) o perse (-) rispetto alla griglia" },
  { key: "dnf", label: "DNF", title: "Ritiri", low: true },
  { key: "dnp", label: "DNP", title: "Assenze", low: true },
  { key: "judge_penalties", label: "Pen. giudici", title: "Decisioni dei giudici attive", low: true },
  { key: "game_penalties", label: "Pen. gioco", title: "Penalità date dal gioco", low: true },
];

export default function Statistics({ go }: { go?: (page: string) => void }) {
  const { game } = useGame();
  const gid = game?.id;
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const entries = useRows("entries", "race_number", (q) => q.eq("season_id", s.seasonId), s.seasonId, !!s.seasonId);
  const [categoryId, setCategoryId] = useState("");
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : (cats.rows[0]?.id as string | undefined) ?? "";
  const [rows, setRows] = useState<Row[]>([]);
  const [sort, setSort] = useState<{ key: string; asc: boolean }>({ key: "points", asc: false });
  // tre schede nella stessa pagina (niente moduli doppi): stagione, carriera di un pilota/team, record di sempre
  const [tab, setTab] = useState<"season" | "career" | "records">("season");
  const [careerDriver, setCareerDriver] = useState("");
  const openCareer = (id: string) => { setCareerDriver(id); setTab("career"); };
  const [a, setA] = useState("");
  const [b, setB] = useState("");

  useEffect(() => {
    if (!s.seasonId || !cat) { setRows([]); return; }
    let alive = true;
    // statistiche di base + quelle aggiunte (giri, arrivi a punti, Sprint, hat-trick…), unite per pilota
    void Promise.all([
      supabase.rpc("driver_season_stats", { p_season: s.seasonId, p_category: cat }),
      supabase.rpc("driver_extra_stats", { p_season: s.seasonId, p_category_id: cat }),
    ]).then(([base, extra]) => {
      if (!alive) return;
      const more = new Map(((extra.data ?? []) as Row[]).map((r) => [r.driver_id, r]));
      setRows(((base.data ?? []) as Row[]).map((r) => {
        const x = more.get(r.driver_id);
        return x ? { ...r, points_per_race: x.points_per_race, laps: x.laps_sessions ? x.laps : null, finishes: x.finishes, points_finishes: x.points_finishes,
          best_finish: x.best_finish, sprint_wins: x.sprint_wins, sprint_podiums: x.sprint_podiums, front_rows: x.front_rows, hat_tricks: x.hat_tricks } : r;
      }));
    });
    return () => { alive = false; };
  }, [s.seasonId, cat]);

  const color = (driverId: unknown) => {
    const e = entries.rows.find((x) => x.driver_id === driverId && x.category_id === cat);
    return teams.rows.find((t) => t.id === e?.team_id)?.color as string | undefined;
  };
  const sorted = [...rows].sort((x, y) => {
    const vx = Number(x[sort.key] ?? (sort.asc ? Infinity : -Infinity)), vy = Number(y[sort.key] ?? (sort.asc ? Infinity : -Infinity));
    return sort.asc ? vx - vy : vy - vx;
  });
  const ra = rows.find((r) => r.driver_id === a), rb = rows.find((r) => r.driver_id === b);

  return (
    <>
      <h2>Statistiche{game ? ` – ${game.name}` : ""}</h2>
      <div className="seg stats-tabs" role="tablist" aria-label="Statistiche">
        <button role="tab" aria-selected={tab === "season"} className={tab === "season" ? "on" : ""} onClick={() => setTab("season")}>Stagione</button>
        <button role="tab" aria-selected={tab === "career"} className={tab === "career" ? "on" : ""} onClick={() => setTab("career")}>Carriera</button>
        <button role="tab" aria-selected={tab === "records"} className={tab === "records" ? "on" : ""} onClick={() => setTab("records")}>Record di sempre</button>
      </div>
      {tab === "career" && <CareerView driverId={careerDriver} onDriver={setCareerDriver} go={go} />}
      {tab === "records" && <CareerRecords categories={cats.rows.map((c) => c.code as string)} onDriver={openCareer} go={go} />}
      {tab === "season" && <>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>)}
      </div>
      <p className="small-note">Calcolate dai risultati caricati. Clicca sul titolo di una colonna per ordinare, sul nome di un pilota per la sua carriera.</p>

      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pilota</th>
              {COLS.map((c) => (
                <th key={c.key} title={c.title}>
                  <button className="link" style={{ color: sort.key === c.key ? "var(--accent2)" : "inherit" }}
                    onClick={() => setSort({ key: c.key, asc: sort.key === c.key ? !sort.asc : !!c.low })}>
                    {c.label}{sort.key === c.key ? (sort.asc ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.driver_id}>
                <td><button className="link driver-link" title="Apri la carriera" onClick={() => openCareer(r.driver_id)}><DriverTag name={r.nickname} color={color(r.driver_id)} /></button></td>
                {COLS.map((c) => <td key={c.key}>{r[c.key] === null || r[c.key] === undefined ? "—" : c.key === "positions_gained" && r[c.key] > 0 ? `+${r[c.key]}` : String(r[c.key])}</td>)}
              </tr>
            ))}
            {sorted.length === 0 && <tr><td colSpan={COLS.length + 1} className="muted">Nessun risultato caricato.</td></tr>}
          </tbody>
        </table>
      </div>

      <section className="crud" style={{ marginTop: 24 }}>
        <h3>Confronto tra due piloti</h3>
        <div className="filters">
          <label>Pilota A<select value={a} onChange={(e) => setA(e.target.value)}><option value="">—</option>{rows.map((r) => <option key={r.driver_id} value={r.driver_id}>{r.nickname}</option>)}</select></label>
          <label>Pilota B<select value={b} onChange={(e) => setB(e.target.value)}><option value="">—</option>{rows.map((r) => <option key={r.driver_id} value={r.driver_id}>{r.nickname}</option>)}</select></label>
        </div>
        {ra && rb && (
          <div className="card table-wrap">
            <table>
              <thead><tr><th></th><th>{ra.nickname}</th><th>{rb.nickname}</th></tr></thead>
              <tbody>
                {COLS.map((c) => {
                  const va = Number(ra[c.key]), vb = Number(rb[c.key]);
                  const better = isNaN(va) || isNaN(vb) || va === vb ? 0 : (c.low ? va < vb : va > vb) ? 1 : 2;
                  return (
                    <tr key={c.key}>
                      <td className="muted">{c.title}</td>
                      <td style={better === 1 ? { fontWeight: 700, color: "var(--accent2)" } : undefined}>{ra[c.key] ?? "—"}</td>
                      <td style={better === 2 ? { fontWeight: 700, color: "var(--accent2)" } : undefined}>{rb[c.key] ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </>}
    </>
  );
}
