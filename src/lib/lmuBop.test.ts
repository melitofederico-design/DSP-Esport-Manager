import { describe, expect, it } from "vitest";
import { BOP_COLS, bopCell, bopChanges, bopTrackFor, effect, type BopTrack } from "./lmuBop";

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
});
