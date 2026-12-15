import { describe, expect, it } from "vitest";
import { aiScreenToResult, aiToRow, applyAiAwards, applyAiRows, needsAiCheck, winnerTooShort } from "./aiCheck";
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

describe("scuderia nella riga compatta dell'IA", () => {
  it("l'ottavo valore è la scuderia; le righe di 7 valori restano valide", () => {
    expect(aiToRow([1, "Pilota A", 1, 2, "1:20,495", "42:34,350", 25, "Ferrari"])).toMatchObject({ pos: 1, team: "Ferrari", grid: "1", pit: "2", points: "25" });
    expect(aiToRow([2, "Pilota B", 5, 1, "1:20,718", "+0,511", 18])).toMatchObject({ pos: 2, team: "", grid: "5" });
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

describe("risposta compatta e quando serve l'IA", () => {
  it("legge le righe compatte [pos, pilota, griglia, soste, migliore, tempo, punti]", () => {
    expect(aiToRow([6, "PilotaC", 14, 2, "1:21,062", "+14,199", 8])).toMatchObject({ pos: 6, driver: "PilotaC", grid: "14", pit: "2", best: "1:21,062", gap: "+14,199", points: "8" });
    expect(applyAiRows([row({ pos: 1, driver: "A", grid: "", pit: "2", best: "1:20,000", gap: "40:00,000", points: "25" })], [[1, "A", 1, 2, "1:20,000", "40:00,000", 25]], "Groq").rows[0].grid).toBe("1");
  });
  it("lettura completa: niente IA; dubbi: IA con i motivi", async () => {
    const { needsAiCheck } = await import("./aiCheck");
    const ok = [
      row({ pos: 1, driver: "PilotaA", grid: "1", pit: "2", best: "1:20,000", gap: "40:00,000", points: "25" }),
      row({ pos: 2, driver: "PilotaB", grid: "2", pit: "1", best: "1:20,500", gap: "", penalty: "+3 Sec", points: "18" }),
      row({ pos: 3, driver: "PilotaC", grid: "3", pit: "0", best: "", gap: "DNF", points: "0" }),
    ];
    expect(needsAiCheck(ok, 3)).toEqual([]);
    expect(needsAiCheck(ok, 4)).toEqual(["righe non lette"]);
    expect(needsAiCheck([{ ...ok[0] }, { ...ok[1], grid: "" }, ok[2]], 3)).toEqual(["2: numeri"]);
    expect(needsAiCheck([ok[0], { ...ok[1], gap: "+9,000", penalty: "" }, { ...ok[2], gap: "+5,000", best: "1:21,000" }], 3)).toEqual(["distacchi fuori ordine"]);
  });
});

describe("aiScreenToResult (schermata intera letta dall'IA, prima lettura su Android)", () => {
  it("classifica della gara: righe, categoria, GP e tipo dal titolo", () => {
    const r = aiScreenToResult({ type: "race", title: "FORMULA 2 GRAN PREMIO D'AUSTRALIA - GARA", rows: [
      [2, "Beta", 3, 1, "1:21,000", "+0,511", 18], [1, "Alfa", 1, 1, "1:20,495", "42:34,350", 25], [3, "Gamma", 2, 2, "1:21,100", "x1 (+3 sec.)", 15],
    ] }, "Groq")!;
    expect(r.kind).toBe("race");
    expect(r.series).toBe("F2");
    expect(r.gp).toBe("AUS");
    expect(r.rows.map((x) => [x.pos, x.driver, x.grid, x.gap, x.penalty])).toEqual([[1, "Alfa", "1", "42:34,350", ""], [2, "Beta", "3", "+0,511", ""], [3, "Gamma", "2", "", "+3 Sec"]]);
    expect(r.notes).toEqual([]);
  });
  it("caselle illeggibili: avviso con le posizioni", () => {
    const r = aiScreenToResult({ type: "race", title: "", rows: [[1, "Alfa", null, 1, "1:20,495", "42:34,350", 25]] }, "Groq")!;
    expect(r.notes?.[0]).toBe("Letto dall'IA (Groq), da controllare: 1: numeri.");
  });
  it("sprint dal titolo", () => {
    expect(aiScreenToResult({ type: "race", title: "GRAN PREMIO DEL GIAPPONE - SPRINT", rows: [[1, "Alfa", 1, 0, "1:30,000", "20:00,000", 8]] }, "G")?.kind).toBe("sprint");
  });
  it("qualifiche: la pole solo se la prima riga è la 1ª posizione", () => {
    expect(aiScreenToResult({ type: "qualifying", title: "", pole: [1, "Alfa", "1:19,876"] }, "G")?.pole).toEqual({ name: "Alfa", time: "1:19,876" });
    expect(aiScreenToResult({ type: "qualifying", title: "", pole: [5, "Eco", "1:20,000"] }, "G")?.pole).toBeNull();
  });
  it("premi di fine gara", () => {
    const r = aiScreenToResult({ type: "awards", winner: "Alfa", fastest: "Zeta", dotd: "Beta" }, "G")!;
    expect(r.kind).toBe("awards");
    expect(r.awards).toEqual({ winner: ["Alfa"], fastest: ["Zeta"], dotd: ["Beta"] });
    expect(r.driverOfTheRace).toBe("Beta");
  });
  it("altro o risposta vuota: null (si legge sul dispositivo)", () => {
    expect(aiScreenToResult({ type: "other" }, "G")).toBeNull();
    expect(aiScreenToResult({ type: "race", rows: [] }, "G")).toBeNull();
    expect(aiScreenToResult({ type: "awards", winner: "", dotd: "" }, "G")).toBeNull();
  });
});

describe("griglia ripetuta e tempo del vincitore (lettura dal telefono, Suzuka 14/12/2026)", () => {
  const row = (pos: number, grid: string, gap: string, best = "1:31,000") =>
    ({ pos, driver: `Pilota${pos}`, wildCard: false, team: "", grid, pit: "2", penalty: "", gap, points: "", bonus: "", best });
  it("chiama l'IA per una griglia ripetuta o un vincitore in meno di 10 minuti", () => {
    expect(needsAiCheck([row(1, "1", "4:14,475"), row(2, "4", "+8,925")], 2)).toEqual(["tempo del vincitore troppo breve"]);
    expect(needsAiCheck([row(12, "1", "+1:03,013"), row(16, "1", "DNF"), row(17, "19", "DNF")], 3)).toEqual(["griglia ripetuta (1)"]);
    expect(winnerTooShort("44:14,475")).toBe(false);
    expect(winnerTooShort("1:02:14,475")).toBe(false);
  });
  it("prende dall'IA la griglia ripetuta e il tempo del vincitore troppo breve", () => {
    const { rows } = applyAiRows(
      [row(1, "1", "4:14,475"), row(12, "1", "+1:03,013"), row(16, "1", "DNF")],
      [[1, "Pilota1", 1, 2, "1:30,430", "44:14,475", null], [12, "Pilota12", 15, 3, "1:31,307", "+1:03,013", null], [16, "Pilota16", 11, 2, "1:31,308", "RIT", null]],
      "Groq");
    expect(rows.map((r) => r.grid)).toEqual(["1", "15", "11"]);
    expect(rows[0].gap).toBe("44:14,475");
  });
  it("non tocca la griglia se il numero dell'IA è già di un altro pilota", () => {
    const { rows } = applyAiRows([row(2, "4", "+1,000"), row(3, "4", "+2,000"), row(4, "6", "+3,000")],
      [[2, "Pilota2", 4, 2, "", "+1,000", null], [3, "Pilota3", 6, 2, "", "+2,000", null]], "Groq");
    expect(rows.map((r) => r.grid)).toEqual(["4", "4", "6"]);
  });
});
