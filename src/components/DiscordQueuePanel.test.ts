import { describe, expect, it } from "vitest";
import { realName } from "./DiscordQueuePanel";

describe("realName (nome e cognome dal nome Discord)", () => {
  it("riconosce nome e cognome", () => {
    expect(realName("Jacopo Calabrò")).toBe("Jacopo Calabrò");
    expect(realName(" Luca  Cuminetti ")).toBe("Luca Cuminetti");
  });
  it("scarta i nickname", () => {
    for (const n of ["DSP Lucche", "dirko in pigiama", "GARLA_92", "Massimetor X", "Ghost_beach46", "Seba", "TST Senna"]) expect(realName(n)).toBeNull();
  });
});
