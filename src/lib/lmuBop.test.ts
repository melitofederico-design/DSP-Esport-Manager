import { describe, expect, it } from "vitest";
import { BOP_COLS, bopCell, bopChanges, bopCarFor, bopTrackFor, effect, suggestCars, type CarForm, type BopTrack } from "./lmuBop";

const t = (circuito: string, righe: BopTrack["righe"] = []): BopTrack => ({ circuito, varianti: "", gomme: [], righe });
describe("BoP di Le Mans Ultimate", () => {
  it("separa il valore dalla variazione", () => {
    expect(bopCell("1137 (+3)")).toEqual({ value: "1137", delta: 3 });
    expect(bopCell("85.5 (-0.5)")).toEqual({ value: "85.5", delta: -0.5 });
    expect(bopCell("-")).toEqual({ value: "-", delta: null });
    expect(bopCell("Upper & Lower")).toEqual({ value: "Upper & Lower", delta: null });
  });
  it("più peso penalizza, più potenza aiuta", () => {
    const [peso, potenza, fine] = BOP_COLS.HYPERCAR;
    expect([effect(peso, 3), effect(peso, -3), effect(potenza, 2), effect(fine, -50)]).toEqual(["down", "up", "up", "flat"]);
  });
  it("elenca solo le modifiche", () => {
    const c = bopChanges([t("Bahrain", [{ classe: "LMP3", marca: "Ligier", auto: "JS P325", valori: ["1076", "HDF", "On"] }, { classe: "HYPERCAR", marca: "Ferrari", auto: "499P", valori: ["1207 (+5)", "479"] }])]);
    expect(c.map((x) => [x.circuito, x.nome, x.col.label, x.value, x.delta])).toEqual([["Bahrain", "Ferrari 499P", "Peso minimo", "1207", 5]]);
  });
  it("trova il circuito dell'evento anche con un nome diverso", () => {
    const l = [t("Bahrain"), t("Le Mans"), t("Le Mans Mulsanne"), t("Indianapolis"), t("COTA")];
    expect(bopTrackFor(l, "Indianapolis Motor Speedway")?.circuito).toBe("Indianapolis");
    expect(bopTrackFor(l, "le mans mulsanne")?.circuito).toBe("Le Mans Mulsanne");
    expect(bopTrackFor(l, null)).toBeUndefined();
  });
  const rows = [["Peugeot", "9x8"], ["Peugeot", "9x8 Evo"], ["Aston Martin", "Valkyrie"], ["Mercedes", "AMG LMGT3"]].map(([marca, auto]) => ({ classe: "HYPERCAR", marca, auto, valori: [] }));
  it("riconosce le auto con i nomi del sito dei risultati", () => {
    expect(["Peugeot 9X8 EVO", "Peugeot 9X8", "Aston Martin Valkyrie AMR-LMH", "Mercedes-AMG GT3", "Sconosciuta"].map((n) => bopCarFor(rows, n)?.auto)).toEqual(["9x8 Evo", "9x8", "Valkyrie", "AMG LMGT3", undefined]);
  });
  const f = (nome: string, giro_ms: number | null, gare: number, scelta: number, vittorie: number | null): CarForm => ({ nome, giro_ms, versione: null, gare, scelta, vittorie, podi: null });
  it("con poche gare conta solo il giro", () => {
    const r = suggestCars(rows, [f("Peugeot 9X8", 100000, 1, 100, 100), f("Aston Martin Valkyrie", 99900, 1, 0, 0)]);
    expect(r.tips.map((t) => [t.nome, t.vittorie])).toEqual([["Aston Martin Valkyrie", null], ["Peugeot 9x8", null]]);
  });
  it("con abbastanza gare contano anche le vittorie, in rapporto a quanto l'auto viene scelta", () => {
    const r = suggestCars(rows, [f("Mercedes-AMG GT3", 100000, 80, 40, 20), f("Aston Martin Valkyrie", 100100, 80, 10, 25), f("Peugeot 9X8", 99900, 80, 0.5, 90)]);
    expect(r.tips.map((t) => t.nome)).toEqual(["Aston Martin Valkyrie", "Mercedes AMG LMGT3"]);
  });
  it("senza dati non consiglia niente", () => expect(suggestCars(rows, []).tips).toEqual([]));
});
