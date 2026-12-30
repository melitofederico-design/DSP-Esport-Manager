import { dateRome } from "./romeDate";
import type { Row } from "../components/CrudPage";
import { describeDecision } from "../components/DecisionForm";
import type { Table } from "./exporter";
import { itDate } from "./options";
import { supabase } from "./supabase";
import { fetchStandingsSheet } from "./standingsImage";
import { fmtPts } from "./points";

// Tabelle pronte da esportare (Excel/CSV/PDF) o da pubblicare su Discord.
// Leggono da sole i dati che servono, così si possono usare da qualunque pagina.
export type TableKind = "drivers" | "teams" | "standings" | "race" | "stats" | "penalties" | "calendar" | "pack";
export const TABLE_KINDS: { value: TableKind; label: string; topic: Topic }[] = [
  { value: "drivers", label: "Classifica piloti", topic: "standings" },
  { value: "teams", label: "Classifica costruttori", topic: "standings" },
  { value: "standings", label: "Classifiche piloti + costruttori (insieme)", topic: "standings" },
  { value: "pack", label: "Gara + classifiche (tutto insieme)", topic: "results" },
  { value: "race", label: "Risultato di una gara", topic: "results" },
  { value: "calendar", label: "Calendario", topic: "calendar" },
  { value: "stats", label: "Statistiche piloti", topic: "stats" },
  { value: "penalties", label: "Decisioni dei giudici", topic: "decisions" },
];
export type Topic = "results" | "standings" | "calendar" | "decisions" | "stats" | "live" | "lmu" | "announcements" | "system";
export const TOPICS: { value: Topic; label: string }[] = [
  { value: "results", label: "Risultati" },
  { value: "standings", label: "Classifiche" },
  { value: "calendar", label: "Calendario" },
  { value: "decisions", label: "Decisioni dei giudici" },
  { value: "announcements", label: "Comunicati" },
  { value: "stats", label: "Statistiche" },
  { value: "live", label: "Dirette Twitch" },
  { value: "lmu", label: "Le Mans Ultimate" },
  { value: "system", label: "Avvisi di sistema (amministratori)" },
];

const RES_STATUS: Record<string, string> = { classified: "", dnf: "DNF", dnp: "DNP", dsq: "DSQ" };
const EV_STATUS: Record<string, string> = { scheduled: "In programma", completed: "Disputato", postponed: "Rinviato", cancelled: "Annullato" };

export type TableCtx = {
  seasonId: string;
  categoryId: string;
  catCode: string;        // es. "F1"
  label: string;          // es. "DSP F1 26 · Season 1 · Formula 1"
  sessionId?: string;     // per il risultato di una gara (vuoto = l'ultima caricata)
  eventId?: string;       // per le decisioni: solo quel round (vuoto = tutte)
  publicView?: boolean;   // true = versione pubblica (decisioni senza motivazione)
};

export const sessionLabel = (x: Row, events: Row[]) => {
  const e = events.find((v) => v.id === x.event_id);
  return `R${e?.round_number ?? "?"} ${e?.title ?? ""} · ${x.kind === "sprint" ? "Sprint" : "Gara"}`;
};

// Una lettura non riuscita non deve diventare una tabella vuota (finirebbe pubblicata su Discord): si ferma tutto.
export async function must<T extends { error: { message: string } | null }>(q: PromiseLike<T>): Promise<T> {
  const r = await q;
  if (r.error) throw new Error(`Dati non caricati, riprova: ${r.error.message}`);
  return r;
}

