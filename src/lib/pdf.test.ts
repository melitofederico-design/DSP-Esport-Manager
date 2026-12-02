import { describe, expect, it } from "vitest";
import { imagesToPdf } from "./pdf";

const latin = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join("");
const fakeJpeg = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37) % 256);   // byte qualsiasi, anche > 127

describe("PDF di immagini (Android)", () => {
  it("una pagina per immagine, tabella xref con le posizioni giuste", () => {
    const pdf = imagesToPdf([{ jpeg: fakeJpeg(500), width: 1000, height: 1400 }, { jpeg: fakeJpeg(300), width: 800, height: 400 }]);
    const s = latin(pdf);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("/Count 2");
    expect(s).toContain("/MediaBox [0 0 595.28 833.39]");      // alta in proporzione all'immagine
    expect(s).toContain("/MediaBox [0 0 595.28 297.64]");
    // ogni oggetto è esattamente dove dice la tabella xref
    const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const rows = s.slice(xref).split("\n").filter((l) => / 00000 n $/.test(l)).map((l) => Number(l.slice(0, 10)));
    expect(rows).toHaveLength(8);
    rows.forEach((off, i) => expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    // la lunghezza dichiarata dell'immagine corrisponde ai byte del JPEG
    expect(s).toContain("/Length 500 >>\nstream\n");
  });

  it("niente pagine: errore", () => {
    expect(() => imagesToPdf([])).toThrow();
  });
});
