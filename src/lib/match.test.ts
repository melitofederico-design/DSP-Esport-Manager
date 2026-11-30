import { describe, expect, it } from "vitest";
import { bestMatch, norm, similarity } from "./match";

describe("norm", () => {
  it("porta in minuscolo e tiene solo le lettere", () => {
    expect(norm("DSP_Ricky-RDV")).toBe("dsprickyrdv");
  });
  it("tratta come uguali le cifre che l'OCR confonde con le lettere", () => {
    expect(norm("R0SS1")).toBe(norm("Rossi"));
    expect(norm("|ce")).toBe("ice");
    expect(norm("5ainz")).toBe("sainz");
  });
});

describe("similarity", () => {
  it("vale 1 per lo stesso nome", () => {
    expect(similarity("CarloOriglia", "CARLOORIGLIA")).toBe(1);
  });
  it("vale 0 se uno dei due è vuoto o senza lettere", () => {
    expect(similarity("", "Rossi")).toBe(0);
    expect(similarity("---", "Rossi")).toBe(0);
  });
  it("riconosce un nome con un suffisso in più (almeno 0.9)", () => {
    expect(similarity("CARLOORIGLIA95", "CarloOriglia")).toBeGreaterThanOrEqual(0.9);
    expect(similarity("RICKYRDV", "DSP_RickyRDV")).toBeGreaterThanOrEqual(0.9);
  });
  it("non applica la regola del suffisso ai nomi corti", () => {
    expect(similarity("Max", "Maxi")).toBeCloseTo(0.75);
  });
  it("dà un punteggio basso a nomi diversi", () => {
    expect(similarity("Verstappen", "Hamilton")).toBeLessThan(0.4);
  });
});

describe("bestMatch", () => {
  const cands = [
    { text: "CarloOriglia", value: "d1" },
    { text: "Carlo Origlia 95", value: "d1" }, // stesso pilota con un altro nome: conta una volta sola
    { text: "RickyRDV", value: "d2" },
    { text: "Rossi", value: "d3" },
  ];

  it("sceglie il pilota più simile", () => {
    const r = bestMatch("CARL0ORIGLIA", cands);
    expect(r.value).toBe("d1");
    expect(r.score).toBe(1);
  });
  it("il secondo punteggio è quello di un pilota diverso, non di un alias dello stesso", () => {
    const r = bestMatch("CarloOriglia", cands);
    expect(r.second).toBeLessThan(0.5);
  });
  it("senza candidati non sceglie nessuno", () => {
    expect(bestMatch("Rossi", [])).toEqual({ value: null, score: 0, second: 0 });
  });
});
