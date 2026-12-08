// Statistiche di carriera (migrazione 0048): tipi dei dati e classifiche "di sempre".
// Titoli e vittorie storiche sono nella Hall of Fame: qui solo i numeri gara per gara dell'app (dal 2026).

import type { Table } from "./exporter";
import { fmtPts } from "./points";
export type CareerTotals = {
  races: number; sprints: number; wins: number; podiums: number; top10: number; poles: number; fastest_laps: number; dotr: number;
  points: number; dnf: number; dnp: number; dsq: number; avg_finish: number | null; avg_grid: number | null; positions_gained: number;
  as_official: number; as_wild_card: number; as_substitute: number; first_race: string | null;
};
export type DriverCareer = {
  driver: { id: string; nickname: string; active: boolean; aliases: string[] };
  titles: { kind: "driver" | "constructor"; category: string; year: number; season_label: string | null; team: string | null; to_verify: boolean }[];
  wins_history: { category: string; year: number; season_label: string | null; wins: number }[];
  wins_history_total: number;
  totals: CareerTotals;
  seasons: { season: string; season_id: string; category: string; category_id: string; team: string | null; team_color: string | null; races: number; wins: number; podiums: number; points: number; position: number | null }[];
  lmu: { events: { event: string; date: string | null; crew: string; class: string | null; car_number: string | null; minutes: number }[]; minutes: number;
         honours: { year: number; event: string; class: string | null; class_position: number | null; overall_position: number | null }[] };
  discipline: null | { decisions: number; time_penalties: number; position_penalties: number; warnings: number; reprimands: number;
                       disqualifications: number; licence_points_lost: number; licence_balance: number | null; licence_resets: number | null };
};
export type TeamCareer = {
  team: { id: string; name: string; short_name: string | null; color: string | null };
  titles: { kind: "driver" | "constructor"; category: string; year: number; season_label: string | null; drivers: string[] }[];
  totals: { races: number; wins: number; podiums: number; points: number };
  seasons: { season: string; category: string; points: number; wins: number; podiums: number; position: number | null }[];
  drivers: { driver_id: string; nickname: string; races: number; points: number; wins: number }[];
};
export type CareerRow = {
  driver_id: string; nickname: string; races: number; wins: number; podiums: number; top10: number; poles: number; fastest_laps: number;
  dotr: number; points: number; dnf: number; avg_finish: number | null; positions_gained: number; seasons: number;
  // aggiunte (driver_extra_stats): ci sono quando la funzione risponde
  laps?: number | null; points_finishes?: number; points_per_race?: number | null; sprint_wins?: number; hat_tricks?: number; front_rows?: number;
};

// Decisione del proprietario (02/12/2026): le classifiche "di media" contano solo chi ha almeno 5 gare
export const MIN_RACES_FOR_AVERAGES = 5;

export type Board = { key: keyof CareerRow; title: string; low?: boolean; average?: boolean; format?: (v: number) => string };
export const BOARDS: Board[] = [
  { key: "wins", title: "Più vittorie" },
  { key: "podiums", title: "Più podi" },
  { key: "poles", title: "Più pole position" },
  { key: "fastest_laps", title: "Più giri veloci" },
  { key: "dotr", title: "Più volte Driver of the Race" },
  { key: "points", title: "Più punti" },
  { key: "races", title: "Più gare disputate" },
  { key: "laps", title: "Più giri completati" },
  { key: "points_finishes", title: "Più arrivi a punti" },
  { key: "sprint_wins", title: "Più vittorie Sprint" },
  { key: "front_rows", title: "Più partenze in prima fila" },
  { key: "hat_tricks", title: "Più hat-trick" },
  { key: "points_per_race", title: "Più punti per gara", average: true, format: (v) => v.toFixed(2) },
  { key: "avg_finish", title: "Miglior arrivo medio", low: true, average: true, format: (v) => v.toFixed(1) },
  { key: "positions_gained", title: "Più posizioni guadagnate", average: true, format: (v) => (v > 0 ? `+${v}` : String(v)) },
];

// Classifica per una misura: esclude chi è a zero (o senza valore) e, per le medie, chi ha meno di 5 gare.
// A parità di valore decide il numero di gare (più gare = più solido), poi il nome.
export function leaderboard(rows: CareerRow[], b: Board, limit = 10): { row: CareerRow; value: number; rank: number }[] {
  const list = rows
    .filter((r) => r[b.key] !== null && r[b.key] !== undefined && (!b.average || r.races >= MIN_RACES_FOR_AVERAGES))
    .map((r) => ({ row: r, value: Number(r[b.key]) }))
    .filter((x) => !isNaN(x.value) && (b.low || b.average || x.value > 0))
    .sort((x, y) => (b.low ? x.value - y.value : y.value - x.value) || y.row.races - x.row.races || x.row.nickname.localeCompare(y.row.nickname));
  // stessa posizione a pari valore (1, 2, 2, 4…)
  const out: { row: CareerRow; value: number; rank: number }[] = [];
  list.slice(0, limit).forEach((x, i) => out.push({ ...x, rank: i > 0 && x.value === out[i - 1].value ? out[i - 1].rank : i + 1 }));
  return out;
}

// "2019 Season 1" / "2021 PC" / "2024"
export const seasonText = (year: number, label: string | null) => `${year}${label ? ` ${label}` : ""}`;
export const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
export const minutesText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

