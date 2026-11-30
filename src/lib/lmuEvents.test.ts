import { describe, expect, it } from "vitest";
import { addDays, classColor, endOf, gcalEventUrl, gcalOnline, list, phaseOf } from "./lmuEvents";

describe("date degli special event", () => {
  it("senza giorno di gara l'evento finisce la domenica della sua settimana", () => {
    expect(endOf({ week_start: "2026-11-30" })).toBe("2026-12-06"); // lunedì -> domenica
    expect(endOf({ week_start: "2026-12-03" })).toBe("2026-12-06"); // giovedì -> domenica
    expect(endOf({ week_start: "2026-12-06" })).toBe("2026-12-06"); // già domenica
  });
  it("con il giorno di gara finisce quel giorno", () => {
    expect(endOf({ week_start: "2026-11-30", race_day: "2026-12-05" })).toBe("2026-12-05");
  });
  it("addDays attraversa mesi e anni", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("phaseOf", () => {
  const ev = { status: "scheduled", week_start: "2026-11-30" };
  it("prossimo, in corso, passato", () => {
    expect(phaseOf(ev, "2026-11-29")).toBe("next");
    expect(phaseOf(ev, "2026-11-30")).toBe("live");
    expect(phaseOf(ev, "2026-12-06")).toBe("live");
    expect(phaseOf(ev, "2026-12-07")).toBe("past");
  });
  it("un evento chiuso o annullato è passato anche se la data non è arrivata", () => {
    expect(phaseOf({ ...ev, status: "completed" }, "2026-11-01")).toBe("past");
    expect(phaseOf({ ...ev, status: "cancelled" }, "2026-11-01")).toBe("past");
  });
});

describe("link a Google Calendar", () => {
  it("special event: giorni interi, fine esclusiva (il giorno dopo)", () => {
    const u = new URL(gcalEventUrl({ name: "Bathurst 12h", track: "Mount Panorama", week_start: "2026-11-30", race_day: "2026-12-05", duration_hours: 12, classes: ["Hypercar", "LMGT3"] }));
    expect(u.searchParams.get("dates")).toBe("20261205/20261206");
    expect(u.searchParams.get("text")).toBe("Bathurst 12h – Mount Panorama (Le Mans Ultimate)");
    expect(u.searchParams.get("details")).toContain("Durata: 12 ore.");
    expect(u.searchParams.get("details")).toContain("Classi: Hypercar, LMGT3.");
    expect(u.searchParams.get("location")).toBe("Mount Panorama");
  });
  it("special event senza giorno di gara: tutta la settimana", () => {
    const u = new URL(gcalEventUrl({ name: "X", week_start: "2026-11-30" }));
    expect(u.searchParams.get("dates")).toBe("20261130/20261207");
  });
  it("gara online: orario esatto in UTC, durata predefinita 60 minuti", () => {
    const u = new URL(gcalOnline({ name: "Daily", tier: "Bronze", starts_at: "2026-11-29T20:15:00Z" }));
    expect(u.searchParams.get("dates")).toBe("20261129T201500Z/20261129T211500Z");
    const u2 = new URL(gcalOnline({ name: "Daily", tier: "Silver", starts_at: "2026-11-29T20:15:00Z", duration_min: 30 }));
    expect(u2.searchParams.get("dates")).toBe("20261129T201500Z/20261129T204500Z");
  });
});

describe("varie", () => {
  it("list divide per virgola e toglie i vuoti", () => {
    expect(list(" Hypercar, LMGT3 ,, ")).toEqual(["Hypercar", "LMGT3"]);
  });
  it("classColor riconosce le classi", () => {
    expect(classColor("Hypercar")).toBe("#d81e2a");
    expect(classColor("LMGT3")).toBe(classColor("GTE"));
    expect(classColor(null)).toBe("#5b6170");
  });
});
