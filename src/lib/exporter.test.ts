import { describe, expect, it } from "vitest";
import { toBase64 } from "./exporter";

describe("invio del file ad Android", () => {
  it("base64 identico a quello standard, anche per file grandi", () => {
    const big = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 131) % 256);
    const back = Uint8Array.from(atob(toBase64(big)), (c) => c.charCodeAt(0));   // torna identico
    expect(back).toEqual(big);
    expect(toBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))).toBe("iVBORw0KGgo=");
  });
});
