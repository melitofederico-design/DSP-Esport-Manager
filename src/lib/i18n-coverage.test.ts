import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { hasExact, hasTranslation, toEnglish } from "./i18n";
import { evaluate, type Health } from "./systemHealth";

// Il pulsante della lingua traduce i testi con il dizionario di i18n-en.ts: un testo nuovo senza traduzione
// resterebbe in italiano anche in inglese. Questo test legge tutti i testi dell'interfaccia dai sorgenti
// e fallisce se qualcuno non ha la traduzione (o non è tra quelli che restano in italiano apposta).
const require = createRequire(import.meta.url);
const { extract, looksItalian } = require("../../scripts/i18n/extract.cjs") as {
  extract: () => { text: string; file: string; line: number }[]; looksItalian: (s: string) => boolean;
};
// tradotto davvero: c'è la voce esatta, oppure un modello la traduce e il risultato non è più italiano
// (un modello corto come "Versione {0}" non basta per "Versione 7 pubblicata 7 per Windows")
const covered = (text: string) => {
  if (hasExact(text)) return true;
  const probe = text.replace(/\{\d+\}/g, "7");
  return hasTranslation(probe) && !looksItalian(toEnglish(probe));
};
const keep = new Set<string>(require("../../scripts/i18n/keep.json") as string[]);

describe("lingua inglese", () => {
  it("ogni testo dell'interfaccia ha la traduzione", () => {
    const missing = extract()
      .filter((t) => !keep.has(t.text) && !covered(t.text))
      .map((t) => `${t.file}:${t.line}  ${t.text}`);
    expect([...new Set(missing)]).toEqual([]);
  });
  it("i modelli con parti variabili traducono anche le parti", () => {
    expect(toEnglish("Cancellate 3 segnalazioni.")).toBe("Deleted 3 reports.");
    expect(toEnglish("Aggiornati 2 messaggi su Discord.")).toBe("Updated 2 messages on Discord.");
    expect(toEnglish("Aggiornato 1 messaggio su Discord.")).toBe("Updated 1 message on Discord.");
    expect(toEnglish("4 segnalazioni sono ancora da decidere oltre la scadenza; la più vecchia è scaduta ieri.")).toMatch(/^4 reports are still to be decided past the deadline; the oldest expired /);
    expect(toEnglish("2 cose da controllare")).toBe("2 things to check");
    expect(toEnglish("6 risposte negli ultimi 7 giorni, tutte da Groq · ultima adesso.")).toBe("6 answers in the last 7 days, all from Groq · last now.");
    expect(toEnglish("Ultima importazione 3 ore fa: ok")).toBe("Last import 3 hours ago: ok");
    expect(toEnglish("Squalifica · Annullata")).not.toContain("Squalifica");
  });
  it("Salute del sistema: i testi composti si traducono tutti", () => {
    const { makeData } = require("../../scripts/ui-check/mock-data.cjs") as { makeData: (w: string) => { RPC: Record<string, () => unknown> } };
    const h = makeData("staff").RPC.system_health() as Health;
    const left = evaluate(h).flatMap((i) => [i.title, i.text, i.advice ?? ""]).map((t) => toEnglish(t)).filter((t) => looksItalian(t));
    expect(left).toEqual([]);
  });
});
