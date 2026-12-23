import { useEffect, useState } from "react";
import type { Row } from "./CrudPage";
import DriverTag from "./DriverTag";
import { itDate } from "../lib/options";
import { supabase } from "../lib/supabase";
import TitleFightCard from "./TitleFightCard";
import { DEFAULT_SCORING, type Round, type Scoring } from "../lib/titleFight";
import { fmtPts } from "../lib/points";

type Go = (page: string) => void;
type Can = (module: string, action: string) => boolean;

const nameMap = async (ids: string[]): Promise<Record<string, string>> => {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  if (!uniq.length) return {};
  const { data } = await supabase.from("drivers").select("id, nickname").in("id", uniq);
  const m: Record<string, string> = {};
  for (const d of (data ?? []) as Row[]) m[d.id as string] = d.nickname as string;
  return m;
};

// ------------------------------------------------------------------ Classifiche, duello, ultima gara, record
// Tutto per la categoria scelta con i pulsanti in alto.
export function SeasonPanel({ seasonId, cats, teams, can, go }: {
  seasonId: string; cats: Row[]; teams: Row[]; can: Can; go: Go;
}) {
  const [catId, setCatId] = useState("");
  const cat = cats.find((c) => c.id === catId) ?? cats[0];
  const cid = cat?.id as string | undefined;
  const [drivers, setDrivers] = useState<Row[]>([]);
  const [constructors, setConstructors] = useState<Row[]>([]);
  const [rounds, setRounds] = useState<Round[] | null>(null);
  const [scoring, setScoring] = useState<Scoring>(DEFAULT_SCORING);
  const [last, setLast] = useState<Row | null>(null);
  const [records, setRecords] = useState<{ wins: Row[]; poles: Row[]; fl: Row[] } | null>(null);
  const teamColor = (id: unknown) => teams.find((t) => t.id === id)?.color as string | undefined;

  useEffect(() => {
    if (!seasonId || !cid || !can("standings", "view")) { setDrivers([]); setConstructors([]); return; }
    let alive = true;
    void supabase.rpc("driver_standings", { p_season: seasonId, p_category: cid }).then(({ data }) => {
      if (alive) setDrivers(((data ?? []) as Row[]).filter((d) => d.listed || Number(d.points ?? 0) > 0));
    });
    void supabase.rpc("team_standings", { p_season: seasonId, p_category: cid }).then(({ data }) => {
      if (alive) setConstructors((data ?? []) as Row[]);
    });
    return () => { alive = false; };
  }, [seasonId, cid, can]);

  // round ancora da correre e punteggi della stagione (se non si possono leggere: quelli del regolamento DSP)
  useEffect(() => {
    if (!seasonId || !cid || !can("calendar", "view")) { setRounds(null); return; }
    let alive = true;
    void supabase.from("events").select("round_number, title, has_sprint").eq("season_id", seasonId).eq("category_id", cid).eq("kind", "race").eq("status", "scheduled")
      .order("round_number").then(({ data }) => {
        if (alive) setRounds(((data ?? []) as Row[]).map((e) => ({ round: Number(e.round_number), title: String(e.title ?? ""), hasSprint: !!e.has_sprint })));
      });
    void supabase.from("scoring_rules").select("session_kind, points, pole_points, fastest_lap_points, fastest_lap_top_n").eq("season_id", seasonId).then(({ data }) => {
      const rows = (data ?? []) as Row[];
      const race = rows.find((r) => r.session_kind === "race"), sprint = rows.find((r) => r.session_kind === "sprint");
      if (!alive) return;
      setScoring(race ? {
        race: (race.points as number[]) ?? DEFAULT_SCORING.race,
        sprint: (sprint?.points as number[] | undefined) ?? DEFAULT_SCORING.sprint,
        pole: Number(race.pole_points ?? 0), fastestLap: Number(race.fastest_lap_points ?? 0),
        fastestLapTopN: (race.fastest_lap_top_n as number | null) ?? null,
      } : DEFAULT_SCORING);
    });
    return () => { alive = false; };
  }, [seasonId, cid, can]);

  // ultima gara disputata: podio, vincitore sprint, pole e giro veloce
  useEffect(() => {
    if (!seasonId || !cid || !can("results", "view")) { setLast(null); return; }
    let alive = true;
    void (async () => {
      const { data: evs } = await supabase.from("events").select("id, round_number, title, starts_on, has_sprint")
        .eq("season_id", seasonId).eq("category_id", cid).eq("status", "completed").order("round_number", { ascending: false }).limit(1);
      const ev = ((evs ?? []) as Row[])[0];
      if (!ev) return alive ? setLast(null) : undefined;
      const { data: ss } = await supabase.from("sessions").select("id, kind, pole_driver_id, fastest_lap_driver_id").eq("event_id", ev.id);
      const sessions = (ss ?? []) as Row[];
      const race = sessions.find((s) => s.kind === "race");
      const sprint = sessions.find((s) => s.kind === "sprint");
      const top = async (s?: Row, n = 3) => {
        if (!s) return [] as Row[];
        const { data } = await supabase.rpc("session_classification", { p_session: s.id });
        return ((data ?? []) as Row[]).filter((r) => r.final_position && Number(r.final_position) <= n)
          .sort((a, b) => Number(a.final_position) - Number(b.final_position));
      };
      const [podium, sprintTop] = await Promise.all([top(race, 3), top(sprint, 1)]);
      const names = await nameMap([...podium.map((r) => r.driver_id as string), ...sprintTop.map((r) => r.driver_id as string),
        race?.pole_driver_id as string, race?.fastest_lap_driver_id as string]);
      if (!alive) return;
      setLast({ ev, podium, sprintTop, names, pole: race?.pole_driver_id, fl: race?.fastest_lap_driver_id, hasRace: !!race });
    })();
    return () => { alive = false; };
  }, [seasonId, cid, can]);

  // record: più vittorie, pole, giri veloci (dai risultati della categoria)
  useEffect(() => {
    if (!seasonId || !cid || !can("results", "view")) { setRecords(null); return; }
    let alive = true;
    void (async () => {
      const { data } = await supabase.from("sessions").select("kind, pole_driver_id, fastest_lap_driver_id, events!inner(season_id, category_id)")
        .eq("events.season_id", seasonId).eq("events.category_id", cid).eq("kind", "race");
      const ss = (data ?? []) as Row[];
      const count = (key: string) => {
        const m = new Map<string, number>();
        for (const s of ss) if (s[key]) m.set(s[key] as string, (m.get(s[key] as string) ?? 0) + 1);
        return m;
      };
      const poleM = count("pole_driver_id"), flM = count("fastest_lap_driver_id");
      const winsFromStandings = new Map<string, number>(drivers.filter((d) => Number(d.wins ?? 0) > 0).map((d) => [d.driver_id as string, Number(d.wins)]));
      const names = await nameMap([...poleM.keys(), ...flM.keys(), ...winsFromStandings.keys()]);
      const best = (m: Map<string, number>) => {
        const arr = Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
        const max = arr[0]?.[1] ?? 0;
        return arr.filter((x) => x[1] === max && max > 0).map((x) => ({ name: names[x[0]] ?? "?", n: x[1] }));
      };
      if (alive) setRecords({ wins: best(winsFromStandings), poles: best(poleM), fl: best(flM) });
    })();
    return () => { alive = false; };
  }, [seasonId, cid, can, drivers]);


  if (!cats.length || !cid) return null;
  const showStandings = can("standings", "view");
  if (!showStandings && !can("results", "view")) return null;
  const ln = (title: string, rows: Row[], color: (r: Row) => string | undefined, label: (r: Row) => string, num?: (r: Row) => unknown) => (
    <div className="card">
      <h3>{title}</h3>
      {rows.length === 0 && <p className="muted small">Ancora nessun punto.</p>}
      {rows.slice(0, 5).map((r, i) => (
        <div key={(r.driver_id ?? r.team_id) as string} className="news-row" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <strong style={{ width: 22 }}>{(r.rank_position as number) ?? i + 1}</strong>
          <span style={{ flex: 1 }}><DriverTag name={label(r)} color={color(r)} number={num ? (num(r) as number) : undefined} /></span>
          <strong>{fmtPts(r.points)}</strong>
        </div>
      ))}
      {showStandings && <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("standings")}>Classifica completa</button>}
    </div>
  );

  return (
    <section className="season-panel">
      <div className="row" style={{ alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>Stagione</h3>
        {cats.length > 1 && (
          <div className="pills" role="group" aria-label="Categoria">
            {cats.map((c) => <button key={c.id as string} className={c.id === cid ? "active" : ""} onClick={() => setCatId(c.id as string)}>{(c.code ?? c.name) as string}</button>)}
          </div>
        )}
      </div>
      <div className="home-cols">
        {showStandings && ln(`Classifica piloti · ${cat.code ?? cat.name}`, drivers, (r) => teamColor(r.team_id), (r) => r.nickname as string, (r) => r.race_number)}
        {showStandings && ln("Classifica scuderie", constructors, (r) => r.color as string | undefined, (r) => (r.short_name ?? r.name) as string)}
        {showStandings && drivers.length >= 2 && (
          <TitleFightCard drivers={drivers} rounds={rounds} scoring={scoring} color={(r) => teamColor(r.team_id)} catCode={(cat.code ?? cat.name) as string} />
        )}
        {last && (
          <div className="card">
            <h3>Ultima gara · Round {last.ev.round_number}</h3>
            <p style={{ margin: "0 0 8px" }}><strong>{last.ev.title as string}</strong> <span className="muted small">· {itDate(last.ev.starts_on)}</span></p>
            {(last.podium as Row[]).map((r) => (
              <div key={r.result_id as string} className="news-row" style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: "6px 0" }}>
                <strong style={{ width: 22 }}>{r.final_position as number}</strong>
                <span style={{ flex: 1 }}><DriverTag name={(last.names as Record<string, string>)[r.driver_id as string] ?? "?"} color={teamColor(r.team_id)} /></span>
                <strong>{fmtPts(r.points)}</strong>
              </div>
            ))}
            {(last.sprintTop as Row[]).length > 0 && (
              <p className="small" style={{ margin: "8px 0 0" }}>Sprint: <strong>{(last.names as Record<string, string>)[(last.sprintTop as Row[])[0].driver_id as string] ?? "?"}</strong></p>
            )}
            {(last.pole || last.fl) && (
              <p className="muted small" style={{ margin: "6px 0 0" }}>
                {last.pole ? `Pole: ${(last.names as Record<string, string>)[last.pole as string] ?? "?"}` : ""}
                {last.pole && last.fl ? " · " : ""}
                {last.fl ? `Giro veloce: ${(last.names as Record<string, string>)[last.fl as string] ?? "?"}` : ""}
              </p>
            )}
            <button className="btn small" style={{ marginTop: 8 }} onClick={() => go("results")}>Tutti i risultati</button>
          </div>
        )}
        {records && (records.wins.length > 0 || records.poles.length > 0 || records.fl.length > 0) && (
          <div className="card">
            <h3>Record della stagione</h3>
            {([["Più vittorie", records.wins], ["Più pole position", records.poles], ["Più giri veloci", records.fl]] as [string, { name: string; n: number }[]][])
              .filter(([, v]) => v.length > 0).map(([label, v]) => (
                <div key={label} className="news-row" style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: "8px 0" }}>
                  <span className="muted small" style={{ width: 120 }}>{label}</span>
                  <strong style={{ flex: 1 }}>{v.map((x) => x.name).join(", ")}</strong>
                  <strong>{v[0].n}</strong>
                </div>
              ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Da fare (staff)
export function TodoCard({ can, go }: { can: Can; go: Go }) {
  const [t, setT] = useState<{ reports?: number; appeals?: number; requests?: number; checks?: number }>({});
  useEffect(() => {
    let alive = true;
    void (async () => {
      const r: { reports?: number; appeals?: number; requests?: number; checks?: number } = {};
      const cnt = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
      if (can("race_control", "view")) r.reports = await cnt(supabase.from("incident_reports").select("id", { count: "exact", head: true }).eq("status", "open"));
      if (can("appeals", "view")) r.appeals = await cnt(supabase.from("appeals").select("id", { count: "exact", head: true }).eq("status", "open"));
      if (can("drivers", "update")) r.requests = await cnt(supabase.from("driver_requests").select("id", { count: "exact", head: true }).eq("status", "pending"));
      if (can("audit", "view")) {
        const { data } = await supabase.rpc("data_consistency_checks");
        r.checks = Array.isArray(data) ? data.length : undefined;
      }
      if (alive) setT(r);
    })();
    return () => { alive = false; };
  }, [can]);
  const items: { n: number; label: string; page: string; hot?: boolean }[] = [];
  if (t.reports !== undefined) items.push({ n: t.reports, label: "segnalazioni senza decisione", page: "race_control" });
  if (t.appeals !== undefined) items.push({ n: t.appeals, label: "ricorsi in attesa di risposta", page: "appeals" });
  if (t.requests !== undefined) items.push({ n: t.requests, label: "richieste di accesso dei piloti da approvare", page: "users" });
  if (t.checks !== undefined) items.push({ n: t.checks, label: "avvisi nei controlli di coerenza", page: "audit" });
  if (!items.length) return null;
  const todo = items.filter((i) => i.n > 0);
  return (
    <div className="card todo-card">
      <div className="card-head"><h3>Da fare</h3>{todo.length > 0 && <span className="badge warning"><span className="dot" aria-hidden="true" />{todo.reduce((a, i) => a + i.n, 0)} in sospeso</span>}</div>
      {todo.length === 0 && <p className="ok plain" role="status">✓ Niente in sospeso.</p>}
      {todo.map((i) => (
        <button key={i.label} className="todo-row" onClick={() => go(i.page)}>
          <strong className="todo-n">{i.n}</strong>
          <span className="todo-label">{i.label}</span>
          <span className="todo-go" aria-hidden="true">Apri →</span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Assenze per la prossima gara
export function AbsencesCard({ next, can }: { next: Row | null; can: Can }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!next?.event_id || !can("race_control", "view")) { setRows(null); return; }
    let alive = true;
    void (async () => {
      const { data } = await supabase.from("availability").select("driver_id, status, declared_at, notes").eq("event_id", next.event_id).eq("status", "unavailable");
      const r = (data ?? []) as Row[];
      const n = await nameMap(r.map((x) => x.driver_id as string));
      if (alive) { setRows(r); setNames(n); }
    })();
    return () => { alive = false; };
  }, [next?.event_id, can]);
  if (!next || rows === null) return null;
  return (
    <div className="card">
      <h3>Indisponibili · {next.categoria} R{next.round_number}</h3>
      {rows.length === 0 ? <p className="muted">Nessun pilota ha segnalato di non esserci.</p> : (
        <>
          <p className="muted small">{rows.length} {rows.length === 1 ? "vettura da sostituire" : "vetture da sostituire"} per {next.gp as string}.</p>
          {rows.map((r) => (
            <div key={r.driver_id as string} className="news-row" style={{ padding: "6px 0" }}>
              <strong>{names[r.driver_id as string] ?? "?"}</strong>
              {r.notes ? <span className="muted small">{r.notes as string}</span> : null}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Le Mans Ultimate: prossime gare online
export function LmuOnlineCard() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    void supabase.from("lmu_online_races").select("id, tier, name, track, duration_min, starts_at").gte("starts_at", new Date().toISOString())
      .order("starts_at").limit(40).then(({ data }) => {
        // una scheda per gara (nome + livello), con il primo orario utile
        const seen = new Set<string>(), out: Row[] = [];
        for (const r of (data ?? []) as Row[]) {
          const k = `${r.tier}|${r.name}`;
          if (seen.has(k)) continue;
          seen.add(k); out.push(r);
          if (out.length >= 3) break;
        }
        setRows(out);
      });
  }, []);
  const TIER: Record<string, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
  return (
    <div className="card">
      <h3>Prossime gare online</h3>
      {rows.length === 0 && <p className="muted small">Nessuna gara online nelle prossime ore.</p>}
      {rows.map((r) => (
        <div key={r.id as string} className="news-row" style={{ padding: "8px 0" }}>
          <strong>{r.name as string}</strong>
          <span className="muted small">{TIER[r.tier as string] ?? r.tier} · {new Date(r.starts_at as string).toLocaleString("it-IT", { timeZone: "Europe/Rome", weekday: "short", hour: "2-digit", minute: "2-digit" })}
            {r.duration_min ? ` · ${r.duration_min} min` : ""}{r.track ? ` · ${r.track}` : ""}</span>
        </div>
      ))}
    </div>
  );
}