// ------------------------------------------------------------------ confronto tra due piloti (fase C)
// Voci confrontate: titoli e vittorie storiche + numeri gara per gara dell'app. Penalità e patente mai
// (sono visibili solo allo staff e al pilota stesso).
export type CompareRow = { label: string; a: number | null; b: number | null; text: (v: number | null) => string; better: "a" | "b" | null };
const num = (v: number | null) => (v === null ? "—" : String(v));
export function compareCareers(a: DriverCareer, b: DriverCareer): CompareRow[] {
  const titles = (c: DriverCareer, k: "driver" | "constructor") => c.titles.filter((x) => x.kind === k).length;
  const seasons = (c: DriverCareer) => new Set(c.seasons.map((s) => s.season_id)).size;
  // le medie contano solo con almeno 5 gare (come nei record di sempre)
  const avg = (c: DriverCareer, v: number | null) => (c.totals.races >= MIN_RACES_FOR_AVERAGES ? v : null);
  const items: { label: string; get: (c: DriverCareer) => number | null; low?: boolean; text?: (v: number | null) => string }[] = [
    { label: "Titoli piloti", get: (c) => titles(c, "driver") },
    { label: "Titoli costruttori", get: (c) => titles(c, "constructor") },
    { label: "Vittorie totali (dal 2017)", get: (c) => c.wins_history_total + c.totals.wins },
    { label: "Gare (dal 2026)", get: (c) => c.totals.races },
    { label: "Vittorie (dal 2026)", get: (c) => c.totals.wins },
    { label: "Podi", get: (c) => c.totals.podiums },
    { label: "Top 10", get: (c) => c.totals.top10 },
    { label: "Pole position", get: (c) => c.totals.poles },
    { label: "Giri veloci", get: (c) => c.totals.fastest_laps },
    { label: "Driver of the Race", get: (c) => c.totals.dotr },
    { label: "Punti", get: (c) => Number(c.totals.points), text: (v) => fmtPts(v) },
    { label: "Arrivo medio", get: (c) => avg(c, c.totals.avg_finish), low: true, text: (v) => (v === null ? "—" : Number(v).toFixed(1)) },
    { label: "Posizioni guadagnate", get: (c) => avg(c, c.totals.positions_gained), text: (v) => (v === null ? "—" : v > 0 ? `+${v}` : String(v)) },
    { label: "Ritiri", get: (c) => c.totals.dnf, low: true },
    { label: "Stagioni nell'app", get: (c) => seasons(c) },
  ];
  if (a.lmu.minutes > 0 || b.lmu.minutes > 0) items.push({ label: "Le Mans Ultimate (guida)", get: (c) => c.lmu.minutes, text: (v) => (v ? minutesText(v) : "—") });
  return items.map((it) => {
    const va = it.get(a), vb = it.get(b);
    const better = va === null || vb === null || va === vb ? null : (it.low ? va < vb : va > vb) ? "a" : "b";
    return { label: it.label, a: va, b: vb, text: it.text ?? num, better };
  });
}

// ------------------------------------------------------------------ immagini (stesso disegno delle Esportazioni)
// Mai penalità e patente nell'immagine: va su Discord.
export function careerTables(c: DriverCareer): Table[] {
  const t = c.totals;
  const dt = c.titles.filter((x) => x.kind === "driver").length, ct = c.titles.filter((x) => x.kind === "constructor").length;
  const out: Table[] = [{
    title: `Carriera di ${c.driver.nickname}`,
    subtitle: t.first_race ? `Numeri dal 2026 con l'app · titoli e vittorie dal 2017 dalla Hall of Fame` : "Titoli e vittorie dal 2017 dalla Hall of Fame",
    columns: ["Voce", "Valore"],
    rows: [
      ["Titoli piloti", dt], ["Titoli costruttori", ct], ["Vittorie totali (dal 2017)", c.wins_history_total + t.wins],
      ["Gare (dal 2026)", t.races], ["Podi", t.podiums], ["Pole position", t.poles], ["Giri veloci", t.fastest_laps],
      ["Driver of the Race", t.dotr], ["Punti", fmtPts(t.points)],
      ...(c.lmu.minutes > 0 ? [["Le Mans Ultimate (guida)", minutesText(c.lmu.minutes)] as (string | number)[]] : []),
    ],
  }];
  if (c.titles.length) out.push({
    title: "Palmarès", columns: ["Stagione", "Titolo", "Team"],
    rows: c.titles.map((x) => [seasonText(x.year, x.season_label), `${x.kind === "driver" ? "Campione piloti" : "Campione costruttori"} ${x.category}${x.to_verify ? " (da verificare)" : ""}`, x.team ?? ""]),
  });
  if (c.seasons.length) out.push({
    title: "Stagioni con l'app", columns: ["Stagione", "Cat.", "Team", "Pos.", "Punti", "Vitt.", "Podi"], teamCol: 2,
    colors: c.seasons.map((s) => s.team_color), posCol: 3,
    rows: c.seasons.map((s) => [s.season, s.category, s.team ?? "—", s.position ?? "—", fmtPts(s.points), s.wins, s.podiums]),
  });
  return out;
}

export function compareTable(a: DriverCareer, b: DriverCareer): Table {
  return {
    title: `${a.driver.nickname} contro ${b.driver.nickname}`,
    subtitle: "Confronto di carriera · ● = meglio · medie solo con almeno 5 gare",
    columns: ["Voce", a.driver.nickname, b.driver.nickname],
    rows: compareCareers(a, b).map((r) => [r.label, `${r.text(r.a)}${r.better === "a" ? " ●" : ""}`, `${r.text(r.b)}${r.better === "b" ? " ●" : ""}`]),
  };
}
