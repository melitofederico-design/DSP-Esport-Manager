import { describe, expect, it } from "vitest";
import { dayRome, romeInstant } from "./romeDate";

describe("date di Roma", () => {
  it("dopo mezzanotte è già il giorno nuovo, anche se per l'UTC è ancora ieri", () => {
    expect(dayRome(new Date("2026-12-30T23:30:00Z"))).toBe("2026-12-31");
    expect(dayRome(new Date("2026-07-01T22:10:00Z"))).toBe("2026-07-02");
  });
  it("orario italiano -> istante, con ora solare e legale", () => {
    expect(romeInstant("2027-02-08", "23:59").toISOString()).toBe("2027-02-08T22:59:00.000Z");
    expect(romeInstant("2026-07-08", "23:59").toISOString()).toBe("2026-07-08T21:59:00.000Z");
    expect(romeInstant("2027-03-27", "23:59", 1).toISOString()).toBe("2027-03-28T21:59:00.000Z");
  });
});
