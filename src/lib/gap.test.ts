import { describe, expect, it } from "vitest";
import { parseGap } from "./gap";

describe("parseGap", () => {
  it("il tempo totale sulla prima riga è il vincitore", () => {
    expect(parseGap("45:33,511", true)).toEqual({ status: "classified", gapMs: 0, lapsBehind: 0, winner: true });
  });
  it("legge i distacchi in secondi e in minuti", () => {
    expect(parseGap("+6,348", false)?.gapMs).toBe(6348);
    expect(parseGap("+6.348", false)?.gapMs).toBe(6348);
    expect(parseGap("+1:05,868", false)?.gapMs).toBe(65868);
  });
  it("legge i tempi oltre l'ora (ore:minuti:secondi)", () => {
    expect(parseGap("1:02:33,511", true)?.winner).toBe(true);
    expect(parseGap("+1:00:05,868", false)?.gapMs).toBe(3605868);
    expect(parseGap("1:02:33,511", false)?.gapMs).toBe(3753511);
  });
  it("non confonde minuti:secondi con ore", () => {
    expect(parseGap("+1:05,868", false)?.gapMs).toBe(65868);
    expect(parseGap("+12:05.8", false)?.gapMs).toBe(725800);
  });
  it("accetta le scritte italiane della schermata del gioco", () => {
    expect(parseGap("RIT", false)?.status).toBe("dnf");
    expect(parseGap("SQ", false)?.status).toBe("dsq");
    expect(parseGap("NP", false)?.status).toBe("dnp");
    expect(parseGap("+1 giro", false)?.lapsBehind).toBe(1);
    expect(parseGap("+2 giri", false)?.lapsBehind).toBe(2);
  });
  it("completa i millesimi mancanti", () => {
    expect(parseGap("+6,3", false)?.gapMs).toBe(6300);
    expect(parseGap("+6,34", false)?.gapMs).toBe(6340);
  });
  it("legge i giri di distacco", () => {
    expect(parseGap("+1 Lap", false)).toEqual({ status: "classified", gapMs: null, lapsBehind: 1, winner: false });
    expect(parseGap("+2 LAPS", false)?.lapsBehind).toBe(2);
  });
  it("riconosce DNF, DNP e DSQ anche in minuscolo e con spazi", () => {
    expect(parseGap(" dnf ", false)?.status).toBe("dnf");
    expect(parseGap("DNP", false)?.status).toBe("dnp");
    expect(parseGap("DSQ", true)?.status).toBe("dsq");
  });
  it("'+/-' è il vincitore solo sulla prima riga", () => {
    expect(parseGap("+/-", true)?.winner).toBe(true);
    expect(parseGap("+/-", false)).toBeNull();
  });
  it("un tempo senza segno dopo la prima riga è un distacco", () => {
    expect(parseGap("6,348", false)).toEqual({ status: "classified", gapMs: 6348, lapsBehind: 0, winner: false });
  });
  it("restituisce null per testo vuoto o non riconosciuto", () => {
    expect(parseGap("", false)).toBeNull();
    expect(parseGap("   ", true)).toBeNull();
    expect(parseGap("abc", false)).toBeNull();
    expect(parseGap("+abc", false)).toBeNull();
  });
});
