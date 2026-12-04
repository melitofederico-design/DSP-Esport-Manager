import { describe, expect, it } from "vitest";
import { fmtPts } from "./points";

describe("fmtPts", () => {
  it("interi come prima", () => { expect(fmtPts(25)).toBe("25"); expect(fmtPts("0")).toBe("0"); expect(fmtPts(null)).toBe("0"); });
  it("decimali all'italiana", () => { expect(fmtPts(18.75)).toBe("18,75"); expect(fmtPts("12.5")).toBe("12,5"); });
  it("somme senza code di decimali", () => { expect(fmtPts(14.25 + 9.5 - 0.0000001)).toBe("23,75"); expect(fmtPts(0.1 + 0.2)).toBe("0,3"); });
  it("negativi", () => { expect(fmtPts(-2.5)).toBe("-2,5"); });
});
