// Lettura della schermata dei risultati del gioco ("RISULTATI (TOTALI)", F1 in italiano o in inglese):
// tutta la parte di calcolo, senza immagini né Tesseract, così si verifica con i test (gameTable.test.ts).
//
// La schermata non ha una misura fissa (risoluzione del gioco, ritagli): le colonne si trovano
// dalle intestazioni (POS., PILOTA, SCUDERIA, GRIGLIA, SOSTE, MIGLIORE, TEMPO, PTI.) e le righe
// dal testo letto sotto di esse. Tutte le misure sono relative all'altezza di una riga.

import { gpOfTitle } from "./gpMatch";
import { parseGap } from "./gap";
export type Word = { t: string; x0: number; y0: number; x1: number; y1: number };
export type Box = [number, number, number, number]; // x0, y0, x1, y1

export const COLS = ["pos", "drv", "team", "grid", "pit", "best", "time", "pts"] as const;
export type Col = (typeof COLS)[number];
export type Header = Record<Col, Word>;

const HEAD: Record<Col, RegExp> = {
  pos: /^POS\.?$/i,
  drv: /^(PILOTA|DRIVER)$/i,
  team: /^(SCUDERIA|TEAM)$/i,
  grid: /^(GRIGLIA|GRID)$/i,
  pit: /^(SOSTE|STOPS|PITS?)$/i,
  best: /^(MIGLIORE|BEST)$/i,
  time: /^(TEMPO|TIME)$/i,
  pts: /^(PT[IL1|]?|PTS|PUNTI|POINTS)\.?$/i,   // "PTI." a volte si legge "PT." (la I sottile si perde)
};

const yc = (w: Word) => (w.y0 + w.y1) / 2;
const xc = (w: Word) => (w.x0 + w.x1) / 2;
const clean = (t: string) => t.replace(/[^A-Za-z.]/g, "");

// Intestazioni della tabella: tutte sulla stessa riga, da sinistra a destra nell'ordine previsto
export function findHeader(words: Word[]): Header | null {
  for (const p of words.filter((w) => HEAD.pos.test(clean(w.t)))) {
    const h = p.y1 - p.y0;
    const same = words.filter((w) => Math.abs(yc(w) - yc(p)) < h);
    const out: Partial<Header> = { pos: p };
    for (const c of COLS.slice(1)) {
      const m = same.filter((w) => HEAD[c].test(clean(w.t)) && w.x0 > p.x0).sort((a, b) => a.x0 - b.x0)[0];
      if (m) out[c] = m;
    }
    if (COLS.every((c) => out[c]) && COLS.every((c, i) => i === 0 || out[c]!.x0 > out[COLS[i - 1]]!.x0)) return out as Header;
  }
  return null;
}

// Centri verticali delle righe della tabella e distanza tra una riga e l'altra.
// Una riga a metà (tagliata dal bordo dell'immagine) non viene presa.
export function findRows(words: Word[], hd: Pick<Header, "pos" | "pts">, imgH: number): { ys: number[]; pitch: number } {
  const hh = hd.pos.y1 - hd.pos.y0;
  const left = hd.pos.x0 - hh * 2, right = hd.pts.x1 + hh * 2;
  const ys = words
    .filter((w) => w.y0 > hd.pos.y1 + hh * 0.3 && xc(w) > left && xc(w) < right && w.t.replace(/[^A-Za-z0-9]/g, "").length > 0)
    .map(yc).sort((a, b) => a - b);
  // raggruppa le parole della stessa riga
  const groups: number[][] = [];
  for (const y of ys) {
    const g = groups[groups.length - 1];
    if (g && y - g[g.length - 1] < hh * 0.8) g.push(y); else groups.push([y]);
  }
  // si tengono solo i gruppi con almeno 2 parole (pos + pilota, tempo...): le scritte isolate non sono righe
  const centers = groups.filter((g) => g.length >= 2).map((g) => g.reduce((a, b) => a + b, 0) / g.length);
  if (centers.length === 0) return { ys: [], pitch: 0 };
  const diffs = centers.slice(1).map((c, i) => c - centers[i]).filter((d) => d > hh * 1.5).sort((a, b) => a - b);
  const pitch = diffs.length ? diffs[Math.floor(diffs.length / 2)] : hh * 2.7;
  // righe a passo regolare dalla prima: si accetta una riga se c'è testo vicino (anche una sola riga mancante in mezzo)
  const out: number[] = [];
  const near = (y: number) => centers.find((c) => Math.abs(c - y) < pitch * 0.35);
  let y = centers[0], misses = 0;
  while (y + pitch * 0.45 <= imgH && misses < 2) {
    const c = near(y);
    if (c !== undefined) { out.push(c); y = c + pitch; misses = 0; }
    else { misses++; if (near(y + pitch) !== undefined) out.push(y); y += pitch; }
  }
  return { ys: out, pitch };
}

