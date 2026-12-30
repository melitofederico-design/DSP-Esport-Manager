import { describe, expect, it, vi } from "vitest";
import { retryFetch } from "./retryFetch";
import { dayRome, romeInstant } from "./romeDate";

const flaky = (fails: number) => { let n = 0; return vi.fn(async () => { if (n++ < fails) throw new TypeError("Failed to fetch"); return new Response("ok"); }); };

describe("retryFetch", () => {
  it("riprova le letture quando la rete cade", async () => {
    const f = flaky(2);
    expect(await (await retryFetch(f as never, [0, 0])("https://x.test")).text()).toBe("ok");
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("si arrende dopo i tentativi", async () => {
    await expect(retryFetch(flaky(9) as never, [0, 0])("https://x.test")).rejects.toThrow("Failed to fetch");
  });
  it("non ripete mai un salvataggio", async () => {
    const f = flaky(1);
    await expect(retryFetch(f as never, [0, 0])("https://x.test", { method: "POST" })).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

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
