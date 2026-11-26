import mascot from "../assets/dsp-logo-mascotte.jpg";
import wordmark from "../assets/dsp-logo-testo.jpg";
import trackTitan from "../assets/sponsors/track-titan.png";
import directDrive from "../assets/sponsors/directdrive.png";

// Telaio comune di tutte le immagini esportate (tema chiaro DSP): cornice nera, titolo arancione e nero con
// fascia a strisce, piè di pagina con mascotte e sponsor. Lo usano classifiche, risultati, calendario,
// decisioni e comunicati, così sono tutti uguali.
export const FRAME = { ink: "#111111", accent: "#ee5a1b", line: "#d7d7d7", muted: "#555555", paper: "#ffffff" };
export const FONT = `"Inter", "Segoe UI", system-ui, sans-serif`;
export const DISPLAY = `"Space Grotesk", "Segoe UI", system-ui, sans-serif`;
export const FOOTER_H = 128;

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = src; });
}

export type Brand = { mark: HTMLImageElement | null; mascot: HTMLImageElement | null; sp1: HTMLImageElement | null; sp2: HTMLImageElement | null };
export async function loadBrand(): Promise<Brand> {
  const [m, ma, s1, s2] = await Promise.all([loadImage(wordmark), loadImage(mascot), loadImage(trackTitan), loadImage(directDrive)]);
  return { mark: m, mascot: ma, sp1: s1, sp2: s2 };
}
export async function loadFonts() {
  await Promise.all([
    document.fonts.load(`500 18px ${FONT}`), document.fonts.load(`700 18px ${FONT}`), document.fonts.load(`800 40px ${DISPLAY}`),
  ]).catch(() => undefined);
}

export function newCanvas(W: number, H: number, scale = 2) {
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(W * scale); cv.height = Math.ceil(H * scale);
  const ctx = cv.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";
  ctx.fillStyle = FRAME.paper; ctx.fillRect(0, 0, W, H);
  return { cv, ctx };
}

export function drawBorder(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.strokeStyle = FRAME.ink; ctx.lineWidth = 3; ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
}

export function drawHatch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.fillStyle = FRAME.ink;
  for (let sx = x; sx < x + w - 14; sx += 30) { ctx.beginPath(); ctx.moveTo(sx + 12, y); ctx.lineTo(sx + 28, y); ctx.lineTo(sx + 16, y + 20); ctx.lineTo(sx, y + 20); ctx.closePath(); ctx.fill(); }
}

// Intestazione: logo a sinistra (categoria o DSP), titolo "ARANCIONE nero" e fascia a strisce. Restituisce l'altezza usata.
export function drawHeader(ctx: CanvasRenderingContext2D, W: number, pad: number, brand: Brand, logo: HTMLImageElement | null, title: string, y0 = 26): number {
  const words = title.toUpperCase().split(/\s+/);
  const first = words.shift() ?? "";
  const rest = words.join(" ");
  const h = 84;
  let x = pad;
  const img = logo ?? brand.mark;
  if (img) { const w = (img.width / img.height) * h; ctx.drawImage(img, x, y0, w, h); x += w + 22; }
  let size = 46;
  const maxW = W - pad - x;
  const width = () => { ctx.font = `800 ${size}px ${DISPLAY}`; return ctx.measureText(`${first} ${rest}`).width; };
  while (width() > maxW - 60 && size > 20) size -= 2;
  ctx.font = `800 ${size}px ${DISPLAY}`; ctx.textAlign = "left";
  ctx.fillStyle = FRAME.accent; ctx.fillText(first, x, y0 + h / 2);
  const wf = ctx.measureText(`${first} `).width;
  ctx.fillStyle = FRAME.ink; ctx.fillText(rest, x + wf, y0 + h / 2);
  const end = x + wf + ctx.measureText(rest).width + 22;
  if (W - pad - end > 60) drawHatch(ctx, end, y0 + h / 2 - 10, W - pad - end);
  return h + y0;
}

// Piè di pagina: mascotte a sinistra, sponsor a destra. y = bordo superiore dell'area.
export function drawFooter(ctx: CanvasRenderingContext2D, W: number, pad: number, y: number, brand: Brand) {
  const base = y + FOOTER_H - 12;
  if (brand.mascot) { const h = 96, w = (brand.mascot.width / brand.mascot.height) * h; ctx.drawImage(brand.mascot, pad, base - h, w, h); }
  let sx = W - pad;
  [brand.sp2, brand.sp1].forEach((img) => {
    if (!img) return;
    const ar = img.width / img.height, h = Math.min(46, 200 / ar), w = ar * h;
    sx -= w; ctx.drawImage(img, sx, base - 46 + (46 - h) / 2, w, h); sx -= 14;
  });
}

// Testo a capo
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}
