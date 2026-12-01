import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING, roundMax, titleFight } from "./titleFight";

const R = (n: number, sprint = false) => ({ round: n, title: `R${n}`, hasSprint: sprint });
const S = (pts: number[]) => pts.map((p, i) => ({ id: `d${i + 1}`, name: `P${i + 1}`, points: p }));

describe("titleFight (lotta per il titolo)", () => {
  it("punti massimi per round: gara 25 + pole 1 + giro veloce 1, sprint 8", () => {
    expect(roundMax(DEFAULT_SCORING, false)).toBe(27);
    expect(roundMax(DEFAULT_SCORING, true)).toBe(35);
  });

  it("chi è ancora in corsa e chi è fuori", () => {
    const f = titleFight(S([100, 80, 60, 46, 45]), [R(9), R(10)])!;   // 54 punti in palio
    expect(f.maxLeft).toBe(54);
    expect(f.contenders.map((c) => c.name)).toEqual(["P2", "P3", "P4"]);
    expect(f.contenders.find((c) => c.name === "P4")!.onlyTie).toBe(true);   // 46 + 54 = 100: solo a pari punti
    expect(f.eliminated).toBe(1);
    expect(f.decided).toBe(false);
  });

  it("titolo già assegnato", () => {
    const f = titleFight(S([150, 90]), [R(10)])!;
    expect(f.decided).toBe(true);
    expect(f.next).toBeNull();
  });

  it("al prossimo round: vantaggio da prendere e possibilità di chiudere", () => {
    // 2 round (27 + 27): dopo il prossimo restano 27 punti. P2 a -20: per escluderlo il primo deve prendergli 27 - 20 + 1 = 8 punti
    const f = titleFight(S([120, 100, 70]), [R(9), R(10)])!;
    expect(f.next!.needs[0]).toEqual({ id: "d2", name: "P2", margin: 8 });
    expect(f.next!.needs[1]).toEqual({ id: "d3", name: "P3", margin: 70 + 27 - 120 + 1 });   // P3 (-50) deve prendere 23 punti al primo per restare in corsa
    expect(f.next!.canClinch).toBe(true);
    // esempi solo gara: se il primo vince (25) basta che P2 arrivi 2° (18): 25 - 18 = 7 < 8 -> 3° (15): 10 >= 8
    const lines = f.next!.examples!.lines;
    expect(lines[0]).toEqual({ leaderPos: 1, rivalWorst: 3 });
    expect(lines[1]).toEqual({ leaderPos: 2, rivalWorst: 5 });     // 18 - 12 = 6 < 8 -> 5° (10): 8
    expect(lines[2]).toEqual({ leaderPos: 3, rivalWorst: 7 });     // 15 - 8 = 7 < 8 -> 7° (6): 9
    expect(lines[lines.length - 1]).toEqual({ leaderPos: 6, rivalWorst: 11 }); // 6° (8 punti) basta solo con il rivale fuori dai punti
    expect(lines).toHaveLength(6);                                  // dal 7° in giù il primo non chiude con la sola gara
  });

  it("non si chiude al prossimo round se serve più di quanto è in palio", () => {
    const f = titleFight(S([100, 95]), [R(8), R(9), R(10)])!;
    expect(f.next!.canClinch).toBe(false);
    expect(f.next!.examples).toBeNull();
    expect(f.next!.needs[0].margin).toBe(95 + 54 - 100 + 1);
  });

  it("ultima gara: il rivale deve fare più punti del distacco", () => {
    const f = titleFight(S([100, 90]), [R(10, true)])!;   // 35 in palio
    expect(f.next!.needs[0].margin).toBe(-9);   // al primo basta non perdere più di 9 punti
    expect(f.next!.canClinch).toBe(true);
    expect(f.next!.examples!.lines[0]).toEqual({ leaderPos: 1, rivalWorst: 2 });   // primo vince: campione comunque
  });

  it("stagione finita a pari punti: nessun round, il rivale resta solo a pari punti", () => {
    const f = titleFight(S([150, 150, 120]), [])!;
    expect(f.roundsLeft).toBe(0);
    expect(f.contenders).toHaveLength(1);
    expect(f.contenders[0].onlyTie).toBe(true);
    expect(f.next).toBeNull();
  });
});
