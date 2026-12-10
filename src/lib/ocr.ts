// Lettura dei PNG dei risultati DSP ("RACE RESULTS" / "SPRINT RESULTS") direttamente sul computer:
// il riconoscimento del testo (Tesseract) gira dentro l'app, nessuna immagine viene inviata fuori.
import type { Worker } from "tesseract.js";   // la libreria si carica solo alla prima lettura di un PNG
import { assignPositions, awardLines, cellBoxes, findAwardColumns, findAwardPanels, gapBounds, gapMs, gapOutliers, type AwardColumn, cleanLap, cleanName, cleanTeam, cleanTime, digits, findHeader, findQualiHeader, findRows, QUALI_NAME_FROM, isPurple, isQualifyingTitle, nameStart, okLap, okNum, okTime, parsePenalty, parseTitle, qualiCellBoxes, trimInvalidTail, type QualiHeader, type Word } from "./gameTable";
import { gpOfTitle } from "./gpMatch";
import { aiScreenToResult, applyAiAwards, applyAiRows, needsAiCheck, type AiAwards, type AiRow } from "./aiCheck";

type Box = [number, number, number, number]; // x0, y0, x1, y1 in pixel del modello
type Layout = {
  w: number; h: number; y0: number; rh: number; rows: number;
  cols: Record<"drv" | "team" | "grid" | "pit" | "pen" | "gap" | "pts" | "bon", [number, number]>;
  title: Box; foot: Record<"left" | "right" | "bottom", Box>;
};

// Due impaginazioni conosciute dei PNG DSP (1219×895 e 1566×1099); misure scalate sulla dimensione reale.
const LAYOUTS: Layout[] = [
  {
    w: 1219, h: 895, y0: 135, rh: 30, rows: 22,
    cols: { drv: [188, 365], team: [406, 740], grid: [745, 792], pit: [808, 852], pen: [862, 955], gap: [950, 1064], pts: [1064, 1106], bon: [1112, 1155] },
    title: [125, 40, 490, 100],
    foot: { left: [118, 805, 690, 840], right: [690, 805, 1160, 840], bottom: [690, 838, 1160, 870] },
  },
  {
    w: 1566, h: 1099, y0: 164, rh: 37, rows: 22,
    cols: { drv: [240, 468], team: [520, 905], grid: [955, 1015], pit: [1040, 1095], pen: [1115, 1220], gap: [1220, 1340], pts: [1360, 1440], bon: [1440, 1482] },
    title: [160, 45, 660, 120],
    foot: { left: [150, 992, 900, 1028], right: [900, 992, 1430, 1028], bottom: [900, 1030, 1430, 1065] },
  },
];

export type OcrRow = {
  driver: string; wildCard: boolean; team: string; grid: string; pit: string;
  penalty: string; gap: string; points: string; bonus: string;
  pos?: number;            // posizione letta (schermata del gioco): serve a unire due PNG
  best?: string;           // giro migliore (schermata del gioco)
  fastest?: boolean;       // giro migliore scritto in viola = giro più veloce della gara
  missing?: boolean;       // posizione non presente in nessun PNG: riga vuota da completare
  driverAlt?: string;      // nome letto dall'IA (secondo lettore): serve anche lui per abbinare il pilota
};
export type OcrResult = {
  format: "game" | "dsp"; // schermata del gioco o vecchio PNG DSP
  kind: "race" | "sprint" | "qualifying" | "awards" | null;   // "qualifying": fine qualifiche (solo la pole); "awards": premi di fine gara
  series: string | null;   // "F1", "F2"... se scritto nel titolo
  gp?: string | null;      // Gran Premio letto nel titolo (chiave di gpMatch: "AUS", "JPN"...), se riconosciuto
  rows: OcrRow[];
  pole: { name: string; time: string } | null;
  fastestLap: { name: string; time: string } | null;
  driverOfTheRace: string | null;
  // schermata dei premi: righe di testo lette in ogni riquadro (nome del pilota, scuderia...): il pilota si sceglie dopo
  awards?: { winner: string[]; fastest: string[]; dotd: string[] };
  notes?: string[];        // avvisi del confronto con l'IA
  aiModel?: string;        // letta dall'IA come prima lettura (Android): quale modello
};

