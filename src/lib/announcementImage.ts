import type { Row } from "../components/CrudPage";
import { DISPLAY, FONT, FOOTER_H, FRAME, drawBorder, drawFooter, drawHeader, loadBrand, loadFonts, loadImage, newCanvas } from "./exportFrame";
import { itDate } from "./options";

// Tipi di comunicato (colore del chip come nell'esempio approvato)
export const ANNOUNCEMENT_KINDS: { value: string; label: string; color: string }[] = [
  { value: "info", label: "Informativo", color: "#1c9a5a" },
  { value: "regolamento", label: "Regolamento", color: "#1f5fd1" },
  { value: "penalita", label: "Penalità", color: "#ee5a1b" },
  { value: "urgente", label: "Urgente", color: "#e8202a" },
];
export const kindOf = (k: unknown) => ANNOUNCEMENT_KINDS.find((x) => x.value === k) ?? ANNOUNCEMENT_KINDS[0];

// Testo del comunicato: righe vuote = nuovo paragrafo, "- " = elenco puntato, **parola** = grassetto
type Seg = { t: string; b: boolean };
const segments = (s: string): Seg[] => s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p) => (p.startsWith("**") && p.endsWith("**") && p.length > 4 ? { t: p.slice(2, -2), b: true } : { t: p, b: false }));
type Block = { bullet: boolean; segs: Seg[] };
export function parseBody(body: string): Block[] {
  return body.replace(/\r/g, "").split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => (/^[-•]\s+/.test(l) ? { bullet: true, segs: segments(l.replace(/^[-•]\s+/, "")) } : { bullet: false, segs: segments(l) }));
}

// Riga di parole con grassetto, a capo automatico: restituisce le righe come liste di pezzi
type Piece = { t: string; b: boolean };
function layout(ctx: CanvasRenderingContext2D, segs: Seg[], size: number, maxW: number): Piece[][] {
  const words: Piece[] = [];
  segs.forEach((s) => s.t.split(/(\s+)/).forEach((w) => { if (w) words.push({ t: w, b: s.b }); }));
  const lines: Piece[][] = [[]];
  let w = 0;
  for (const p of words) {
    ctx.font = `${p.b ? 800 : 500} ${size}px ${FONT}`;
    const pw = ctx.measureText(p.t).width;
    if (w + pw > maxW && lines[lines.length - 1].length && p.t.trim()) { lines.push([]); w = 0; }
    if (!(w === 0 && !p.t.trim())) { lines[lines.length - 1].push(p); w += pw; }
  }
  return lines;
}

export type AnnouncementCtx = { categoryCode?: string; eventLabel?: string };

export async function renderAnnouncementCanvas(a: Row, ac: AnnouncementCtx = {}, logo?: string): Promise<HTMLCanvasElement> {
  await loadFonts();
  const [brand, catImg] = await Promise.all([loadBrand(), logo ? loadImage(logo) : Promise.resolve(null)]);
  const W = 1200, pad = 40, bodyW = W - pad * 2, lh = 32, size = 21;
  const k = kindOf(a.kind);
  const measure = document.createElement("canvas").getContext("2d")!;

  // titolo a capo
  measure.font = `800 38px ${DISPLAY}`;
  const titleLines = (() => { const out: string[] = []; let line = ""; String(a.title ?? "").split(/\s+/).forEach((w) => { const t = line ? `${line} ${w}` : w; if (measure.measureText(t).width > bodyW && line) { out.push(line); line = w; } else line = t; }); out.push(line); return out; })();
  const blocks = parseBody(String(a.body ?? ""));
  const laid = blocks.map((b) => ({ b, lines: layout(measure, b.segs, size, bodyW - (b.bullet ? 34 : 0)) }));
  const bodyH = laid.reduce((acc, x) => acc + x.lines.length * lh + 12, 0);
  const sig = String(a.signature ?? "");

  const headH = 26 + 84;
  const H = headH + 28 + 36 + 14 + titleLines.length * 46 + 14 + bodyH + 24 + 50 + 20 + FOOTER_H;
  const { cv, ctx } = newCanvas(W, H);

  drawHeader(ctx, W, pad, brand, catImg ?? null, "Comunicato ufficiale");

  // riga: numero · tipo · data e gara
  let y = headH + 28;
  ctx.font = `800 15px ${FONT}`; ctx.textAlign = "left";
  const chip = (text: string, bg: string, x: number) => { const w = ctx.measureText(text).width + 28; ctx.fillStyle = bg; ctx.fillRect(x, y, w, 34); ctx.fillStyle = "#fff"; ctx.fillText(text, x + 14, y + 18); return x + w + 12; };
  let x = chip(`N. ${a.number}`, FRAME.ink, pad);
  x = chip(k.label.toUpperCase(), k.color, x);
  const where = [ac.categoryCode, ac.eventLabel].filter(Boolean).join(" · ");
  ctx.fillStyle = FRAME.ink; ctx.font = `700 17px ${FONT}`;
  ctx.fillText([itDate(String(a.issued_on)).toUpperCase(), where].filter(Boolean).join(" · "), x + 6, y + 18);
  y += 34 + 14;

  // titolo
  ctx.fillStyle = FRAME.ink; ctx.font = `800 38px ${DISPLAY}`;
  titleLines.forEach((l, i) => ctx.fillText(l, pad, y + 23 + i * 46));
  y += titleLines.length * 46 + 14;

  // testo
  laid.forEach(({ b, lines }) => {
    lines.forEach((ln, i) => {
      let px = pad + (b.bullet ? 34 : 0);
      if (b.bullet && i === 0) { ctx.fillStyle = FRAME.accent; ctx.beginPath(); ctx.arc(pad + 12, y + lh / 2, 5, 0, Math.PI * 2); ctx.fill(); }
      ln.forEach((p) => {
        ctx.font = `${p.b ? 800 : 500} ${size}px ${FONT}`; ctx.fillStyle = p.b ? FRAME.ink : "#222";
        ctx.fillText(p.t, px, y + lh / 2); px += ctx.measureText(p.t).width;
      });
      y += lh;
    });
    y += 12;
  });

  // firma
  y += 12;
  ctx.fillStyle = FRAME.ink; ctx.fillRect(pad, y, bodyW, 3);
  ctx.font = `800 18px ${FONT}`; ctx.textAlign = "left"; ctx.fillText(sig, pad, y + 28);
  ctx.fillStyle = FRAME.accent; ctx.textAlign = "right"; ctx.fillText("#DSPeSport", W - pad, y + 28); ctx.textAlign = "left";

  drawFooter(ctx, W, pad, H - FOOTER_H, brand);
  drawBorder(ctx, W, H);
  return cv;
}
