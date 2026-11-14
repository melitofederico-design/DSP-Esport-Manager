// Lettura dei PNG dei risultati DSP ("RACE RESULTS" / "SPRINT RESULTS") direttamente sul computer:
// il riconoscimento del testo (Tesseract) gira dentro l'app, nessuna immagine viene inviata fuori.
import { createWorker, type Worker } from "tesseract.js";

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
};
export type OcrResult = {
  kind: "race" | "sprint" | null;
  rows: OcrRow[];
  pole: { name: string; time: string } | null;
  fastestLap: { name: string; time: string } | null;
  driverOfTheRace: string | null;
};

let workerPromise: Promise<Worker> | null = null;
function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    const base = new URL("./", window.location.href).href;
    workerPromise = createWorker("eng", 1, {
      workerPath: base + "ocr/worker.min.js",
      corePath: base + "ocr/",
      langPath: base + "tessdata",
      gzip: false,
      workerBlobURL: false,
      cacheMethod: "none",
    }).catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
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

export async function readResultImage(file: File, onProgress?: (done: number, total: number) => void): Promise<OcrResult> {
  const img = await loadImage(file);
  const W = img.naturalWidth, H = img.naturalHeight;
  const lay = H / W > 0.72 ? LAYOUTS[0] : LAYOUTS[1];
  const sx = W / lay.w, sy = H / lay.h;
  const box = (x0: number, y0: number, x1: number, y1: number): Box => [x0 * sx, y0 * sy, x1 * sx, y1 * sy];
  const rowBox = (i: number, col: [number, number]): Box =>
    box(col[0], lay.y0 + lay.rh * i + 2, col[1], lay.y0 + lay.rh * (i + 1) - 2);

  const w = await getWorker();
  const total = lay.rows * 8 + 4;
  let done = 0;
  const tick = () => onProgress?.(++done, total);

  // 1) testo libero: titolo, piloti, team, piè di pagina
  await w.setParameters({ tessedit_pageseg_mode: PSM_LINE, tessedit_char_whitelist: "" });
  const title = await read(w, cell(img, box(...lay.title))); tick();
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
    kind: /SPRINT/i.test(title) ? "sprint" : /RACE/i.test(title) ? "race" : null,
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