// Dove inizia il nome: il primo spazio scuro dopo il simbolo della piattaforma.
// Si parte da 2,3 righe dall'inizio della colonna PILOTA (dentro il simbolo, che va da circa 1,9 a 2,6)
// e si cerca la prima colonna di pixel scura. colMax(x) = luminosità massima della colonna x nella riga.
// La soglia è relativa alla riga: nelle catture del video simboli e testo sono più scuri.
export const NAME_OFFSET = 2.6;
// from: da dove cercare (in righe). Nella schermata della gara prima del nome ci sono bandiera, logo del team e
// piattaforma (2,3); in quella delle qualifiche solo bandiera e piattaforma (1,6).
export function nameStart(hd: Pick<Header, "drv">, pitch: number, colMax: (x: number) => number, from = 2.3): number {
  const lo = Math.round(hd.drv.x0 + pitch * (from - 0.5)), hi = Math.round(hd.drv.x0 + pitch * 2.9);
  let min = 255, max = 0;
  for (let x = lo; x <= hi; x++) { const v = colMax(x); if (v < min) min = v; if (v > max) max = v; }
  if (max - min < 40) return hd.drv.x0 + pitch * NAME_OFFSET;   // niente contrasto: misura standard
  const thr = min + (max - min) * 0.45;
  for (let x = Math.round(hd.drv.x0 + pitch * from); x <= Math.round(hd.drv.x0 + pitch * (from + 0.55)); x++) {
    if (colMax(x) < thr) return x;
  }
  return hd.drv.x0 + pitch * (from + 0.3);
}

// Riquadri delle celle di una riga (in pixel dell'immagine)
export function cellBoxes(hd: Header, y: number, pitch: number): Record<Col, Box> {
  const p = pitch, top = y - p * 0.37, bot = y + p * 0.37;   // non fino al bordo: la riga evidenziata ha un riquadro bianco
  const b = (x0: number, x1: number): Box => [x0, top, x1, bot];
  return {
    pos: b(hd.pos.x0 - p * 0.15, hd.pos.x0 + p * 0.75),
    // bandiera, logo del team e simbolo della piattaforma occupano circa 2,6 righe di larghezza prima del nome
    // (il punto esatto lo trova nameStart guardando i pixel)
    drv: b(hd.drv.x0 + p * NAME_OFFSET, hd.team.x0 - p * 0.15),
    team: b(hd.team.x0 + p * 0.25, hd.grid.x0 - p * 0.2),       // salta la barretta colorata del team
    grid: b(hd.grid.x0 - p * 0.15, hd.pit.x0 - p * 0.15),
    pit: b(hd.pit.x0 - p * 0.15, hd.best.x0 - p * 0.15),
    best: b(hd.best.x0 - p * 0.15, hd.time.x0 - p * 0.15),
    time: b(hd.time.x0 - p * 0.15, hd.pts.x0 - p * 0.3),
    pts: b(hd.pts.x0 - p * 0.3, hd.pts.x1 + p * 0.12),     // non oltre: c'è il bordo della riga evidenziata
  };
}

