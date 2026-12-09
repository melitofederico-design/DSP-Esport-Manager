import { describe, expect, it } from "vitest";
import { absenceTexts, availabilityStatus, findAbsent } from "./absences";
import { emptyLine } from "./resultImport";

const line = (driver_id: string) => ({ ...emptyLine(), driver_id, gap_text: "+1,000" });
const entry = (driver_id: string, role = "official", status = "active") => ({ driver_id, team_id: `t-${driver_id}`, role, status });

describe("controllo presenze dopo la lettura dei PNG", () => {
  it("indisponibilità entro le 20:00 italiane del giorno di gara = in tempo, dopo = tardi", () => {
    expect(availabilityStatus("2026-12-03T18:59:00Z", "2026-12-03")).toBe("in_time"); // 19:59 in Italia
    expect(availabilityStatus("2026-12-03T19:00:00Z", "2026-12-03")).toBe("in_time"); // 20:00 esatte
    expect(availabilityStatus("2026-12-03T19:01:00Z", "2026-12-03")).toBe("late");
    expect(availabilityStatus("2026-12-01T10:00:00Z", "2026-12-03")).toBe("in_time");
    expect(availabilityStatus("2026-07-03T18:30:00Z", "2026-07-03")).toBe("late"); // ora legale: 20:30
    expect(availabilityStatus(undefined, "2026-12-03")).toBe("none");
  });
  it("solo gli ufficiali attivi che mancano nel PNG, con lo stato dell'indisponibilità", () => {
    const entries = [entry("a"), entry("b"), entry("c"), entry("d"), entry("w", "wild_card"), entry("x", "official", "withdrawn")];
    const avail = [
      { driver_id: "b", status: "unavailable", declared_at: "2026-12-03T17:00:00Z" },
      { driver_id: "c", status: "unavailable", declared_at: "2026-12-03T21:00:00Z" },
      { driver_id: "d", status: "withdrawn", declared_at: "2026-12-02T10:00:00Z" },
    ];
    const r = findAbsent([line("a")], entries, avail, "2026-12-03");
    expect(r.map((x) => `${x.driver_id}:${x.status}`)).toEqual(["b:in_time", "c:late", "d:none"]);
    expect(r[0].team_id).toBe("t-b");
  });
  it("testi: giustificati e ingiustificati separati", () => {
    const t = absenceTexts([
      { driver_id: "b", team_id: "", status: "in_time", declared_at: "2026-12-03T17:00:00Z" },
      { driver_id: "c", team_id: "", status: "late", declared_at: "2026-12-03T21:00:00Z" },
      { driver_id: "d", team_id: "", status: "none" },
    ], (id) => id.toUpperCase()).join(" ");
    expect(t).toMatch(/3 piloti ufficiali non sono nel PNG/);
    expect(t).toMatch(/Assenza giustificata: B \(indisponibilità del 03\/12 18:00\)/);
    expect(t).toMatch(/C \(segnata il 03\/12 22:00, dopo le 20:00\), D \(nessuna indisponibilità\)/);
    expect(absenceTexts([], (x) => x)[0]).toMatch(/tutti i piloti ufficiali/);
  });
});
