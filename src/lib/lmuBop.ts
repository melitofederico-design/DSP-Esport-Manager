// Balance of Performance di Le Mans Ultimate: colonne di ogni classe e variazioni segnate dal documento ufficiale.
// I valori arrivano dalla funzione server "lmu-bop" come nel documento: "1137" oppure "1137 (+3)" se è cambiato.
import { findTrack } from "./trackOutlines";

export type BopRow = { classe: string; marca: string; auto: string; valori: string[] };
export type BopTrack = { circuito: string; varianti: string; gomme: string[]; righe: BopRow[] };
// verso: 1 = un aumento aiuta l'auto, -1 = un aumento la penalizza, 0 = dipende
export type BopCol = { label: string; unit?: string; verso: 1 | -1 | 0 };

const peso: BopCol = { label: "Peso minimo", unit: "kg", verso: -1 };
const stadi = (u: string): BopCol[] => [{ label: "Potenza", unit: u, verso: 1 }, { label: "Fine stadio 1", unit: "km/h", verso: 0 }, { label: "Inizio stadio 2", unit: "km/h", verso: 0 }, { label: "Potenza stadio 2", unit: u, verso: 1 }];
export const BOP_COLS: Record<string, BopCol[]> = {
  HYPERCAR: [peso, ...stadi("kW"), { label: "Ibrido attivo da", unit: "km/h", verso: -1 }, { label: "Energia per stint", unit: "MJ", verso: 1 }, { label: "Attesa rifornimento", unit: "s", verso: -1 }],
  LMGT3: [peso, ...stadi("%"), { label: "Energia per stint", unit: "MJ", verso: 1 }, { label: "Ala minima", unit: "°", verso: 0 }, { label: "Ala massima", unit: "°", verso: 0 }, { label: "Altezza minima", unit: "mm", verso: -1 }],
  LMGTE: [peso, { label: "Potenza", unit: "%", verso: 1 }, { label: "Serbatoio", unit: "L", verso: 1 }, { label: "Rifornimento", unit: "L/s", verso: 1 }, { label: "Aerodinamica", verso: 0 }],
  LMP2: [peso, { label: "Potenza", verso: 0 }, { label: "Giri massimi", unit: "rpm", verso: 1 }, { label: "Serbatoio", unit: "L", verso: 1 }, { label: "Aerodinamica", verso: 0 }, { label: "Dive plane", verso: 0 }, { label: "Gurney ala", verso: 0 }, { label: "Gurney cofano", verso: 0 }, { label: "Diffusore", verso: 0 }],
  LMP3: [peso, { label: "Dive plane", verso: 0 }, { label: "Gurney cofano", verso: 0 }],
};
// colori del documento ufficiale
export const BOP_CLASSES = [{ v: "HYPERCAR", l: "Hypercar", color: "#ff0000" }, { v: "LMGT3", l: "LMGT3", color: "#00b050" }, { v: "LMGTE", l: "LMGTE", color: "#ed7d31" }, { v: "LMP2", l: "LMP2", color: "#0070c0" }, { v: "LMP3", l: "LMP3", color: "#7030a0" }];
export const TYRE_COLORS: Record<string, { bg: string; fg: string }> = { Soft: { bg: "#ffffff", fg: "#000000" }, Medium: { bg: "#ffff00", fg: "#000000" }, Hard: { bg: "#ff0000", fg: "#000000" } };

export function bopCell(s: string | undefined): { value: string; delta: number | null } {
  const m = (s ?? "").match(/^(.*?)\s*\(([+-]?[\d.]+)\)$/);
  return m ? { value: m[1], delta: Number(m[2]) } : { value: s ?? "", delta: null };
}
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** L'effetto della variazione sull'auto: aiuta, penalizza o neutro */
export const effect = (col: BopCol | undefined, delta: number): "up" | "down" | "flat" => { const v = (col?.verso ?? 0) * delta; return v > 0 ? "up" : v < 0 ? "down" : "flat"; };

export type BopChange = { circuito: string; classe: string; nome: string; col: BopCol; value: string; delta: number };
export function bopChanges(tracks: BopTrack[]): BopChange[] {
  return tracks.flatMap((t) => t.righe.flatMap((r) => r.valori.flatMap((v, i) => {
    const c = bopCell(v), col = BOP_COLS[r.classe]?.[i];
    return c.delta && col ? [{ circuito: t.circuito, classe: r.classe, nome: `${r.marca} ${r.auto}`, col, value: c.value, delta: c.delta }] : [];
  })));
}
/** Il circuito del BoP che corrisponde a quello dell'evento (nomi scritti in modo diverso) */
export function bopTrackFor(tracks: BopTrack[], track: string | null | undefined): BopTrack | undefined {
  if (!track) return undefined;
  const n = track.trim().toLowerCase(), f = findTrack(track);
  return tracks.find((t) => t.circuito.toLowerCase() === n) ?? (f ? tracks.find((t) => findTrack(t.circuito) === f) : undefined);
}
