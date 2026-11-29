import { describe, expect, it, vi } from "vitest";

// twitch.ts importa il client Supabase, che nei test non serve (e cerca window/localStorage)
vi.mock("./supabase", () => ({ supabase: {}, isTauri: false }));

import { textOn } from "./color";
import { buildSessionOptions, NEW_PREFIX, parseNewSession, sessionIdFor } from "./sessionOptions";
import { fillTitle } from "./twitch";

describe("textOn", () => {
  it("testo scuro su sfondo chiaro, chiaro su sfondo scuro", () => {
    expect(textOn("#ffffff")).toBe("#111317");
    expect(textOn("#FFD700")).toBe("#111317");
    expect(textOn("#000000")).toBe("#ffffff");
    expect(textOn("1e41ff")).toBe("#ffffff");
  });
  it("nessun colore se lo sfondo non è valido", () => {
    expect(textOn(null)).toBeUndefined();
    expect(textOn("")).toBeUndefined();
    expect(textOn("#fff")).toBeUndefined();
    expect(textOn("rosso")).toBeUndefined();
  });
});

describe("sessionOptions", () => {
  const events = [
    { id: "e2", round_number: 2, title: "Imola", starts_on: "2026-04-10", has_sprint: false },
    { id: "e1", round_number: 1, title: "Bahrain", starts_on: "2026-03-01", has_sprint: true },
  ];
  const sessions = [{ id: "s1", event_id: "e1", kind: "race" }];

  it("usa la sessione esistente o un id da creare", () => {
    expect(sessionIdFor(sessions, "e1", "race")).toBe("s1");
    expect(sessionIdFor(sessions, "e1", "sprint")).toBe(`${NEW_PREFIX}e1:sprint`);
  });

  it("elenca le gare in ordine di data, con la Sprint prima della gara", () => {
    expect(buildSessionOptions(events, sessions)).toEqual([
      { id: "new:e1:sprint", label: "R1 · Bahrain · Sprint" },
      { id: "s1", label: "R1 · Bahrain · Gara" },
      { id: "new:e2:race", label: "R2 · Imola · Gara" },
    ]);
  });

  it("mostra la Sprint anche se il weekend non la prevede ma esiste già una sessione", () => {
    const opts = buildSessionOptions([events[0]], [{ id: "s9", event_id: "e2", kind: "sprint" }]);
    expect(opts.map((o) => o.id)).toEqual(["s9", "new:e2:race"]);
  });

  it("parseNewSession legge solo gli id da creare validi", () => {
    expect(parseNewSession("new:e1:sprint")).toEqual({ eventId: "e1", kind: "sprint" });
    expect(parseNewSession("s1")).toBeNull();
    expect(parseNewSession("new:e1:qualifica")).toBeNull();
    expect(parseNewSession("new::race")).toBeNull();
  });
});

describe("fillTitle (titolo della diretta Twitch)", () => {
  it("sostituisce i segnaposto e formatta la data", () => {
    const t = fillTitle("{campionato} {categoria} R{round} – {gp} ({data})", {
      campionato: "DSP F1", categoria: "F2", round_number: 3, gp: "Monza", starts_on: "2026-09-06",
    });
    expect(t).toBe("DSP F1 F2 R3 – Monza (06/09/2026)");
  });
  it("toglie gli spazi doppi dei campi vuoti", () => {
    expect(fillTitle("{campionato}  {categoria} {gp}", { gp: "Spa" })).toBe("Spa");
  });
  it("non supera i 140 caratteri (limite di Twitch)", () => {
    expect(fillTitle("x".repeat(200), {})).toHaveLength(140);
  });
});
