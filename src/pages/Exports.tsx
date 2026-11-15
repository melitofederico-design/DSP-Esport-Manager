import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Row } from "../components/CrudPage";
import DriverTag from "../components/DriverTag";
import { describeDecision } from "../components/DecisionForm";
import wordmark from "../assets/dsp-logo-testo.jpg";
import { textOn } from "../lib/color";
import { exportCsv, exportExcel, type Table } from "../lib/exporter";
import { useGame } from "../lib/game";
import { CATEGORY_LOGOS } from "../lib/logos";
import { itDate, useRows } from "../lib/options";
import { useSeasons } from "../lib/seasons";
import { supabase } from "../lib/supabase";

type Kind = "drivers" | "teams" | "race" | "stats" | "penalties";
const KINDS: { value: Kind; label: string }[] = [
  { value: "drivers", label: "Classifica piloti" },
  { value: "teams", label: "Classifica costruttori" },
  { value: "race", label: "Risultato di una gara" },
  { value: "stats", label: "Statistiche piloti" },
  { value: "penalties", label: "Decisioni dei giudici" },
];
const STATUS: Record<string, string> = { classified: "", dnf: "DNF", dnp: "DNP", dsq: "DSQ" };

export default function Exports() {
  const { game } = useGame();
  const gid = game?.id;
  const s = useSeasons();
  const champId = s.season?.championship_id as string | undefined;
  const cats = useRows("categories", "sort_order", (q) => q.eq("championship_id", champId), champId, !!champId);
  const [categoryId, setCategoryId] = useState("");
  const catRow = cats.rows.find((c) => c.id === categoryId) ?? cats.rows[0];
  const cat = (catRow?.id as string) ?? "";
  const teams = useRows("teams", "name", (q) => q.eq("game_id", gid), gid, !!gid);
  const drivers = useRows("drivers", "nickname");
  const entries = useRows("entries", "race_number", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const events = useRows("events", "starts_on", (q) => q.eq("season_id", s.seasonId).eq("category_id", cat).eq("kind", "race"), `${s.seasonId}:${cat}`, !!s.seasonId && !!cat);
  const eventIds = events.rows.map((e) => e.id as string);
  const sessions = useRows("sessions", "created_at", (q) => q.in("event_id", eventIds), eventIds.join(","), eventIds.length > 0);
  const [kind, setKind] = useState<Kind>("drivers");
  const [sessionId, setSessionId] = useState("");
  const [table, setTable] = useState<Table | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [printing, setPrinting] = useState(false);

  const team = (id: unknown) => teams.rows.find((t) => t.id === id);
  const nick = (id: unknown) => drivers.rows.find((d) => d.id === id)?.nickname as string ?? "?";
  const carColor = (driverId: unknown) => team(entries.rows.find((e) => e.driver_id === driverId)?.team_id)?.color as string | undefined;
  const label = `${s.options.find((o) => o.value === s.seasonId)?.label ?? ""} · ${catRow?.name ?? ""}`;
  const sessLabel = (x: Row) => { const e = events.rows.find((v) => v.id === x.event_id); return `R${e?.round_number ?? "?"} ${e?.title ?? ""} · ${x.kind === "sprint" ? "Sprint" : "Gara"}`; };
  const sessOptions = [...sessions.rows].sort((a, b) => sessLabel(a).localeCompare(sessLabel(b), "it", { numeric: true }));

  useEffect(() => {
    if (!s.seasonId || !cat) { setTable(null); return; }
    let alive = true;
    (async () => {
      let t: Table | null = null;
      if (kind === "drivers") {
        const { data } = await supabase.rpc("driver_standings", { p_season: s.seasonId, p_category: cat });
        const rows = ((data ?? []) as Row[]).filter((r) => r.listed);
        t = { title: `Classifica piloti ${catRow?.code ?? ""}`, subtitle: label, columns: ["Pos.", "Pilota", "N°", "Team", "Vittorie", "Gare", "Punti"], colorCol: 1,
          rows: rows.map((r) => [r.rank_position, r.nickname, r.race_number, team(r.team_id)?.name ?? "", r.wins, r.starts, r.points]),
          colors: rows.map((r) => team(r.team_id)?.color ?? null) };
      } else if (kind === "teams") {
        const { data } = await supabase.rpc("team_standings", { p_season: s.seasonId, p_category: cat });
        const rows = (data ?? []) as Row[];
        t = { title: `Classifica costruttori ${catRow?.code ?? ""}`, subtitle: label, columns: ["Pos.", "Team", "Punti"], colorCol: 1,
          rows: rows.map((r) => [r.rank_position, r.name, r.points]), colors: rows.map((r) => r.color ?? null) };
      } else if (kind === "race") {
        const sid = sessOptions.some((x) => x.id === sessionId) ? sessionId : (sessOptions[sessOptions.length - 1]?.id as string | undefined);
        if (sid) {
          const [{ data }, { data: res }] = await Promise.all([
            supabase.rpc("session_classification", { p_session: sid }),
            supabase.from("results").select("id, grid, pits, gap_text").eq("session_id", sid),
          ]);
          const rows = (data ?? []) as Row[];
          const raw = (id: unknown) => ((res ?? []) as Row[]).find((r) => r.id === id);
          const x = sessions.rows.find((v) => v.id === sid);
          t = { title: `Risultato ${catRow?.code ?? ""} ${x ? sessLabel(x) : ""}`, subtitle: label,
            columns: ["Pos.", "Pilota", "Team", "Griglia", "Pit", "Distacco", "Pen. giudici", "Punti"], colorCol: 1,
            rows: rows.map((r) => [r.final_position ?? STATUS[r.status] ?? "", nick(r.driver_id), team(r.team_id)?.name ?? "", raw(r.result_id)?.grid ?? "", raw(r.result_id)?.pits ?? "",
              r.status === "classified" ? raw(r.result_id)?.gap_text ?? "" : STATUS[r.status], r.penalty_seconds ? `+${r.penalty_seconds}s` : "", r.points]),
            colors: rows.map((r) => team(r.team_id)?.color ?? null) };
        }
      } else if (kind === "stats") {
        const { data } = await supabase.rpc("driver_season_stats", { p_season: s.seasonId, p_category: cat });
        const rows = (data ?? []) as Row[];
        t = { title: `Statistiche ${catRow?.code ?? ""}`, subtitle: label, colorCol: 0,
          columns: ["Pilota", "Punti", "Gare", "Vittorie", "Podi", "Top 10", "Pole", "Giri veloci", "DOTR", "Arrivo medio", "Griglia media", "+/- pos.", "DNF", "DNP"],
          rows: rows.map((r) => [r.nickname, r.points, r.races, r.wins, r.podiums, r.top10, r.poles, r.fastest_laps, r.driver_of_the_race, r.avg_finish, r.avg_grid, r.positions_gained, r.dnf, r.dnp]),
          colors: rows.map((r) => carColor(r.driver_id) ?? null) };
      } else {
        const { data } = await supabase.from("decisions").select("*").eq("season_id", s.seasonId).eq("category_id", cat).eq("status", "active").order("decided_at");
        const rows = (data ?? []) as Row[];
        t = { title: `Decisioni dei giudici ${catRow?.code ?? ""}`, subtitle: label, colorCol: 2,
          columns: ["Data", "Round", "Pilota", "Decisione", "Motivazione"],
          rows: rows.map((d) => [new Date(d.decided_at).toLocaleDateString("it-IT"), d.event_id ? `R${events.rows.find((e) => e.id === d.event_id)?.round_number ?? "?"}` : "", nick(d.driver_id), describeDecision(d), d.reason ?? ""]),
          colors: rows.map((d) => carColor(d.driver_id) ?? null) };
      }
      if (alive) setTable(t);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, s.seasonId, cat, sessionId, sessions.rows, teams.rows, drivers.rows, entries.rows, events.rows]);

  async function doExcel(csv = false) {
    if (!table) return;
    try {
      const ok = await (csv ? exportCsv(table) : exportExcel(table));
      setMsg(ok ? { ok: true, text: "File salvato." } : null);
    } catch (e) {
      setMsg({ ok: false, text: `Salvataggio non riuscito: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  function doPrint() {
    setPrinting(true);
    setTimeout(() => { window.print(); setPrinting(false); }, 300);
  }

  return (
    <>
      <h2>Esportazioni{game ? ` – ${game.name}` : ""}</h2>
      <div className="filters">
        <label>Stagione
          <select value={s.seasonId} onChange={(e) => s.setSeasonId(e.target.value)}>
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>Cosa esportare
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </label>
        {kind === "race" && (
          <label>Gara
            <select value={sessionId || (sessOptions[sessOptions.length - 1]?.id ?? "")} onChange={(e) => setSessionId(e.target.value)}>
              {sessOptions.length === 0 && <option value="">— nessun risultato caricato —</option>}
              {sessOptions.map((x) => <option key={x.id} value={x.id}>{sessLabel(x)}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="pills" role="group" aria-label="Categoria">
        {cats.rows.map((c) => <button key={c.id} className={cat === c.id ? "active" : ""} aria-pressed={cat === c.id} onClick={() => setCategoryId(c.id)}>{c.code}</button>)}
      </div>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 14 }}>
        <button className="btn primary" disabled={!table?.rows.length} onClick={() => void doExcel()}>Scarica Excel</button>
        <button className="btn" disabled={!table?.rows.length} onClick={() => void doExcel(true)}>Scarica CSV</button>
        <button className="btn" disabled={!table?.rows.length} onClick={doPrint}>Stampa / salva PDF</button>
      </div>
      <p className="small-note">Per il PDF scegli "Microsoft Print to PDF" (o "Salva come PDF") come stampante.</p>
      {msg && <p className={msg.ok ? "ok" : "alert"}>{msg.text}</p>}

      {table && <TableView t={table} />}
      {table && printing && createPortal(
        <div className="print-area">
          <div className="print-head">
            <img src={wordmark} alt="DSP eSport Community" />
            <div>
              <h1>{table.title}</h1>
              <p>{table.subtitle}</p>
            </div>
            {catRow?.logo_key && CATEGORY_LOGOS[catRow.logo_key] && <img className="print-cat" src={CATEGORY_LOGOS[catRow.logo_key]} alt="" />}
          </div>
          <TableView t={table} print />
          <p className="print-foot">DSP eSport Community · generato il {itDate(new Date().toISOString().slice(0, 10))}</p>
        </div>,
        document.body,
      )}
    </>
  );
}

function TableView({ t, print }: { t: Table; print?: boolean }) {
  return (
    <div className={print ? "" : "card table-wrap"}>
      <table className={print ? "print-table" : ""}>
        <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>
                  {j === t.colorCol
                    ? (print
                      ? <span className="print-tag" style={t.colors?.[i] ? { background: t.colors[i]!, color: textOn(t.colors[i]) } : undefined}>{c}</span>
                      : <DriverTag name={String(c ?? "")} color={t.colors?.[i]} />)
                    : c === null ? "" : String(c)}
                </td>
              ))}
            </tr>
          ))}
          {t.rows.length === 0 && <tr><td colSpan={t.columns.length} className="muted">Nessun dato.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
