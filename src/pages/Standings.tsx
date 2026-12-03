import { useEffect, useMemo, useState } from "react";
import DriverTag from "../components/DriverTag";
import { supabase } from "../lib/supabase";
import { useGame } from "../lib/game";
import { useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import type { Row } from "../components/CrudPage";
import StandingsMatrix, { StandingsLegend } from "../components/StandingsMatrix";
import { fetchStandingsSheet, type StandingsSheet } from "../lib/standingsImage";
import { HowTo } from "../components/PhoneFold";
import { fmtPts } from "../lib/points";

// Classifiche piloti e costruttori: calcolate dal database (risultati + decisioni dei giudici).
export default function Standings() {
  const { game } = useGame();
  const gid = game?.id;
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const [categoryId, setCategoryId] = useState("");
  const cat = cats.rows.some((c) => c.id === categoryId) ? categoryId : (cats.rows[0]?.id as string | undefined) ?? "";
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [constructors, setConstructors] = useState<Row[]>([]);
  const [roundPts, setRoundPts] = useState<Row[]>([]);
  const [sheet, setSheet] = useState<StandingsSheet | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!s.seasonId || !cat) { setDrivers([]); setConstructors([]); setRoundPts([]); setSheet(null); return; }
    let alive = true;
    (async () => {
      setError("");
      const [d, t, r] = await Promise.all([
        supabase.rpc("driver_standings", { p_season: s.seasonId, p_category: cat }),
        supabase.rpc("team_standings", { p_season: s.seasonId, p_category: cat }),
        supabase.rpc("driver_round_points", { p_season: s.seasonId, p_category: cat }),
      ]);
      if (!alive) return;
      if (d.error || t.error || r.error) setError((d.error ?? t.error ?? r.error)?.message ?? "Errore");
      setDrivers((d.data ?? []) as Row[]);
      setConstructors((t.data ?? []) as Row[]);
      setRoundPts((r.data ?? []) as Row[]);
      const code = String(cats.rows.find((c) => c.id === cat)?.code ?? "");
      const sh = await fetchStandingsSheet(s.seasonId, cat, code).catch(() => null);
      if (alive) setSheet(sh);
    })();
    return () => { alive = false; };
  }, [s.seasonId, cat, tick]);

  const team = (id: unknown) => teams.rows.find((t) => t.id === id);

  // Punti gara per gara: una colonna per ogni appuntamento con un risultato caricato
  const rounds = useMemo(() => {
    const m = new Map<string, { id: string; n: number; title: string; date: string }>();
    roundPts.forEach((r) => { if (!m.has(r.event_id)) m.set(r.event_id, { id: r.event_id, n: r.round_number, title: r.title, date: String(r.starts_on) }); });
    return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [roundPts]);
  const byDriver = useMemo(() => {
    const m = new Map<string, Row[]>();
    roundPts.forEach((r) => { const k = r.driver_id as string; m.set(k, [...(m.get(k) ?? []), r]); });
    return m;
  }, [roundPts]);
  const OUT: Record<string, string> = { dnf: "RIT", dsq: "SQ", dnp: "—" };
  const sumRounds = (id: unknown) => (byDriver.get(id as string) ?? []).reduce((a, p) => a + Number(p.points ?? 0), 0);
  // Punti aggiunti o tolti dai giudici sulla classifica (non legati a una gara): chiudono il totale
  const hasAdjust = drivers.some((d) => Math.abs(Number(d.points ?? 0) - sumRounds(d.driver_id)) > 0.001);
  const roundHeads = rounds.map((r) => (
    <th key={r.id} title={`Round ${r.n} · ${r.title}`} style={{ whiteSpace: "nowrap" }}>R{r.n}<br /><small className="muted">{r.title}</small></th>
  ));
  const roundCells = (driverId: unknown) => rounds.map((r) => {
    const parts = (byDriver.get(driverId as string) ?? []).filter((p) => p.event_id === r.id);
    if (parts.length === 0) return <td key={r.id} className="muted">—</td>;
    const tip = parts.map((p) => `${p.kind === "sprint" ? "Sprint" : "Gara"}: ${p.status === "classified" ? `${p.final_position}° · ${fmtPts(p.points)} pt` : (OUT[p.status] ?? p.status)}`).join("  |  ");
    const race = parts.find((p) => p.kind === "race") ?? parts[0];
    const allOut = parts.every((p) => p.status !== "classified");
    const pts = parts.reduce((a, p) => a + Number(p.points ?? 0), 0);
    return (
      <td key={r.id} title={tip}>
        {allOut ? <span className="muted">{OUT[race.status] ?? "—"}</span> : <><strong>{fmtPts(pts)}</strong>{race.status === "classified" && <small className="muted"> {race.final_position}°</small>}</>}
      </td>
    );
  });
  const adjustCell = (d: Row) => {
    const a = Number(d.points ?? 0) - sumRounds(d.driver_id);
    return <td className={a ? "" : "muted"}>{a ? `${a > 0 ? "+" : ""}${a}` : "—"}</td>;
  };
  const listed = drivers.filter((d) => d.listed);
  const others = drivers.filter((d) => !d.listed);
  const leader = listed[0]?.points ?? 0;

  return (
    <>
      <div className="page-head">
        <h2>Classifiche{game ? ` – ${game.name}` : ""}</h2>
        <button className="btn small" onClick={() => setTick((x) => x + 1)}>Aggiorna</button>
      </div>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.length === 0 && <option value="">— nessuna stagione —</option>}
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => (
          <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
        ))}
      </div>
      {error && <p className="alert">{error}</p>}
      <HowTo>
        Calcolate dai risultati caricati e dalle decisioni dei giudici. Pari merito: più vittorie, poi più secondi posti e così via,
        prima in Gara e poi nelle Sprint (regolamento 6.2).
        {!sheet && rounds.length > 0 && " Le colonne R1, R2… mostrano i punti di ogni pilota appuntamento per appuntamento (Gara + Sprint, con il piazzamento in piccolo; RIT = ritirato, SQ = squalificato); passa il mouse su una cella per il dettaglio."}
        {sheet && " Una colonna per ogni gara e sprint, con i colori della legenda. Su schermi stretti la tabella scorre di lato."}
      </HowTo>

      <section className="crud">
        <div className="row between"><h3>Piloti <span className="muted count">{listed.length}</span></h3></div>
        {sheet && sheet.drivers.length === listed.length && listed.length > 0 ? (
          <>
            <StandingsLegend sheet={sheet} />
            <StandingsMatrix sheet={sheet} rows={sheet.drivers} isDriver
              extra={hasAdjust ? { head: "Giudici", title: "Punti aggiunti o tolti dai giudici sulla classifica", cell: (i) => { const a = Number(listed[i].points ?? 0) - sumRounds(listed[i].driver_id) ; return a ? `${a > 0 ? "+" : ""}${a}` : "—"; },
                after: [{ head: "Vitt.", cell: (i) => listed[i].wins }, { head: "Gare", cell: (i) => listed[i].starts }] }
                : { head: "Vitt.", cell: (i) => listed[i].wins, after: [{ head: "Gare", cell: (i) => listed[i].starts }] }} />
          </>
        ) : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pos.</th><th>Pilota</th><th>Team</th>{roundHeads}{hasAdjust && <th title="Punti aggiunti o tolti dai giudici sulla classifica">Giudici</th>}<th>Vittorie</th><th>Gare</th><th>Punti</th><th>Distacco</th></tr></thead>
            <tbody>
              {listed.map((d) => (
                <tr key={d.driver_id}>
                  <td><strong>{d.rank_position}</strong></td>
                  <td><DriverTag name={d.nickname} color={team(d.team_id)?.color} number={d.race_number} /></td>
                  <td>{team(d.team_id)?.short_name ?? team(d.team_id)?.name ?? "—"}</td>
                  {roundCells(d.driver_id)}
                  {hasAdjust && adjustCell(d)}
                  <td>{d.wins}</td>
                  <td>{d.starts}</td>
                  <td><strong>{d.points}</strong></td>
                  <td className="muted">{d.rank_position === 1 ? "—" : `-${leader - d.points}`}</td>
                </tr>
              ))}
              {listed.length === 0 && <tr><td colSpan={7 + rounds.length + (hasAdjust ? 1 : 0)} className="muted">Nessun risultato caricato per questa categoria.</td></tr>}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {others.length > 0 && (
        <section className="crud">
          <div className="row between"><h3>Wild card e piloti senza sedile <span className="muted count">{others.length}</span></h3></div>
          <p className="small-note">Punti accumulati: entrano in classifica quando il pilota ottiene un sedile (regolamento 5.4.2). I sostituti non accumulano punti pilota.</p>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Pilota</th><th>Titolo</th>{roundHeads}<th>Gare</th><th>Punti accumulati</th></tr></thead>
              <tbody>
                {others.map((d) => (
                  <tr key={d.driver_id}>
                    <td><DriverTag name={d.nickname} /></td>
                    <td><span className="badge on">{d.entry_role === "wild_card" ? "Wild card" : "Non iscritto in questa categoria"}</span></td>
                    {roundCells(d.driver_id)}
                    <td>{d.starts}</td>
                    <td><strong>{d.points}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="crud">
        <div className="row between"><h3>Costruttori <span className="muted count">{constructors.length}</span></h3></div>
        {sheet && sheet.teams.length === constructors.length && constructors.length > 0
          ? <StandingsMatrix sheet={sheet} rows={sheet.teams} isDriver={false} />
          : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pos.</th><th>Team</th><th>Punti</th></tr></thead>
            <tbody>
              {constructors.map((t) => (
                <tr key={t.team_id}>
                  <td><strong>{t.rank_position}</strong></td>
                  <td><DriverTag name={t.name} color={t.color} /></td>
                  <td><strong>{t.points}</strong></td>
                </tr>
              ))}
              {constructors.length === 0 && <tr><td colSpan={3} className="muted">Nessun team.</td></tr>}
            </tbody>
          </table>
        </div>
          )}
      </section>
    </>
  );
}