// ---------------------------------------------------------------- schermata di fine qualifiche
// Serve solo per la pole: pilota e tempo della prima riga. Colonne minime: POS., PILOTA, SCUDERIA e una
// colonna di tempo (MIGLIORE / TEMPO). Si usa solo se il titolo dice "qualifiche", per non confonderla
// con altre tabelle.
export type QualiHeader = { pos: Word; drv: Word; team: Word; best: Word; end: number; pts: Word };
const QUALI_TIME = /^(MIGLIORE|TEMPO|BEST|TIME|GIRO)$/i;
export const QUALI_NAME_FROM = 1.8;      // senza logo del team il nome inizia prima (circa 1,9 righe)
const QUALI_NAME_OFFSET = 1.9;

export function isQualifyingTitle(words: Word[], headerY: number): boolean {
  return /QUALIFIC|QUALIFYING/i.test(words.filter((w) => w.y1 < headerY).map((w) => w.t).join(" "));
}

export function findQualiHeader(words: Word[]): QualiHeader | null {
  for (const p of words.filter((w) => HEAD.pos.test(clean(w.t)))) {
    const h = p.y1 - p.y0;
    const same = words.filter((w) => Math.abs(yc(w) - yc(p)) < h && w.x0 > p.x0).sort((a, b) => a.x0 - b.x0);
    const drv = same.find((w) => HEAD.drv.test(clean(w.t)));
    const team = drv && same.find((w) => HEAD.team.test(clean(w.t)) && w.x0 > drv.x0);
    const best = team && same.find((w) => QUALI_TIME.test(clean(w.t)) && w.x0 > team.x0);
    if (!drv || !team || !best) continue;
    const next = same.find((w) => w.x0 > best.x1 + h * 0.5);
    const end = next ? next.x0 : best.x1 + (best.x1 - best.x0) * 1.5;
    return { pos: p, drv, team, best, end, pts: same[same.length - 1] };
  }
  return null;
}

export function qualiCellBoxes(h: QualiHeader, y: number, pitch: number): { pos: Box; drv: Box; best: Box } {
  const p = pitch, top = y - p * 0.37, bot = y + p * 0.37;
  return {
    pos: [h.pos.x0 - p * 0.15, top, h.pos.x0 + p * 0.75, bot],
    drv: [h.drv.x0 + p * QUALI_NAME_OFFSET, top, h.team.x0 - p * 0.15, bot],
    best: [h.best.x0 - p * 0.15, top, h.end - p * 0.15, bot],
  };
}

// Gara o Sprint e serie ("FORMULA 1", "FORMULA 2") dalle scritte sopra la tabella
export function parseTitle(words: Word[], hd: Header): { kind: "race" | "sprint" | null; series: string | null; gp: string | null } {
  const above = words.filter((w) => w.y1 < hd.pos.y0).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).map((w) => w.t).join(" ");
  const kind = /\bSPRINT\b/i.test(above) ? "sprint" : /\b(GARA|RACE|GRAND\s+PRIX|GP)\b/i.test(above) ? "race" : null;
  const s = /FORMULA\s*([123])\b/i.exec(above);
  return { kind, series: s ? `F${s[1]}` : null, gp: gpOfTitle(above) };
}

// Posizioni: le righe di una schermata sono consecutive. Si prende lo scostamento (posizione − numero di riga)
// che compare più spesso tra quelle lette: un numero letto male non sposta tutta la classifica.
export function assignPositions(read: string[]): number[] {
  const votes = new Map<number, number>();
  read.forEach((t, i) => {
    const n = parseInt(t.replace(/\D/g, ""), 10);
    if (n >= 1 && n <= 40) votes.set(n - i, (votes.get(n - i) ?? 0) + 1);
  });
  let off = 1, best = 0;
  for (const [o, v] of votes) if (v > best || (v === best && o < off)) { off = o; best = v; }
  return read.map((_, i) => i + off);
}