export async function buildTable(kind: TableKind, c: TableCtx): Promise<Table | null> {
  if (!c.seasonId || !c.categoryId || kind === "pack" || kind === "standings") return null;
  const [{ data: tm }, { data: dr }, { data: en }, { data: ev }] = await Promise.all([
    must(supabase.from("teams").select("id, name, color")),
    must(supabase.from("drivers").select("id, nickname")),
    must(supabase.from("entries").select("driver_id, team_id").eq("season_id", c.seasonId).eq("category_id", c.categoryId)),
    must(supabase.from("events").select("*").eq("season_id", c.seasonId).or(`category_id.eq.${c.categoryId},category_id.is.null`).order("starts_on")),
  ]);
  const teams = (tm ?? []) as Row[], drivers = (dr ?? []) as Row[], entries = (en ?? []) as Row[], events = (ev ?? []) as Row[];
  const team = (id: unknown) => teams.find((t) => t.id === id);
  const nick = (id: unknown) => (drivers.find((d) => d.id === id)?.nickname as string) ?? "?";
  const carColor = (driverId: unknown) => (team(entries.find((e) => e.driver_id === driverId)?.team_id)?.color as string | undefined) ?? null;
  const races = events.filter((e) => e.kind === "race" && e.category_id === c.categoryId);

  if (kind === "drivers") {
    const { data } = await must(supabase.rpc("driver_standings", { p_season: c.seasonId, p_category: c.categoryId }));
    const rows = ((data ?? []) as Row[]).filter((r) => r.listed);
    const sheet = (await fetchStandingsSheet(c.seasonId, c.categoryId, c.catCode)) ?? undefined;
    // versione estesa: una colonna per ogni gara e sprint (Excel, CSV, tabelle); l'immagine usa il disegno completo in `sheet`
    const ext = sheet && sheet.drivers.length === rows.length ? sheet : null;
    return { sheet: sheet ? { ...sheet, only: "drivers" as const } : undefined, title: `Classifica piloti ${c.catCode}`, subtitle: c.label,
      columns: ["Pos.", "Pilota", "N°", "Team", ...(ext ? ext.cols.map((k) => k.label) : []), "Vittorie", "Gare", "Punti", ...(ext ? ["Dist."] : [])], colorCol: 1, teamCol: 3, posCol: 0,
      rows: rows.map((r, i) => [r.rank_position, r.nickname, r.race_number, team(r.team_id)?.name ?? "", ...(ext ? ext.drivers[i].cells.map((x) => x.text) : []),
        r.wins, r.starts, fmtPts(r.points), ...(ext ? [ext.drivers[i].gap] : [])]),
      colors: rows.map((r) => team(r.team_id)?.color ?? null) };
  }
  if (kind === "teams") {
    const { data } = await must(supabase.rpc("team_standings", { p_season: c.seasonId, p_category: c.categoryId }));
    const rows = (data ?? []) as Row[];
    const sheet = (await fetchStandingsSheet(c.seasonId, c.categoryId, c.catCode)) ?? undefined;
    const ext = sheet && sheet.teams.length === rows.length ? sheet : null;
    return { sheet: sheet ? { ...sheet, only: "teams" as const } : undefined, title: `Classifica costruttori ${c.catCode}`, subtitle: c.label,
      columns: ["Pos.", "Team", ...(ext ? ext.cols.map((k) => k.label) : []), "Punti", ...(ext ? ["Dist."] : [])], colorCol: 1, posCol: 0,
      rows: rows.map((r, i) => [r.rank_position, r.name, ...(ext ? ext.teams[i].cells.map((x) => x.text) : []), fmtPts(r.points), ...(ext ? [ext.teams[i].gap] : [])]),
      colors: rows.map((r) => r.color ?? null) };
  }
  if (kind === "race") {
    let sid = c.sessionId;
    let x: Row | undefined;
    if (races.length) {
      const { data: ss } = await must(supabase.from("sessions").select("*").in("event_id", races.map((e) => e.id)));
      const opts = ((ss ?? []) as Row[]).sort((a, b) => sessionLabel(a, races).localeCompare(sessionLabel(b, races), "it", { numeric: true }));
      x = opts.find((o) => o.id === sid) ?? opts[opts.length - 1];
      sid = x?.id;
    }
    if (!sid || !x) return null;
    const [{ data }, { data: res }] = await Promise.all([
      must(supabase.rpc("session_classification", { p_session: sid })),
      must(supabase.from("results").select("id, grid, pits, gap_text").eq("session_id", sid)),
    ]);
    const rows = (data ?? []) as Row[];
    const raw = (id: unknown) => ((res ?? []) as Row[]).find((r) => r.id === id);
    return { title: `Risultato ${c.catCode} ${sessionLabel(x, races)}`, subtitle: `${c.label}${x.status === "official" ? "" : " · PROVVISORIO"}`,
      columns: ["Pos.", "Pilota", "Team", "Griglia", "Pit", "Distacco", "Pen. giudici", "Punti"], colorCol: 1, teamCol: 2, posCol: 0,
      rows: rows.map((r) => [r.final_position ?? RES_STATUS[r.status] ?? "", nick(r.driver_id), team(r.team_id)?.name ?? "", raw(r.result_id)?.grid ?? "", raw(r.result_id)?.pits ?? "",
        r.status === "classified" ? raw(r.result_id)?.gap_text ?? "" : RES_STATUS[r.status], r.penalty_seconds ? `+${r.penalty_seconds}s` : "", fmtPts(r.points)]),
      colors: rows.map((r) => team(r.team_id)?.color ?? null) };
  }
  if (kind === "calendar") {
    const ids = [...new Set(events.map((e) => e.circuit_id).filter(Boolean))] as string[];
    const { data: ci } = ids.length ? await must(supabase.from("circuits").select("id, name").in("id", ids)) : { data: [] };
    const circ = (id: unknown) => ((ci ?? []) as Row[]).find((x) => x.id === id)?.name ?? "";
    return { title: `Calendario ${c.catCode}`, subtitle: c.label, columns: ["Round", "Data", "Ora", "Evento", "Circuito", "Stato"],
      rows: events.map((e) => [e.round_number ? `R${e.round_number}` : "", itDate(e.starts_on), e.start_time ? String(e.start_time).slice(0, 5) : "",
        `${e.title}${e.has_sprint ? " (Sprint)" : ""}`, circ(e.circuit_id), EV_STATUS[e.status] ?? e.status]) };
  }
  if (kind === "stats") {
    const { data } = await must(supabase.rpc("driver_season_stats", { p_season: c.seasonId, p_category: c.categoryId }));
    const rows = (data ?? []) as Row[];
    return { title: `Statistiche ${c.catCode}`, subtitle: c.label, colorCol: 0,
      columns: ["Pilota", "Punti", "Gare", "Vittorie", "Podi", "Top 10", "Pole", "Giri veloci", "DOTR", "Arrivo medio", "Griglia media", "+/- pos.", "DNF", "DNP"],
      rows: rows.map((r) => [r.nickname, r.points, r.races, r.wins, r.podiums, r.top10, r.poles, r.fastest_laps, r.driver_of_the_race, r.avg_finish, r.avg_grid, r.positions_gained, r.dnf, r.dnp]),
      colors: rows.map((r) => carColor(r.driver_id)) };
  }
  // Decisioni dei giudici. Versione pubblica: niente motivazione e niente "nessuna azione".
  let q = supabase.from("decisions").select("*").eq("season_id", c.seasonId).eq("category_id", c.categoryId).eq("status", "active").order("decided_at");
  if (c.eventId) q = q.eq("event_id", c.eventId);
  const { data } = await must(q);
  let rows = (data ?? []) as Row[];
  if (c.publicView) rows = rows.filter((d) => d.outcome !== "no_action");
  const round = (d: Row) => (d.event_id ? `R${events.find((e) => e.id === d.event_id)?.round_number ?? "?"}` : "");
  const roundTitle = c.eventId ? ` ${round({ event_id: c.eventId } as Row)}` : "";
  return c.publicView
    ? { title: `Decisioni dei giudici ${c.catCode}${roundTitle}`, subtitle: c.label, colorCol: 1, columns: ["Round", "Pilota", "Decisione"],
        rows: rows.map((d) => [round(d), nick(d.driver_id), describeDecision(d)]), colors: rows.map((d) => carColor(d.driver_id)) }
    : { title: `Decisioni dei giudici ${c.catCode}${roundTitle}`, subtitle: c.label, colorCol: 2, columns: ["Data", "Round", "Pilota", "Decisione", "Motivazione"],
        rows: rows.map((d) => [dateRome(d.decided_at), round(d), nick(d.driver_id), describeDecision(d), d.reason ?? ""]),
        colors: rows.map((d) => carColor(d.driver_id)) };
}

// Una o più tabelle: "Gara + classifiche" = risultato del round, classifica piloti, classifica costruttori;
// "Classifiche piloti + costruttori" = le due classifiche. In questi due casi l'immagine delle classifiche è una sola,
// con piloti e costruttori insieme; da sole, ognuna ha la sua immagine.
export async function buildTables(kind: TableKind, c: TableCtx): Promise<Table[]> {
  if (kind !== "pack" && kind !== "standings") { const t = await buildTable(kind, c); return t ? [t] : []; }
  const out = await Promise.all([kind === "pack" ? buildTable("race", c) : null, buildTable("drivers", c), buildTable("teams", c)]);
  return out.filter((t): t is Table => !!t).map((t) => (t.sheet ? { ...t, sheet: { ...t.sheet, only: undefined } } : t));
}
