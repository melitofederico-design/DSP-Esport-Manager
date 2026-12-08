import { describe, expect, it } from "vitest";
import { aiToRow, applyAiAwards, applyAiRows } from "./aiCheck";
import type { OcrRow } from "./ocr";

const row = (o: Partial<OcrRow>): OcrRow => ({ driver: "", wildCard: false, team: "", grid: "", pit: "", penalty: "", gap: "", points: "", bonus: "", ...o });

describe("aiToRow", () => {
  it("porta la riga dell'IA nella forma dell'OCR", () => {
    expect(aiToRow({ pos: 1, driver: "Pilota A", grid: 1, pits: 2, best: "1:20,495", time: "42:34,350", points: 25 }))
      .toMatchObject({ pos: 1, driver: "Pilota A", grid: "1", pit: "2", best: "1:20,495", gap: "42:34,350", points: "25", penalty: "" });
    expect(aiToRow({ pos: 5, time: "x1 (+3 sec.)" })).toMatchObject({ gap: "", penalty: "+3 Sec" });
    expect(aiToRow({ pos: 14, time: "+1 giro" })!.gap).toBe("+1 Lap");
    expect(aiToRow({ pos: 15, time: "RIT", grid: null })).toMatchObject({ gap: "DNF", grid: "" });
    expect(aiToRow({ pos: "x" })).toBeNull();
  });
});

describe("applyAiRows", () => {
  const ocr = [
    row({ pos: 4, driver: "PilotaA", grid: "10", pit: "2", best: "1:21,075", gap: "+3,460", points: "12" }),
    row({ pos: 5, driver: "PilotaB", grid: "", pit: "2", best: "1:20,652", gap: "+4,098", points: "10" }),
    row({ pos: 6, driver: "Pil0taC", grid: "14", pit: "2", best: "1:21,062", gap: "+19,199", points: "8" }),
    row({ pos: 7, driver: "PilotaD", grid: "15", pit: "2", best: "1:21,815", gap: "+18,768", points: "6" }),
  ];
  const ai = [
    { pos: 4, driver: "PilotaA", grid: 10, pits: 2, best: "1:21,075", time: "+3,460", points: 12 },
    { pos: 5, driver: "PilotaB", grid: 3, pits: 2, best: "1:20,652", time: "+4,098", points: 10 },
    { pos: 6, driver: "PilotaC", grid: 14, pits: 2, best: "1:21,062", time: "+14,199", points: 8 },
    { pos: 7, driver: "PilotaD", grid: 15, pits: 1, best: "1:21,815", time: "x3 (+9 sec.)", points: 6 },
    { pos: 8, driver: "PilotaE", grid: 9, pits: 1, best: "1:22,508", time: "+19,096", points: 4 },
  ];
  const m = applyAiRows(ocr, ai, "Groq");
  it("completa le caselle che l'OCR non legge", () => {
    expect(m.rows[1].grid).toBe("3");
    expect(m.notes.some((n) => n.startsWith("Completato con l'IA (Groq)") && n.includes("5 griglia") && n.includes("7 penalità"))).toBe(true);
  });
  it("distacco diverso: tiene quello in ordine con i vicini e avvisa", () => {
    expect(m.rows[2].gap).toBe("+14,199");
    expect(m.notes.some((n) => n.includes("Posizione 6, distacco") && n.includes("fuori ordine"))).toBe(true);
  });
  it("valori diversi ma entrambi possibili: resta l'OCR, con avviso", () => {
    expect(m.rows[3].pit).toBe("2");
    expect(m.notes).toContain('Posizione 7, soste: OCR "2", IA "1". Controlla sul PNG.');
  });
  it("nome dell'IA come secondo nome e righe lette solo dall'IA", () => {
    expect(m.rows[2].driverAlt).toBe("PilotaC");
    expect(m.rows.map((r) => r.pos)).toEqual([4, 5, 6, 7, 8]);
    expect(m.notes.some((n) => n.startsWith("Righe lette solo dall'IA (Groq), posizioni 8"))).toBe(true);
  });
  it("risposta vuota: niente cambia", () => {
    expect(applyAiRows(ocr, [], "Groq")).toEqual({ rows: ocr, notes: [] });
  });
});

describe("applyAiAwards", () => {
  it("mette il nome dell'IA per primo", () => {
    expect(applyAiAwards({ winner: ["od A"], fastest: [], dotd: ["4 B ag", "SCUDERIA"] }, { winner: "A", dotd: "B" }))
      .toEqual({ winner: ["A", "od A"], fastest: [], dotd: ["B", "4 B ag", "SCUDERIA"] });
  });
});
