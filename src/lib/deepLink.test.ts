import { describe, expect, it } from "vitest";
import { parseTarget } from "./deepLink";

describe("destinazione delle notifiche", () => {
  it("pagina e scheda", () => {
    expect(parseTarget("race_control/absences")).toEqual({ page: "race_control", tab: "absences" });
    expect(parseTarget("registry/requests")).toEqual({ page: "registry", tab: "requests" });
    expect(parseTarget("dashboard")).toEqual({ page: "dashboard", tab: undefined });
  });
  it("testi non validi: nessuna destinazione", () => {
    expect(parseTarget("")).toBeNull();
    expect(parseTarget(undefined)).toBeNull();
    expect(parseTarget("javascript:alert(1)")).toBeNull();
  });
});