// Secondo lettore con l'IA (funzione server "png-reader"): riceve il ritaglio come data URL JPEG
export type AiReader = (kind: "race" | "awards" | "screen", image: string) => Promise<{ ok: true; model: string; data: Record<string, unknown> } | { ok: false; error: string }>;

// Più lettori di testo insieme: con più PNG ognuno ne legge uno (2-3 alla volta, secondo i processori del
// dispositivo). Ogni lettore resta pronto per le letture successive.
// Sul telefono (Android) un lettore solo: con più lettori insieme la memoria non basta e le letture
// tornano vuote (prova DSP dell'08/12/2026)
export const IS_ANDROID = /Android/i.test(globalThis.navigator?.userAgent ?? "");
const MAX_WORKERS = IS_ANDROID ? 1 : Math.max(1, Math.min(3, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 2) / 2)));
const idle: Worker[] = [];
const waiting: ((w: Worker) => void)[] = [];
let created = 0;
function newWorker(): Promise<Worker> {
  const base = new URL("./", window.location.href).href;
  return import("tesseract.js").then(({ createWorker }) => createWorker("eng", 1, {
    workerPath: base + "ocr/worker.min.js",
    corePath: base + "ocr/",
    langPath: base + "tessdata",
    gzip: false,
    workerBlobURL: false,
    cacheMethod: "none",
  }));
}
async function takeWorker(): Promise<Worker> {
  const w = idle.pop();
  if (w) return w;
  if (created < MAX_WORKERS) {
    created++;
    try { return await newWorker(); } catch (e) { created--; throw e; }
  }
  return new Promise((resolve) => waiting.push(resolve));
}
function giveBack(w: Worker) {
  const next = waiting.shift();
  if (next) next(w); else idle.push(w);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Immagine non leggibile"));
    img.src = url;
  });
}

// Ritaglia, ingrandisce 3×, porta in scala di grigi, aumenta il contrasto e, se il testo è chiaro su fondo scuro, inverte.
function cell(img: HTMLImageElement, b: Box): HTMLCanvasElement {
  const [x0, y0, x1, y1] = b.map(Math.round) as Box;
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const c = document.createElement("canvas");
  c.width = w * 3; c.height = h * 3;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x0, y0, w, h, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  let min = 255, max = 0, sum = 0;
  const g = new Uint8ClampedArray(px.length / 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    g[j] = v; if (v < min) min = v; if (v > max) max = v;
  }
  const span = Math.max(1, max - min);
  for (let j = 0; j < g.length; j++) { g[j] = ((g[j] - min) * 255) / span; sum += g[j]; }
  const invert = sum / g.length < 110;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = invert ? 255 - g[j] : g[j];
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

async function read(w: Worker, canvas: HTMLCanvasElement): Promise<string> {
  const r = await w.recognize(canvas);
  return r.data.text.replace(/\s+/g, " ").trim();
}

const PSM_LINE = "7" as unknown as import("tesseract.js").PSM;

const PSM_SPARSE = "11" as unknown as import("tesseract.js").PSM;
const PSM_BLOCK = "6" as unknown as import("tesseract.js").PSM;

// Ritaglio per numeri e tempi: ingrandito, in bianco e nero (testo nero su bianco) e con un margine bianco intorno,
// che aiuta Tesseract a leggere anche le cifre singole
function bwCell(img: HTMLImageElement, b: Box, scale: number, pad = 10): HTMLCanvasElement {
  const [x0, y0, x1, y1] = b.map(Math.round) as Box;
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const c = document.createElement("canvas");
  c.width = (w + pad * 2) * scale; c.height = (h + pad * 2) * scale;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x0, y0, w, h, pad * scale, pad * scale, w * scale, h * scale);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  const g = new Float32Array(px.length / 4);
  let min = 255, max = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    if (px[i + 3] === 0) { g[j] = -1; continue; }          // margine (vuoto)
    const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    g[j] = v; if (v < min) min = v; if (v > max) max = v;
  }
  const thr = (min + max) / 2;                               // testo chiaro su fondo scuro
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = g[j] >= 0 && g[j] > thr ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

