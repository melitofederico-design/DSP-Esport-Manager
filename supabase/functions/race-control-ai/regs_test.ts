import { assertEquals } from "jsr:@std/assert@1";
import { compactPenaltyLine, keepChapters, regulationsForAi } from "./regs.ts";

Deno.test("tiene solo i capitoli richiesti", () => {
  const t = "Rev. 0\n\n1) ACCESSO\n1.1 a\n2) FUORI PISTA\n2.1 b\n3) IN PISTA\n3.1 c\n4) LAG\n4.1 d\n\nNOTA GENERALE: vale sempre.";
  assertEquals(keepChapters(t, [2, 3]), "Rev. 0\n\n2) FUORI PISTA\n2.1 b\n3) IN PISTA\n3.1 c\n\nNOTA GENERALE: vale sempre.");
});

Deno.test("voce della tabella senza descrizione ed esempio", () => {
  assertEquals(
    compactPenaltyLine("4.6 Sorpasso pericoloso (Generale F125 – 3.1). Sorpasso troppo aggressivo. Penalità: da 5 a 40 secondi. Esempio: contatto in frenata."),
    "4.6 Sorpasso pericoloso (Generale F125 – 3.1). Penalità: da 5 a 40 secondi.",
  );
  assertEquals(
    compactPenaltyLine("2.1 Reimposta (Generale F125 – 3.14). Rischio. Penalità: da 2 punti patente. Nota: se causa un incidente, squalifica."),
    "2.1 Reimposta (Generale F125 – 3.14). Penalità: da 2 punti patente. Nota: se causa un incidente, squalifica.",
  );
  const sc = "4.17 Tamponamento sotto SC (Generale F125 – 3.8). Ala verde → 5 s.";
  assertEquals(compactPenaltyLine(sc), sc);
  assertEquals(compactPenaltyLine("- Uscita di pista: 5–10 s."), "- Uscita di pista: 5–10 s.");
});

Deno.test("regolamenti sconosciuti restano interi", () => {
  const out = regulationsForAi([{ key: "altro", title: "Altro", content: "1) X\n1.1 y" }]);
  assertEquals(out, "### Altro\n1) X\n1.1 y");
});
