import { describe, expect, it } from "vitest";
import { calcStints, DEFAULTS, fmtHms, fmtLap, parseLap, type StintParams } from "./stintCalc";

const p = (over: Partial<StintParams>): StintParams => ({ ...DEFAULTS, ...over });

describe("calcStints", () => {
  it("chiede i dati mancanti invece di calcolare", () => {
    const r = calcStints(p({ raceMin: 0 }));
    expect(r.stints).toHaveLength(0);
    expect(r.warnings).toHaveLength(1);
  });

  it("avvisa se il serbatoio non basta per un giro", () => {
    const r = calcStints(p({ capacity: 3, perLap: 3.5 }));
    expect(r.stints).toHaveLength(0);
    expect(r.warnings[0]).toMatch(/serbatoio/);
  });

  it("gara corta: un solo stint, nessuna sosta", () => {
    // 30 min, giro da 120 s → 15 giri; serbatoio da 25 giri
    const r = calcStints(p({ raceMin: 30, lapSec: 120, perLap: 2, capacity: 52, reserveLaps: 1 }));
    expect(r.stops).toBe(0);
    expect(r.totalLaps).toBe(15);
    expect(r.stints[0].pitSec).toBe(0);
    expect(r.totalFuel).toBe(30);
  });

  it("i giri per stint rispettano carburante e riserva", () => {
    // 90 L / 3.5 = 25 giri, meno 1 di riserva = 24
    const r = calcStints(p({}));
    expect(r.maxLapsPerStint).toBe(24);
    for (const s of r.stints) expect(s.laps).toBeLessThanOrEqual(24);
  });

  it("rispetta la durata massima dello stint", () => {
    const r = calcStints(p({ maxStintMin: 30 })); // 1800 / 210 = 8 giri
    expect(r.maxLapsPerStint).toBe(8);
    for (const s of r.stints) expect(s.driveSec).toBeLessThanOrEqual(1800);
  });

  it("con stint uguali la differenza di giri è al massimo 1 e il totale non cambia", () => {
    const unequal = calcStints(p({ equal: false }));
    const equal = calcStints(p({ equal: true }));
    expect(equal.totalLaps).toBe(unequal.totalLaps);
    expect(equal.stops).toBe(unequal.stops);
    const laps = equal.stints.map((s) => s.laps);
    expect(Math.max(...laps) - Math.min(...laps)).toBeLessThanOrEqual(1);
  });

  it("i tempi degli stint sono consecutivi, soste comprese", () => {
    const r = calcStints(p({}));
    for (let i = 1; i < r.stints.length; i++) {
      const prev = r.stints[i - 1];
      expect(r.stints[i].startSec).toBe(prev.endSec + prev.pitSec);
    }
    expect(r.stints[r.stints.length - 1].pitSec).toBe(0);
    expect(r.pitTotalSec).toBe(r.stints.reduce((a, s) => a + s.pitSec, 0));
  });

  it("aggiunge il tempo del cambio gomme ogni N soste", () => {
    const r = calcStints(p({ equal: false, tyresEvery: 2, pitLossSec: 20, stopSec: 30, tyreExtraSec: 15 }));
    expect(r.stints[0].pitSec).toBe(50); // sosta 1: niente gomme
    expect(r.stints[1].pitSec).toBe(65); // sosta 2: gomme
  });

  it("alterna i piloti e accetta le correzioni a mano", () => {
    const r = calcStints(p({ drivers: ["A", "B"], assign: { "3": "C" } }));
    expect(r.stints.slice(0, 4).map((s) => s.driver)).toEqual(["A", "B", "C", "B"]);
    expect(r.perDriver.find((d) => d.driver === "C")?.stints).toBe(1);
  });

  it("senza piloti mostra un trattino", () => {
    expect(calcStints(p({})).stints[0].driver).toBe("—");
  });

  it("avvisa se un pilota supera il tempo massimo di guida", () => {
    const r = calcStints(p({ drivers: ["A", "B"], maxDriveMin: 60 })); // 6 ore in due
    expect(r.perDriver.every((d) => d.over)).toBe(true);
    expect(r.warnings.filter((w) => w.includes("massimo consentito"))).toHaveLength(2);
  });

  it("la gara copre tutta la durata prevista", () => {
    const r = calcStints(p({}));
    const driveTotal = r.stints.reduce((a, s) => a + s.driveSec, 0);
    expect(driveTotal + r.pitTotalSec).toBeGreaterThanOrEqual(360 * 60);
  });
});

describe("formati dei tempi", () => {
  it("fmtHms mostra le ore solo se servono", () => {
    expect(fmtHms(65)).toBe("1:05");
    expect(fmtHms(3725)).toBe("1:02:05");
  });
  it("parseLap accetta minuti:secondi, secondi e la virgola", () => {
    expect(parseLap("3:30.5")).toBe(210.5);
    expect(parseLap("3:30,5")).toBe(210.5);
    expect(parseLap("210")).toBe(210);
    expect(parseLap(" ")).toBe(0);
  });
  it("fmtLap è l'inverso di parseLap", () => {
    expect(fmtLap(210.5)).toBe("3:30.5");
    expect(fmtLap(65)).toBe("1:05.0");
    expect(parseLap(fmtLap(98.3))).toBeCloseTo(98.3);
  });
});
