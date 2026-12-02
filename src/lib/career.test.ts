import { describe, expect, it } from "vitest";
import { BOARDS, leaderboard, minutesText, pct, seasonText, type CareerRow } from "./career";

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
