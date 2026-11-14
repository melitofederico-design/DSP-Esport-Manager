import { useEffect, useState } from "react";
import DriverTag from "../components/DriverTag";
import { supabase } from "../lib/supabase";
import { useGame } from "../lib/game";
import { useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import type { Row } from "../components/CrudPage";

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
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!s.seasonId || !cat) { setDrivers([]); setConstructors([]); return; }
    let alive = true;
    (async () => {
      setError("");
      const [d, t] = await Promise.all([
        supabase.rpc("driver_standings", { p_season: s.seasonId, p_category: cat }),
        supabase.rpc("team_standings", { p_season: s.seasonId, p_category: cat }),
      ]);
      if (!alive) return;
      if (d.error || t.error) setError((d.error ?? t.error)?.message ?? "Errore");
      setDrivers((d.data ?? []) as Row[]);
      setConstructors((t.data ?? []) as Row[]);
    })();
    return () => { alive = false; };
  }, [s.seasonId, cat, tick]);

  const team = (id: unknown) => teams.rows.find((t) => t.id === id);
  const listed = drivers.filter((d) => d.listed);
  const others = drivers.filter((d) => !d.listed);
  const leader = listed[0]?.points ?? 0;

  return (
    <>
      <h2>Classifiche{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.length === 0 && <option value="">— nessuna stagione —</option>}
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => setTick((x) => x + 1)}>Aggiorna</button>
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => (
          <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>
        ))}
      </div>
      {error && <p className="alert">{error}</p>}
      <p className="small-note">
        Calcolate dai risultati caricati e dalle decisioni dei giudici. Pari merito: più vittorie, poi più secondi posti e così via,
        prima in Gara e poi nelle Sprint (regolamento 6.2).
      </p>

      <section className="crud">
        <h3>Piloti</h3>
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Pos.</th><th>Pilota</th><th>Team</th><th>Vittorie</th><th>Gare</th><th>Punti</th><th>Distacco</th></tr></thead>
            <tbody>
              {listed.map((d) => (
                <tr key={d.driver_id}>
                  <td><strong>{d.rank_position}</strong></td>
                  <td><DriverTag name={d.nickname} color={team(d.team_id)?.color} number={d.race_number} /></td>
                  <td>{team(d.team_id)?.short_name ?? team(d.team_id)?.name ?? "—"}</td>
                  <td>{d.wins}</td>
                  <td>{d.starts}</td>
                  <td><strong>{d.points}</strong></td>
                  <td className="muted">{d.rank_position === 1 ? "—" : `-${leader - d.points}`}</td>
                </tr>
              ))}
              {listed.length === 0 && <tr><td colSpan={7} className="muted">Nessun risultato caricato per questa categoria.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {others.length > 0 && (
        <section className="crud">
          <h3>Wild card e piloti senza sedile</h3>
          <p className="small-note">Punti accumulati: entrano in classifica quando il pilota ottiene un sedile (regolamento 5.4.2). I sostituti non accumulano punti pilota.</p>
          <div className="card table-wrap">
            <table>
              <thead><tr><th>Pilota</th><th>Titolo</th><th>Gare</th><th>Punti accumulati</th></tr></thead>
              <tbody>
                {others.map((d) => (
                  <tr key={d.driver_id}>
                    <td><DriverTag name={d.nickname} /></td>
                    <td><span className="badge on">{d.entry_role === "wild_card" ? "Wild card" : "Non iscritto in questa categoria"}</span></td>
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
        <h3>Costruttori</h3>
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
      </section>
    </>
  );
}
