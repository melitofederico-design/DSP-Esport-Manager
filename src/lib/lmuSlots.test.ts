import { describe, expect, it } from "vitest";
import { slotsSummary } from "./lmuSlots";

describe("slotsSummary", () => {
  it("stessi orari ogni giorno: una riga sola", () => {
    const s = ["Ven 04:00", "Ven 10:00", "Sab 04:00", "Sab 10:00", "Dom 04:00", "Dom 10:00"];
    expect(slotsSummary(s)).toBe("Ven, Sab, Dom · 04:00 10:00");
  });
  it("orari diversi: un gruppo per giorno", () => {
    expect(slotsSummary(["Ven 04:00", "Sab 10:00", "Sab 14:00"])).toBe("Ven 04:00 · Sab 10:00 14:00");
  });
  it("vuoto o scritto a mano in altro formato", () => {
    expect(slotsSummary([])).toBe("");
    expect(slotsSummary(null)).toBe("");
    expect(slotsSummary(["Sabato sera"])).toBe("Sabato sera");
  });
});
