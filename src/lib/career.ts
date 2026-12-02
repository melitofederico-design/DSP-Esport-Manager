// Statistiche di carriera (migrazione 0048): tipi dei dati e classifiche "di sempre".
// Titoli e vittorie storiche sono nella Hall of Fame: qui solo i numeri gara per gara dell'app (dal 2026).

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
