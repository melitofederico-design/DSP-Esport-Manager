import { describe, expect, it } from "vitest";
import { DEFAULT_TEXTS, discordPieces } from "./availabilityTexts";
import bot from "../../supabase/functions/discord-bot/logic.ts?raw";

describe("testi del messaggio delle indisponibilità", () => {
  it("i testi predefiniti dell'app sono quelli del bot", () => {
    for (const v of Object.values(DEFAULT_TEXTS)) {
      for (const part of v.split("\n")) expect(bot).toContain(part);
    }
  });
  it("anteprima: grassetto e corsivo", () => {
    expect(discordPieces("**Ciao** a _tutti_!")).toEqual([{ t: "Ciao", b: true }, { t: " a " }, { t: "tutti", i: true }, { t: "!" }]);
  });
});