// Legge un PNG dei risultati: prima prova la schermata del gioco (colonne trovate dalle intestazioni),
// se non trova le intestazioni usa il vecchio PNG DSP a misure fisse.
export async function readResultImage(file: File, onProgress?: (done: number, total: number) => void, ai?: AiReader): Promise<OcrResult> {
  const img = await loadImage(file);
  const w = await takeWorker();
  try {
    return await readWith(img, w, onProgress, ai);
  } finally {
    URL.revokeObjectURL(img.src);
    giveBack(w);
  }
}

// Prima lettura con l'IA (su Android, dove la lettura sul dispositivo è lenta): l'immagine intera va alla
// funzione "png-reader", che riconosce la schermata e la trascrive. Errore = l'app legge sul dispositivo.
export async function readScreenWithAi(file: File, ai: AiReader): Promise<OcrResult> {
  const img = await loadImage(file);
  try {
    const r = await startAi(ai, "screen", jpeg(img, [0, 0, img.naturalWidth, img.naturalHeight], 1800));
    if (!r.ok) throw new Error(r.error);
    const out = aiScreenToResult(r.data, r.model);
    if (!out) throw new Error("schermata non riconosciuta dall'IA");
    return { ...out, aiModel: r.model };
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

export const NOT_RECOGNIZED = "Schermata non riconosciuta: servono la classifica delle qualifiche, quella della gara (Risultati totali) o i premi di fine gara.";

async function readWith(img: HTMLImageElement, w: Worker, onProgress?: (done: number, total: number) => void, ai?: AiReader): Promise<OcrResult> {
  await w.setParameters({ tessedit_pageseg_mode: PSM_SPARSE, tessedit_char_whitelist: "" });
  const pageWords = async (c: HTMLCanvasElement): Promise<Word[]> =>
    (await w.recognize(c)).data.words.map((x) => ({ t: x.text, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1 }));
  const W = img.naturalWidth, H = img.naturalHeight;
  // due passate sull'immagine intera: così com'è e, se non basta, solo le scritte chiare (in bianco e nero),
  // che nelle catture dal video o dal telefono fa leggere le intestazioni perse nella prima ("PTI.")
  const passes = [() => pageWords(whole(img)), () => pageWords(brightOnly(img))];
  const seen: Word[][] = [];
  for (const pass of passes) {
    const words = await pass();
    seen.push(words);
    // schermata dei premi di fine gara (vittoria, giro più veloce, pilota del giorno...)
    const aw = findAwardColumns(words, W, H);
    if (aw) return readAwards(img, w, words, aw, onProgress, ai);
    // schermata di fine qualifiche: solo se il titolo lo dice (per non confonderla con altre tabelle)
    const qh = findQualiHeader(words);
    if (qh && isQualifyingTitle(words, qh.pos.y0)) return readQualifying(img, w, words, qh, onProgress);
    const hd = findHeader(words);
    if (hd) return readGameTable(img, w, words, hd, onProgress, ai);
  }
  // premi con i titoli illeggibili: si riconoscono dai riquadri con le scuderie in maiuscolo
  for (const words of seen) {
    const panels = findAwardPanels(words, W, H);
    if (panels) return readAwards(img, w, words, panels, onProgress, ai);
  }
  // vecchio PNG DSP (impaginazione fissa, quasi quadrato): mai su una schermata del gioco non riconosciuta,
  // che darebbe righe senza senso
  const ratio = H / W;
  if (ratio > 0.62 && ratio < 0.82) return readDspLayout(img, w, onProgress);
  throw new Error(NOT_RECOGNIZED);
}

// Fine qualifiche: pilota e tempo della prima riga (la pole). Se la prima riga visibile non è la 1ª
// posizione (schermata scorsa), la pole non c'è.
async function readQualifying(img: HTMLImageElement, w: Worker, words: Word[], qh: QualiHeader,
  onProgress?: (done: number, total: number) => void): Promise<OcrResult> {
  const { ys, pitch } = findRows(words, qh, img.naturalHeight);
  const titleText = words.filter((x) => x.y1 < qh.pos.y0).map((x) => x.t).join(" ");
  const series = (/FORMULA\s*([123])\b/i.exec(titleText) ?? [])[1];
  const base: OcrResult = { format: "game", kind: "qualifying", series: series ? `F${series}` : null, gp: gpOfTitle(titleText), rows: [], pole: null, fastestLap: null, driverOfTheRace: null };
  if (!ys.length) return base;
  const b = qualiCellBoxes(qh, ys[0], pitch);
  b.drv[0] = nameStart(qh, pitch, (x) => columnMax(img, x, ys[0] - pitch * 0.3, ys[0] + pitch * 0.3), QUALI_NAME_FROM);
  onProgress?.(1, 3);
  await w.setParameters({ tessedit_pageseg_mode: PSM_BLOCK, tessedit_char_whitelist: "0123456789" });
  const pos = digits(await read(w, bwCell(img, b.pos, 3)));
  onProgress?.(2, 3);
  let time = "";
  await w.setParameters({ tessedit_pageseg_mode: PSM_BLOCK, tessedit_char_whitelist: "0123456789:.," });
  for (const scale of [3, 2, 4]) { const v = cleanLap(await read(w, bwCell(img, b.best, scale))); if (!time) time = v; if (okLap(v)) { time = v; break; } }
  await w.setParameters({ tessedit_pageseg_mode: PSM_LINE, tessedit_char_whitelist: "" });
  const name = cleanName(await read(w, cell(img, b.drv)));
  onProgress?.(3, 3);
  if (pos !== "" && pos !== "1") return base;   // la prima riga visibile non è la pole
  return { ...base, pole: name ? { name, time: okLap(time) ? time : "" } : null };
}

// Premi di fine gara: per ogni riquadro utile si rilegge la sua colonna da sola (più ingrandita) e si tengono
// tutte le righe trovate; quale sia il nome del pilota lo decide il confronto con gli iscritti.
async function readAwards(img: HTMLImageElement, w: Worker, words: Word[], cols: AwardColumn[],
  onProgress?: (done: number, total: number) => void, ai?: AiReader): Promise<OcrResult> {
  let out = { winner: [] as string[], fastest: [] as string[], dotd: [] as string[] };
  const useful = cols.filter((c) => c.key === "winner" || c.key === "fastest" || c.key === "dotd");
  await w.setParameters({ tessedit_pageseg_mode: PSM_SPARSE, tessedit_char_whitelist: "" });
  for (let i = 0; i < useful.length; i++) {
    const c = useful[i];
    const top = c.heading.length ? Math.max(...c.heading.map((x) => x.y1)) : c.box[1];
    const box: Box = [c.box[0], top, c.box[2], img.naturalHeight];
    const r = await w.recognize(cell(img, box));
    const crop: Word[] = r.data.words.map((x) => ({ t: x.text, x0: box[0] + x.bbox.x0 / 3, y0: box[1] + x.bbox.y0 / 3, x1: box[0] + x.bbox.x1 / 3, y1: box[1] + x.bbox.y1 / 3 }));
    const lines = [...awardLines(crop, { ...c, heading: [] }), ...awardLines(words, c)];
    out[c.key as keyof typeof out] = [...new Set(lines)];
    onProgress?.(i + 1, useful.length);
  }
  const notes: string[] = [];
  // l'IA solo se nel riquadro del pilota del giorno non si legge niente
  const r = ai && !out.dotd.length ? await startAi(ai, "awards", jpeg(img, [0, 0, img.naturalWidth, img.naturalHeight], 1600)) : null;
  if (r?.ok) out = applyAiAwards(out, r.data as AiAwards);
  else if (r) notes.push(`Controllo con l'IA non disponibile per i premi: ${r.error}. Usata solo la lettura sul dispositivo.`);
  return { format: "game", kind: "awards", series: null, gp: null, rows: [], pole: null, fastestLap: null, driverOfTheRace: out.dotd[0] ?? null, awards: out, notes };
}

// Solo le scritte chiare (bianche) diventano nere su fondo bianco: il resto (sfondi, foto, colori) sparisce
function brightOnly(img: HTMLImageElement, thr = 200): HTMLCanvasElement {
  const c = whole(img);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] > thr ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

function whole(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c;
}

// Luminosità massima di una colonna di pixel tra y0 e y1 (per trovare dove inizia il nome)
const colCache = new WeakMap<HTMLImageElement, { data: Uint8ClampedArray; w: number }>();
function columnMax(img: HTMLImageElement, x: number, y0: number, y1: number): number {
  let c = colCache.get(img);
  if (!c) {
    const cv = whole(img);
    c = { data: cv.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height).data, w: cv.width };
    colCache.set(img, c);
  }
  let m = 0;
  for (let y = Math.max(0, Math.round(y0)); y < Math.round(y1); y++) {
    const i = (y * c.w + Math.round(x)) * 4;
    const v = 0.299 * c.data[i] + 0.587 * c.data[i + 1] + 0.114 * c.data[i + 2];
    if (v > m) m = v;
  }
  return m;
}

// Quanti pixel viola ci sono nel riquadro (giro più veloce)
function purpleCount(img: HTMLImageElement, b: Box): number {
  const [x0, y0, x1, y1] = b.map(Math.round) as Box;
  const c = document.createElement("canvas");
  c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (isPurple(d[i], d[i + 1], d[i + 2])) n++;
  return n;
}

async function readGameTable(img: HTMLImageElement, w: Worker, words: Word[], hd: NonNullable<ReturnType<typeof findHeader>>,
  onProgress?: (done: number, total: number) => void, ai?: AiReader): Promise<OcrResult> {
  const { ys, pitch } = findRows(words, hd, img.naturalHeight);
  if (!ys.length) throw new Error("Tabella trovata, ma nessuna riga leggibile.");
  const boxes = ys.map((y) => {
    const b = cellBoxes(hd, y, pitch);
    b.drv[0] = nameStart(hd, pitch, (x) => columnMax(img, x, y - pitch * 0.3, y + pitch * 0.3));
    return b;
  });
  const total = ys.length * 7;
  let done = 0;
  const tick = () => onProgress?.(++done, total);
  type K = keyof (typeof boxes)[number];
  // nomi e scuderie: testo libero
  const text = async (k: K) => {
    await w.setParameters({ tessedit_pageseg_mode: PSM_LINE, tessedit_char_whitelist: "" });
    const out: string[] = [];
    for (const b of boxes) { out.push(await read(w, cell(img, b[k]))); tick(); }
    return out;
  };
  // numeri e tempi: immagine in bianco e nero con margine; se la lettura non ha la forma attesa
  // si riprova con un altro ingrandimento (3, poi 2, poi 4)
  const strict = async (k: K, wl: string, fix: (t: string, i: number) => string, ok: (v: string, i: number) => boolean) => {
    await w.setParameters({ tessedit_pageseg_mode: PSM_BLOCK, tessedit_char_whitelist: wl });
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      let first = "";
      for (const scale of [3, 2, 4]) {
        const v = fix(await read(w, bwCell(img, boxes[i][k], scale)), i);
        if (scale === 3) first = v;
        if (ok(v, i)) { first = v; break; }
      }
      out.push(first); tick();
    }
    return out;
  };
  const drv = await text("drv");
  const team = await text("team");
  const pos = await strict("pos", "0123456789", digits, okNum);
  const position = assignPositions(pos);
  const grid = await strict("grid", "0123456789", digits, okNum);
  const pit = await strict("pit", "0123456789", digits, okNum);
  // la colonna PTI. non si legge: i punti li calcola il regolamento DSP (scelta del 10/12/2026)
  const pts = boxes.map(() => "");
  const best = await strict("best", "0123456789:.,", cleanLap, okLap);
  // tempo, oppure la penalità che il gioco mostra al suo posto ("x1 (+3 sec.)"): la penalità si legge meglio a scala 2
  const TIME_WL = "0123456789:.,+ giroGIRORITSQNPDFLAPlapx()sec";
  const time: string[] = [], penalty: string[] = [];
  await w.setParameters({ tessedit_pageseg_mode: PSM_BLOCK, tessedit_char_whitelist: TIME_WL });
  for (let i = 0; i < boxes.length; i++) {
    const first = position[i] === 1;
    let gap = "", pen = "";
    for (const scale of [3, 2, 4]) {
      const raw = await read(w, bwCell(img, boxes[i].time, scale));
      if (parsePenalty(raw)) { pen = parsePenalty(scale === 2 ? raw : await read(w, bwCell(img, boxes[i].time, 2))); gap = ""; break; }
      const v = cleanTime(raw, first);
      if (scale === 3) gap = v;
      if (okTime(v, first)) { gap = v; break; }
    }
    // mai la penalità al posto del distacco: una lettura con due "+" ("+1+5.") è una penalità letta male
    if (!pen && !okTime(gap, first) && /\+.*\+/.test(gap)) { pen = "+? Sec"; gap = ""; }
    time.push(gap); penalty.push(pen); tick();
  }
  // distacchi fuori ordine rispetto ai vicini (una cifra letta male): si rileggono con altri ingrandimenti
  // e si tiene la lettura che sta tra il distacco di chi precede e quello di chi segue
  const bad = gapOutliers(time, position);
  for (const i of bad) {
    const [lo, hi] = gapBounds(time, position, i, bad);
    for (const scale of [2, 4, 5, 2.5, 3.5]) {
      const v = cleanTime(await read(w, bwCell(img, boxes[i].time, scale)), position[i] === 1);
      const ms = gapMs(v, position[i] === 1);
      if (ms !== null && ms >= lo && ms <= hi) { time[i] = v; break; }
    }
  }
  await w.setParameters({ tessedit_pageseg_mode: PSM_LINE, tessedit_char_whitelist: "" });

  const purple = boxes.map((b) => purpleCount(img, b.best));
  const area = (pitch * 0.84) * (hd.time.x0 - hd.best.x0);
  const maxP = Math.max(...purple);
  let rows: OcrRow[] = trimInvalidTail(ys.map((_, i) => ({
    pos: position[i],
    driver: cleanName(drv[i]),
    wildCard: false,
    team: cleanTeam(team[i]),
    grid: grid[i],
    pit: pit[i],
    penalty: penalty[i],
    gap: time[i],
    points: pts[i],
    bonus: "",
    best: best[i],
    fastest: maxP > area * 0.01 && purple[i] === maxP,
  })));
  const { kind, series, gp } = parseTitle(words, hd);
  const notes: string[] = [];
  // l'IA (ritaglio della tabella con le intestazioni) solo se la lettura sul dispositivo ha dubbi
  const why = ai ? needsAiCheck(rows, ys.length) : [];
  const r = ai && why.length ? await startAi(ai, "race", jpeg(img, [hd.pos.x0 - pitch * 0.6, hd.pos.y0 - pitch * 0.5, hd.pts.x1 + pitch * 0.6, ys[ys.length - 1] + pitch * 0.6], 2000)) : null;
  if (r?.ok && Array.isArray(r.data.rows)) {
    const m = applyAiRows(rows, r.data.rows as AiRow[], r.model);
    rows = m.rows; notes.push(...m.notes);
  } else if (r) notes.push(`Controllo con l'IA non disponibile: ${r.ok ? "risposta vuota" : r.error}. Usata solo la lettura sul dispositivo.`);
  const fl = rows.find((r) => r.fastest);
  const pole = rows.find((r) => r.grid === "1");
  return {
    format: "game", kind, series, gp, rows,
    pole: pole ? { name: pole.driver, time: "" } : null,           // nella schermata non c'è il tempo della pole
    fastestLap: fl ? { name: fl.driver, time: fl.best ?? "" } : null,
    driverOfTheRace: null,
    notes,
  };
}

