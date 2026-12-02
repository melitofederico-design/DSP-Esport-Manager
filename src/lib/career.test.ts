import { describe, expect, it } from "vitest";
import { BOARDS, careerTables, compareCareers, compareTable, leaderboard, minutesText, pct, seasonText, type CareerRow, type DriverCareer } from "./career";

const row = (nickname: string, p: Partial<CareerRow>): CareerRow => ({
  driver_id: nickname, nickname, races: 6, wins: 0, podiums: 0, top10: 0, poles: 0, fastest_laps: 0, dotr: 0, points: 0, dnf: 0,
  avg_finish: null, positions_gained: 0, seasons: 1, ...p,
});
const board = (k: string) => BOARDS.find((b) => b.key === k)!;

describe("statistiche di carriera", () => {
  it("più vittorie: esclude chi è a zero, a pari valore stessa posizione", () => {
    const l = leaderboard([row("A", { wins: 3 }), row("B", { wins: 5 }), row("C", { wins: 3, races: 9 }), row("D", { wins: 0 })], board("wins"));
    expect(l.map((x) => `${x.rank}${x.row.nickname}`)).toEqual(["1B", "2C", "2A"]);   // C prima di A: più gare
  });

  it("medie: solo chi ha almeno 5 gare, la più bassa vince per l'arrivo medio", () => {
    const l = leaderboard([row("A", { avg_finish: 3.2 }), row("B", { avg_finish: 1.5, races: 4 }), row("C", { avg_finish: 2.0 })], board("avg_finish"));
    expect(l.map((x) => x.row.nickname)).toEqual(["C", "A"]);
    const g = leaderboard([row("A", { positions_gained: -4 }), row("C", { positions_gained: 12 }), row("B", { positions_gained: 30, races: 2 })], board("positions_gained"));
    expect(g.map((x) => `${x.row.nickname}${board("positions_gained").format!(x.value)}`)).toEqual(["C+12", "A-4"]);
  });

  it("limite di righe", () => {
    const rows = Array.from({ length: 15 }, (_, i) => row(`P${i}`, { points: 100 - i }));
    expect(leaderboard(rows, board("points"), 10)).toHaveLength(10);
  });

  it("testi", () => {
    expect(seasonText(2021, "PC")).toBe("2021 PC");
    expect(seasonText(2024, null)).toBe("2024");
    expect(pct(3, 4)).toBe(75);
    expect(pct(1, 0)).toBe(0);
    expect(minutesText(150)).toBe("2 h 30 min");
    expect(minutesText(120)).toBe("2 h");
    expect(minutesText(45)).toBe("45 min");
  });
});

const career = (nickname: string, t: Partial<DriverCareer["totals"]>, extra: Partial<DriverCareer> = {}): DriverCareer => ({
  driver: { id: nickname, nickname, active: true, aliases: [] },
  titles: [], wins_history: [], wins_history_total: 0,
  totals: { races: 6, sprints: 0, wins: 0, podiums: 0, top10: 0, poles: 0, fastest_laps: 0, dotr: 0, points: 0, dnf: 0, dnp: 0, dsq: 0,
    avg_finish: null, avg_grid: null, positions_gained: 0, as_official: 0, as_wild_card: 0, as_substitute: 0, first_race: null, ...t },
  seasons: [], lmu: { events: [], minutes: 0, honours: [] }, discipline: null, ...extra,
});

describe("confronto di carriera", () => {
  it("chi è meglio: più è meglio, tranne arrivo medio e ritiri; pari = nessuno", () => {
    const a = career("A", { wins: 3, avg_finish: 4.5, dnf: 1, points: 50 }, { wins_history_total: 10 });
    const b = career("B", { wins: 5, avg_finish: 3.0, dnf: 2, points: 50 });
    const r = Object.fromEntries(compareCareers(a, b).map((x) => [x.label, x]));
    expect(r["Vittorie totali (dal 2017)"].better).toBe("a");          // 13 contro 5
    expect(r["Vittorie (dal 2026)"].better).toBe("b");
    expect(r["Arrivo medio"].better).toBe("b");                         // più basso è meglio
    expect(r["Ritiri"].better).toBe("a");
    expect(r["Punti"].better).toBeNull();
    expect(r["Arrivo medio"].text(4.5)).toBe("4.5");
  });

  it("medie solo con almeno 5 gare; Le Mans solo se qualcuno ha guidato", () => {
    const a = career("A", { races: 3, avg_finish: 1.0, positions_gained: 9 });
    const b = career("B", { avg_finish: 6.0, positions_gained: 2 });
    const r = compareCareers(a, b);
    const avg = r.find((x) => x.label === "Arrivo medio")!;
    expect(avg.a).toBeNull(); expect(avg.better).toBeNull();
    expect(r.some((x) => x.label.startsWith("Le Mans"))).toBe(false);
    const withLmu = compareCareers(a, career("B", {}, { lmu: { events: [], minutes: 90, honours: [] } }));
    expect(withLmu.find((x) => x.label.startsWith("Le Mans"))!.text(90)).toBe("1 h 30 min");
  });

  it("immagini: mai penalità e patente; il confronto segna chi è meglio", () => {
    const c = career("A", { wins: 2 }, {
      titles: [{ kind: "driver", category: "F1", year: 2021, season_label: "PC", team: "Ferrari", to_verify: false }],
      discipline: { decisions: 4, time_penalties: 2, position_penalties: 0, warnings: 1, reprimands: 0, disqualifications: 0, licence_points_lost: 3, licence_balance: 5, licence_resets: 0 },
    });
    const t = careerTables(c);
    expect(t.map((x) => x.title)).toEqual(["Carriera di A", "Palmarès"]);
    expect(JSON.stringify(t)).not.toMatch(/patente|penalit/i);
    expect(t[1].rows[0]).toEqual(["2021 PC", "Campione piloti F1", "Ferrari"]);
    const cmp = compareTable(c, career("B", { wins: 1 }));
    expect(cmp.columns).toEqual(["Voce", "A", "B"]);
    expect(cmp.rows.find((r) => r[0] === "Vittorie (dal 2026)")).toEqual(["Vittorie (dal 2026)", "2 ●", "1"]);
  });
});