// Nome del pilota: via i segni rimasti dai simboli prima del nome
export function cleanName(t: string): string {
  return t.replace(/[|"'“”‘’]+/g, " ").replace(/^[^A-Za-z0-9]+/, "").replace(/[^A-Za-z0-9]+$/, "").replace(/\s+/g, " ").trim();
}
// Scuderia: via la barretta colorata se è finita nel ritaglio ("I Alpine", "|McLaren")
export function cleanTeam(t: string): string {
  return t.replace(/^[\s|!_\-\[\](){}]+/, "").replace(/^[Il1]\s+/, "").replace(/\s+/g, " ").trim();
}
export const digits = (t: string) => t.replace(/\D/g, "");

// Colonna TEMPO -> stessa forma usata finora nel database: tempo del vincitore, "+6,348", "+1 Lap", "DNF", "DSQ", "DNP"
export function cleanTime(t: string, first: boolean): string {
  const s = t.replace(/\s+/g, " ").trim().toUpperCase();
  const letters = s.replace(/[^A-Z]/g, "");
  if (!s) return "";
  if (/^(RIT|RITIRATO|DNF)$/.test(letters)) return "DNF";
  if (/^(SQ|SQU|SQUALIFICATO|DSQ|DQ)$/.test(letters)) return "DSQ";
  if (/^(NP|NONPARTITO|DNS|DNP)$/.test(letters)) return "DNP";
  if (/GIR|LAP/.test(letters)) { const n = /(\d+)/.exec(s); return `+${n ? n[1] : "1"} Lap`; }
  let v = s.replace(/[^0-9:.,+]/g, "");
  if (first) return v.replace(/^\+/, "");
  if (/^[#4*]\d/.test(v) && !/^\d{1,2}[:.,]\d/.test(v)) v = "+" + v.slice(1);   // "+" letto come "4"
  if (/^\d/.test(v)) v = "+" + v;
  return v;
}
export const cleanLap = (t: string) => t.replace(/[^0-9:.,]/g, "");

// Penalità mostrata dal gioco nella colonna TEMPO al posto del distacco: "x1 (+3 sec.)", "x2 (+13 Sec.)".
// Restituisce i secondi nella forma usata nel database ("+3 Sec"), oppure "" se non è una penalità.
export function parsePenalty(t: string): string {
  if (!/sec|\(/i.test(t)) return "";
  const m = /\(\s*\+?\s*(\d{1,3})\s*s/i.exec(t) ?? /\+\s*(\d{1,3})\s*sec/i.exec(t);
  return m ? `+${m[1]} Sec` : "+? Sec";
}

// Forma attesa delle celle: se la lettura non la rispetta si riprova con un ingrandimento diverso
export const okNum = (v: string) => /^\d{1,2}$/.test(v);
export const okLap = (v: string) => /^\d{1,2}:\d{2}[.,]\d{3}$/.test(v);
export function okTime(v: string, first: boolean): boolean {
  if (/^(DNF|DSQ|DNP)$/.test(v) || /^\+\d+ Lap$/.test(v)) return true;
  return first ? /^(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{3}$/.test(v) : /^\+(\d{1,2}:)?(\d{1,2}:)?\d{1,2}[.,]\d{3}$/.test(v);
}

// ---------------------------------------------------------------- controlli incrociati
// Distacco in millisecondi (vincitore = 0); null per giri di ritardo, ritirati, ecc.
export function gapMs(v: string, first: boolean): number | null {
  if (!okTime(v, first)) return null;
  const g = parseGap(v, first);
  return g && g.status === "classified" && g.lapsBehind === 0 ? (g.winner ? 0 : g.gapMs) : null;
}

// I distacchi crescono con la posizione: quelli che rompono l'ordine (una cifra letta male, "+19,199"
// tra +4,098 e +18,768) sono sospetti. Si tiene la sequenza in ordine più lunga; gli altri sono i sospetti.
export function gapOutliers(gaps: string[], positions: number[]): number[] {
  const idx = gaps.map((g, i) => ({ i, ms: gapMs(g, positions[i] === 1) })).filter((x) => x.ms !== null) as { i: number; ms: number }[];
  idx.sort((a, b) => positions[a.i] - positions[b.i]);
  const len = idx.map(() => 1), prev = idx.map(() => -1);
  for (let j = 0; j < idx.length; j++) for (let k = 0; k < j; k++) {
    if (idx[k].ms <= idx[j].ms && len[k] + 1 > len[j]) { len[j] = len[k] + 1; prev[j] = k; }
  }
  let end = len.indexOf(Math.max(0, ...len));
  const keep = new Set<number>();
  while (end >= 0) { keep.add(idx[end].i); end = prev[end]; }
  return idx.filter((x) => !keep.has(x.i)).map((x) => x.i);
}

// Limiti entro cui deve stare il distacco della riga i (dai vicini in ordine)
export function gapBounds(gaps: string[], positions: number[], i: number, bad: number[]): [number, number] {
  let lo = 0, hi = Infinity;
  gaps.forEach((g, j) => {
    if (j === i || bad.includes(j)) return;
    const ms = gapMs(g, positions[j] === 1);
    if (ms === null) return;
    if (positions[j] < positions[i]) lo = Math.max(lo, ms); else if (positions[j] > positions[i]) hi = Math.min(hi, ms);
  });
  return [lo, hi];
}

// Griglia di partenza: con tutta la classifica sono i numeri da 1 a N, tutti diversi. Un numero fuori misura
// o ripetuto che finisce con uno dei numeri mancanti ("117" -> 17, "18" -> 8 con 17 piloti) si corregge, ma
// solo se così la griglia torna completa (con un solo PNG la classifica può essere a metà: allora non si tocca).
// doubtful: righe con un numero ripetuto o impossibile rimasto.
export function fixGrid(grids: string[]): { grids: string[]; fixed: number[]; doubtful: number[] } {
  const n = grids.length;
  const count = new Map<string, number>();
  grids.forEach((g) => { if (g) count.set(g, (count.get(g) ?? 0) + 1); });
  const ok = (g: string) => /^\d{1,2}$/.test(g) && +g >= 1 && +g <= n && count.get(g) === 1;
  const missing = Array.from({ length: n }, (_, i) => String(i + 1)).filter((g) => !count.has(g));
  const out = [...grids], fixed: number[] = [];
  grids.forEach((g, i) => {
    if (!g || ok(g)) return;
    const ends = missing.filter((m) => g.endsWith(m)).sort((a, b) => b.length - a.length);
    if (ends.length && (ends.length === 1 || ends[0].length > ends[1].length)) {
      out[i] = ends[0]; fixed.push(i); missing.splice(missing.indexOf(ends[0]), 1);
    }
  });
  const complete = new Set(out).size === n && out.every((g) => /^\d{1,2}$/.test(g) && +g >= 1 && +g <= n);
  const res = complete ? out : grids;
  const c2 = new Map<string, number>();
  res.forEach((g) => { if (g) c2.set(g, (c2.get(g) ?? 0) + 1); });
  const doubtful = res.map((g, i) => (g && (!/^\d{1,2}$/.test(g) || +g < 1 || (c2.get(g) ?? 0) > 1) ? i : -1)).filter((i) => i >= 0);
  return { grids: res, fixed: complete ? fixed : [], doubtful };
}

// Righe in fondo senza giro migliore né tempo validi (sfondo sotto la tabella, riga tagliata): si tolgono
export function trimInvalidTail<T extends { best?: string; gap: string; pos?: number; penalty?: string }>(rows: T[]): T[] {
  let n = rows.length;
  while (n > 0 && !okLap(rows[n - 1].best ?? "") && !okTime(rows[n - 1].gap, rows[n - 1].pos === 1) && !rows[n - 1].penalty) n--;
  return rows.slice(0, n);
}

// Il giro più veloce è scritto in viola
export const isPurple = (r: number, g: number, b: number) => b - g > 55 && r - g > 40 && b > 100;

// ---------------------------------------------------------------------
// Schermata dei premi di fine gara (F1 25): riquadri "VITTORIA", "GIRO PIÙ VELOCE", "PILOTA DEL GIORNO",
// "MAGGIOR NUMERO DI SORPASSI", "PILOTA PIÙ LEALE", ciascuno con il nome del pilota e la scuderia.
// Si riconosce dai titoli; per ogni riquadro si restituisce la colonna dell'immagine che lo contiene.
export type AwardKey = "winner" | "fastest" | "dotd" | "overtakes" | "fair";
const AWARD: Record<AwardKey, RegExp> = {
  winner: /^(VITTORIA|VINCITORE|VICTORY|WINNER|RACEWINNER)$/i,
  fastest: /^(VELOCE|FASTEST)$/i,
  dotd: /^(GIORNO|DAY)$/i,
  overtakes: /^(SORPASSI|OVERTAKES)$/i,
  fair: /^(LEALE|CLEANEST|CORRETTO|SPORTING|FAIR)$/i,
};
export type AwardColumn = { key: AwardKey; box: Box; heading: Word[] };
const alpha = (t: string) => t.normalize("NFD").replace(/[^A-Za-z]/g, "");
export function findAwardColumns(words: Word[], imgW: number, imgH: number): AwardColumn[] | null {
  const keyOf = (w: Word) => (Object.keys(AWARD) as AwardKey[]).find((k) => AWARD[k].test(alpha(w.t))) ?? null;
  const anchors = words.filter((w) => keyOf(w));
  const dotd = anchors.find((w) => keyOf(w) === "dotd");
  if (!dotd) return null;
  const h = Math.max(4, dotd.y1 - dotd.y0);
  // titoli sulla stessa riga del "PILOTA DEL GIORNO": ne servono almeno 3 diversi per essere sicuri
  const row = words.filter((w) => Math.abs(yc(w) - yc(dotd)) < h * 0.8 && alpha(w.t)).sort((a, b) => a.x0 - b.x0);
  const keys = new Set(row.map(keyOf).filter(Boolean));
  if (keys.size < 3) return null;
  // parole vicine = stesso titolo; uno spazio largo separa due riquadri
  const groups: Word[][] = [];
  for (const w of row) {
    const g = groups[groups.length - 1];
    if (g && w.x0 - g[g.length - 1].x1 < h * 1.6) g.push(w); else groups.push([w]);
  }
  // ogni gruppo è un riquadro (anche quelli col titolo su due righe, di cui qui si vede solo la prima parte):
  // i confini stanno a metà tra i centri dei titoli vicini
  const all = groups.map((g) => ({ g, key: g.map(keyOf).find(Boolean) ?? null, c: (g[0].x0 + g[g.length - 1].x1) / 2 }));
  return all.map((x, i) => {
    const prev = all[i - 1]?.c, next = all[i + 1]?.c;
    const half = prev !== undefined && next !== undefined ? 0 : ((next ?? x.c + imgW / 5) - (prev ?? x.c - imgW / 5)) / 2;
    const x0 = Math.max(0, prev !== undefined ? (prev + x.c) / 2 : x.c - Math.abs(half));
    const x1 = Math.min(imgW, next !== undefined ? (next + x.c) / 2 : x.c + Math.abs(half));
    return { key: x.key as AwardKey, box: [x0, 0, x1, imgH] as Box, heading: x.g };
  }).filter((x) => x.key);
}

// Righe di testo di un riquadro (dall'alto in basso), senza le parole del titolo: tra queste c'è il nome del pilota
export function awardLines(words: Word[], col: AwardColumn): string[] {
  const [x0, , x1] = col.box;
  const skip = new Set(col.heading);
  const inside = words.filter((w) => !skip.has(w) && (w.x0 + w.x1) / 2 >= x0 && (w.x0 + w.x1) / 2 <= x1 && /[A-Za-z0-9]/.test(w.t))
    .sort((a, b) => yc(a) - yc(b) || a.x0 - b.x0);
  const lines: Word[][] = [];
  for (const w of inside) {
    const l = lines[lines.length - 1];
    if (l && Math.abs(yc(w) - yc(l[0])) < (l[0].y1 - l[0].y0) * 0.6) l.push(w); else lines.push([w]);
  }
  return lines.map((l) => cleanName(l.sort((a, b) => a.x0 - b.x0).map((w) => w.t).join(" "))).filter((t) => t.length >= 2);
}

// Schermata dei premi quando i titoli non si leggono (lettere solo "contornate", catture dal telefono):
// si riconosce dalle scuderie scritte IN MAIUSCOLO sotto i nomi, allineate su più riquadri uguali.
// I riquadri sono sempre 5 e nello stesso ordine: vittoria, giro più veloce, pilota del giorno,
// maggior numero di sorpassi, pilota più leale. Si usa solo se nella schermata non c'è una tabella.
const TEAM_WORD = /^(ALPINE|FERRARI|SCUDERIA|SGUDERIA|MCLAREN|MERCEDES|MERCEDESAMG|AMG|VCARB|RACING|BULLS?|REDBULL|WILLIAMS|ATLASSIAN|ASTON|MARTIN|ARAMCO|HAAS|AUDI|SAUBER|KICK|STAKE|CADILLAC|VISA|ORACLE|REVOLUT|MONEYGRAM)$/;
const AWARD_ORDER: AwardKey[] = ["winner", "fastest", "dotd", "overtakes", "fair"];
export function findAwardPanels(words: Word[], imgW: number, imgH: number): AwardColumn[] | null {
  const team = words.filter((w) => yc(w) > imgH * 0.5 && /[A-Z]{3}/.test(w.t) && w.t === w.t.toUpperCase() && TEAM_WORD.test(alpha(w.t)));
  if (team.length < 3) return null;
  // righe di scritte (stessa altezza); in ogni riga, gruppi di parole vicine = un riquadro
  const byY = [...team].sort((a, b) => yc(a) - yc(b));
  const lines: Word[][] = [];
  for (const w of byY) {
    const l = lines[lines.length - 1];
    if (l && Math.abs(yc(w) - yc(l[0])) < (l[0].y1 - l[0].y0) * 0.8) l.push(w); else lines.push([w]);
  }
  const clustersOf = (l: Word[]) => {
    const s = [...l].sort((a, b) => a.x0 - b.x0);
    const h = Math.max(4, ...s.map((w) => w.y1 - w.y0));
    const out: Word[][] = [];
    for (const w of s) { const g = out[out.length - 1]; if (g && w.x0 - g[g.length - 1].x1 < h * 2.5) g.push(w); else out.push([w]); }
    return out.map((g) => (g[0].x0 + g[g.length - 1].x1) / 2);
  };
  const best = lines.map(clustersOf).sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < 3) return null;
  // larghezza di un riquadro: la distanza più piccola tra due gruppi (le altre ne sono multipli)
  const diffs = best.slice(1).map((c, i) => c - best[i]);
  const d0 = Math.min(...diffs);
  if (d0 < imgW * 0.08 || d0 > imgW * 0.3) return null;
  const steps = diffs.map((x) => Math.round(x / d0));
  if (diffs.some((x, i) => Math.abs(x / steps[i] - d0) > d0 * 0.2)) return null;
  const d = diffs.reduce((a, b) => a + b, 0) / steps.reduce((a, b) => a + b, 0);
  // in quale riquadro sta ogni gruppo: i 5 riquadri sono al centro dello schermo
  let k = best.map((c) => Math.round((c - (imgW / 2 - 2.5 * d)) / d - 0.5));
  const lo = Math.min(...k), hi = Math.max(...k);
  if (hi - lo > 4) return null;
  if (lo < 0) k = k.map((x) => x - lo); else if (hi > 4) k = k.map((x) => x - (hi - 4));
  const x0 = best.reduce((a, c, i) => a + c - d * (k[i] + 0.5), 0) / best.length;
  return AWARD_ORDER.map((key, i) => ({
    key,
    box: [Math.max(0, x0 + d * i), imgH * 0.4, Math.min(imgW, x0 + d * (i + 1)), imgH] as Box,
    heading: [],
  }));
}