// Ritaglio come JPEG (lato lungo al massimo maxSide px), per l'IA
function jpeg(img: HTMLImageElement, b: Box, maxSide: number): string {
  const x0 = Math.max(0, Math.round(b[0])), y0 = Math.max(0, Math.round(b[1]));
  const x1 = Math.min(img.naturalWidth, Math.round(b[2])), y1 = Math.min(img.naturalHeight, Math.round(b[3]));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x0, y0, w, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.92);
}

// Chiamata all'IA che non fa mai fallire la lettura: errore o attesa oltre 45 s = solo OCR
function startAi(ai: AiReader, kind: "race" | "awards" | "screen", image: string): ReturnType<AiReader> {
  const timeout = new Promise<{ ok: false; error: string }>((ok) => setTimeout(() => ok({ ok: false, error: "nessuna risposta in tempo" }), 45_000));
  return Promise.race([ai(kind, image).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) })), timeout]);
}

async function readDspLayout(img: HTMLImageElement, w: Worker, onProgress?: (done: number, total: number) => void): Promise<OcrResult> {
  const W = img.naturalWidth, H = img.naturalHeight;
  const lay = H / W > 0.72 ? LAYOUTS[0] : LAYOUTS[1];
  const sx = W / lay.w, sy = H / lay.h;
  const box = (x0: number, y0: number, x1: number, y1: number): Box => [x0 * sx, y0 * sy, x1 * sx, y1 * sy];
  const rowBox = (i: number, col: [number, number]): Box =>
    box(col[0], lay.y0 + lay.rh * i + 2, col[1], lay.y0 + lay.rh * (i + 1) - 2);

  const total = lay.rows * 8 + 4;
  let done = 0;
  const tick = () => onProgress?.(++done, total);

  // 1) testo libero: titolo, piloti, team, piè di pagina
  await w.setParameters({ tessedit_pageseg_mode: PSM_LINE, tessedit_char_whitelist: "" });
  const title = await read(w, cell(img, box(...lay.title))); tick();
  if (!/RESULT|RISULTAT|RACE|SPRINT|GARA|ROUND|GRAND|PRIX|\bGP\b|F[123]\b/i.test(title)) throw new Error(NOT_RECOGNIZED);
  const drv: string[] = [], team: string[] = [], pen: string[] = [];
  for (let i = 0; i < lay.rows; i++) {
    drv.push(await read(w, cell(img, rowBox(i, lay.cols.drv)))); tick();
    team.push(await read(w, cell(img, rowBox(i, lay.cols.team)))); tick();
    pen.push(await read(w, cell(img, rowBox(i, lay.cols.pen)))); tick();
  }
  const left = await read(w, cell(img, box(...lay.foot.left))); tick();
  const right = await read(w, cell(img, box(...lay.foot.right))); tick();
  const bottom = await read(w, cell(img, box(...lay.foot.bottom))); tick();

  // 2) colonne numeriche, con l'elenco dei caratteri ammessi
  const num = async (col: [number, number], wl: string) => {
    await w.setParameters({ tessedit_char_whitelist: wl });
    const out: string[] = [];
    for (let i = 0; i < lay.rows; i++) { out.push(await read(w, cell(img, rowBox(i, col)))); tick(); }
    return out;
  };
  const gap = await num(lay.cols.gap, "0123456789:,.+LapDNFPSQ/- ");
  const grid = await num(lay.cols.grid, "0123456789-");
  const pit = await num(lay.cols.pit, "0123456789-");
  const pts = await num(lay.cols.pts, "0123456789");
  const bon = await num(lay.cols.bon, "+0123456789");
  await w.setParameters({ tessedit_char_whitelist: "" });

  const rows: OcrRow[] = [];
  for (let i = 0; i < lay.rows; i++) {
    const raw = drv[i].replace(/^[^A-Za-z0-9]+/, "").replace(/[|"'“”‘’]+/g, " ").trim();
    rows.push({
      driver: raw.replace(/\*/g, "").trim(),
      wildCard: raw.includes("*"),
      team: team[i],
      grid: grid[i].replace(/\D/g, ""),
      pit: pit[i].replace(/\D/g, ""),
      penalty: cleanPenalty(pen[i]),
      gap: cleanGap(gap[i], i === 0),
      points: pts[i].replace(/\D/g, ""),
      bonus: cleanBonus(bon[i]),
    });
  }

  const foot = [left, right, bottom];
  const find = (re: RegExp) => {
    for (const t of foot) { const m = re.exec(t); if (m) return m; }
    return null;
  };
  const fl = find(/Fastest\s*Lap\s*:?\s*(.+?)\s+(\d{1,2}[:.]\d{2}[,.:]\d{3})/i);
  const pole = find(/Pole\s*Position\s*:?\s*(.+?)\s+(\d{1,2}[:.]\d{2}[,.:]\d{3})/i);
  const dotr = find(/Driver\s*of\s*The\s*Race\s*:?\s*(.+)$/i);

  return {
    format: "dsp",
    kind: /SPRINT/i.test(title) ? "sprint" : /RACE/i.test(title) ? "race" : null,
    series: null,
    gp: gpOfTitle(title),
    rows,
    pole: pole ? { name: pole[1].trim(), time: pole[2] } : null,
    fastestLap: fl ? { name: fl[1].trim(), time: fl[2] } : null,
    driverOfTheRace: dotr ? dotr[1].trim() : null,
  };
}

// "+" letto a volte come "4" o "#": "411,335" -> "+11,335"
function cleanGap(t: string, first: boolean): string {
  let s = t.replace(/\s+/g, " ").trim().toUpperCase();
  if (/^(DNF|DNP|DSQ)$/.test(s.replace(/[^A-Z]/g, ""))) return s.replace(/[^A-Z]/g, "");
  if (/LAP/.test(s)) { const n = /(\d+)/.exec(s); return `+${n ? n[1] : "1"} Lap`; }
  if (first) return s.replace(/^[+#4](?=\d{1,2}[:.]\d{2})/, "");
  if (/^[#4*]\d/.test(s) && !/^\d{1,2}[:.,]\d/.test(s)) s = "+" + s.slice(1);
  if (/^\d/.test(s) && !s.startsWith("+")) s = "+" + s;
  return s;
}
function cleanBonus(t: string): string {
  const s = t.replace(/\s/g, "");
  if (!s || s === "4" || s === "+") return "";   // "+" da solo, letto a volte come "4"
  const m = /(\d)$/.exec(s);
  return m ? `+${m[1]}` : "";
}
// Penalità del gioco: "+5 Sec", "+10 Sec"... (la S viene letta a volte come 5: "+105ec" -> "+10 Sec")
function cleanPenalty(t: string): string {
  if (/DSQ/i.test(t)) return "DSQ";
  const d = (/(\d+)/.exec(t) ?? [])[1];
  if (!d) return "";
  const n = d.startsWith("5") ? "5" : d.slice(0, 2);
  return `+${n} Sec`;
}
