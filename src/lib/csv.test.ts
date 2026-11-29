import { describe, expect, it } from "vitest";
import { parseCsv, rowKey } from "./csv";

describe("parseCsv", () => {
  it("legge un CSV con la virgola", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
  });
  it("riconosce il punto e virgola (Excel italiano)", () => {
    expect(parseCsv("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
  });
  it("gestisce virgolette, virgolette doppie e a capo nei campi", () => {
    const t = 'nome,testo\nRossi,"contatto in curva 1, ""leggero""\nseconda riga"';
    expect(parseCsv(t)).toEqual([["nome", "testo"], ["Rossi", 'contatto in curva 1, "leggero"\nseconda riga']]);
  });
  it("ignora BOM, \\r\\n e righe vuote", () => {
    expect(parseCsv("﻿a,b\r\n\r\n1,2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("testo vuoto: nessuna riga", () => {
    expect(parseCsv("")).toEqual([]);
  });
});

describe("rowKey", () => {
  it("è uguale per la stessa riga, anche con spazi intorno ai campi", () => {
    expect(rowKey(["a", "b"])).toBe(rowKey([" a", "b "]));
  });
  it("cambia se cambia il contenuto o la divisione in campi", () => {
    expect(rowKey(["a", "b"])).not.toBe(rowKey(["a", "c"]));
    expect(rowKey(["ab", ""])).not.toBe(rowKey(["a", "b"]));
  });
  it("ha il formato atteso", () => {
    expect(rowKey(["x"])).toMatch(/^csv-[0-9a-f]+-\d+$/);
  });
});
