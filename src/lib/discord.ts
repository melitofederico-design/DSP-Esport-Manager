import { FONT, FOOTER_H, FRAME, drawBorder, drawFooter, drawHeader, loadBrand, loadFonts, loadImage, newCanvas } from "./exportFrame";
import { textOn } from "./color";
import type { Table } from "./exporter";
import { supabase } from "./supabase";
import type { Topic } from "./tables";
import { tr, trTable } from "./i18n";
import { renderStandingsCanvas } from "./standingsImage";

export type Channel = { id: string; name: string; topics: Topic[] };

export async function listChannels(): Promise<Channel[]> {
  const { data, error } = await supabase.rpc("discord_channel_list");
  if (error) throw new Error(error.message);
  return (data ?? []) as Channel[];
}

// Testo del messaggio: titolo in grassetto + sottotitolo (le tabelle vanno nell'immagine)
export const defaultMessage = (t: Table) => `**${tr(t.title)}**${t.subtitle ? `\n${tr(t.subtitle)}` : ""}`;

// ---------------------------------------------------------------------------
// Immagine PNG in stile DSP (tema chiaro, telaio comune a tutte le esportazioni)
// ---------------------------------------------------------------------------
const C = { text: FRAME.ink, muted: FRAME.muted, accent: FRAME.accent, line: FRAME.line };

function fit(ctx: CanvasRenderingContext2D, s: string, max: number): string {
  if (ctx.measureText(s).width <= max) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > max) out = out.slice(0, -1);
  return `${out}…`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Colori del podio (uguali in immagini, PDF e app)
export const PODIUM: Record<number, { bg: string; fg: string }> = {
  1: { bg: "#e8b923", fg: "#1b1400" }, 2: { bg: "#c4ccd6", fg: "#13161b" }, 3: { bg: "#cd7f32", fg: "#1b0d00" },
};
const hex = (c?: string | null) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? (c.startsWith("#") ? c : `#${c}`) : null);
// righe sul colore del team: tinta chiara per mantenere leggibile il testo nero
const tint = (c: string, k = 0.78) => { const n = parseInt(c.slice(1), 16); const m = (v: number) => Math.round(v + (255 - v) * k); return `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`; };

async function renderTableCanvas(t0: Table, logo?: string): Promise<HTMLCanvasElement> {
  if (t0.sheet) return renderStandingsCanvas(t0.sheet, logo);   // classifica gara per gara: piloti oppure costruttori
  const t = trTable(t0);
  await loadFonts();
  const [brand, cat] = await Promise.all([loadBrand(), logo ? loadImage(logo) : Promise.resolve(null)]);

  const pad = 40, rowH = 42, theadH = 44;
  const measure = document.createElement("canvas").getContext("2d")!;
  // larghezza delle colonne in base al contenuto (con un minimo e un massimo)
  const widths = t.columns.map((c, i) => {
    measure.font = `800 14px ${FONT}`;
    let w = measure.measureText(c.toUpperCase()).width;
    measure.font = `600 18px ${FONT}`;
    t.rows.forEach((r) => { w = Math.max(w, measure.measureText(String(r[i] ?? "")).width + (i === t.colorCol ? 24 : i === t.teamCol ? 18 : 0)); });
    return Math.min(Math.max(w + 28, 60), i === t.colorCol ? 300 : 340);
  });
  const tableW = widths.reduce((a, b) => a + b, 0);
  const W = Math.max(1000, tableW + pad * 2);
  const headH = 26 + 84;
  const subH = t.subtitle ? 50 : 14;
  const body = theadH + Math.max(1, t.rows.length) * rowH;
  const H = headH + subH + body + 28 + FOOTER_H;
  const { cv: canvas, ctx } = newCanvas(W, H);

  drawHeader(ctx, W, pad, brand, cat, t.title);
  if (t.subtitle) {
    ctx.font = `700 17px ${FONT}`; ctx.textAlign = "left";
    ctx.fillStyle = C.text; ctx.fillText(fit(ctx, t.subtitle.toUpperCase(), W - pad * 2), pad, headH + 28);
  }

  // tabella
  const left = (W - tableW) / 2;
  let y = headH + subH;
  ctx.fillStyle = C.text; ctx.fillRect(left, y, tableW, theadH);
  ctx.font = `800 14px ${FONT}`; ctx.fillStyle = "#fff"; ctx.textAlign = "left";
  let cx = left;
  t.columns.forEach((c, i) => { ctx.fillText(fit(ctx, c.toUpperCase(), widths[i] - 16), cx + 12, y + theadH / 2); cx += widths[i]; });
  y += theadH;

  t.rows.forEach((r, ri) => {
    const rc = hex(t.colors?.[ri]);
    ctx.fillStyle = rc && t.colorCol === undefined && t.teamCol === undefined ? tint(rc, 0.85) : ri % 2 === 1 ? "#f5f5f5" : "#ffffff";
    ctx.fillRect(left, y, tableW, rowH);
    ctx.fillStyle = C.line; ctx.fillRect(left, y + rowH - 1, tableW, 1);
    cx = left;
    r.forEach((v, i) => {
      const s = v === null || v === undefined ? "" : String(v);
      const color = hex(t.colors?.[ri]);
      const pod = i === t.posCol ? PODIUM[Number(s)] : undefined;
      if (i === t.posCol && s) {
        // posizione: quadrato nero (oro / argento / bronzo sul podio)
        ctx.fillStyle = pod ? pod.bg : C.text; ctx.fillRect(cx + 10, y + 7, 34, rowH - 14);
        ctx.fillStyle = pod ? pod.fg : "#fff"; ctx.font = `800 17px ${FONT}`; ctx.textAlign = "center";
        ctx.fillText(s, cx + 27, y + rowH / 2 + 1); ctx.textAlign = "left";
      } else if (i === t.colorCol && color) {
        // pilota (o team) sul colore della vettura
        ctx.font = `700 17px ${FONT}`;
        const label = fit(ctx, s, widths[i] - 30);
        const w = ctx.measureText(label).width + 20;
        ctx.fillStyle = color;
        roundRect(ctx, cx + 6, y + 6, w, rowH - 12, 7); ctx.fill();
        ctx.fillStyle = textOn(color) ?? C.text;
        ctx.fillText(label, cx + 16, y + rowH / 2 + 1);
      } else if (i === t.teamCol && color && s) {
        // team: barretta del colore del team
        ctx.fillStyle = color; ctx.fillRect(cx + 10, y + 9, 6, rowH - 18);
        ctx.font = `600 18px ${FONT}`; ctx.fillStyle = C.text;
        ctx.fillText(fit(ctx, s, widths[i] - 32), cx + 26, y + rowH / 2 + 1);
      } else {
        ctx.font = i === 0 ? `800 18px ${FONT}` : `600 18px ${FONT}`;
        ctx.fillStyle = /^(DNF|DNP|DSQ)$/.test(s) ? C.muted : C.text;
        ctx.fillText(fit(ctx, s, widths[i] - 20), cx + 12, y + rowH / 2 + 1);
      }
      cx += widths[i];
    });
    y += rowH;
  });
  if (t.rows.length === 0) { ctx.fillStyle = C.muted; ctx.font = `500 17px ${FONT}`; ctx.fillText(tr("Nessun dato."), left + 12, y + rowH / 2); y += rowH; }

  drawFooter(ctx, W, pad, H - FOOTER_H, brand);
  drawBorder(ctx, W, H);
  return canvas;
}

const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Immagine non creata"))), "image/png"));

// Ogni tabella ha la sua immagine; se piloti e costruttori sono chiesti insieme (classifica senza "only")
// l'immagine combinata si disegna una volta sola
const forImages = (tables: Table[]) => { let seen = false; return tables.filter((t) => { if (!t.sheet || t.sheet.only) return true; if (seen) return false; seen = true; return true; }); };

export async function renderTablePng(t: Table, logo?: string): Promise<Blob> {
  return toPng(await renderTableCanvas(t, logo));
}

// Pagine del PDF (una per tabella, come la stampa): JPEG su fondo bianco, per lib/pdf.ts
export async function renderPdfPages(tables: Table[], logo?: string): Promise<{ jpeg: Uint8Array; width: number; height: number }[]> {
  const out = [];
  for (const t of forImages(tables)) {
    const c = await renderTableCanvas(t, logo);
    const flat = document.createElement("canvas");
    flat.width = c.width; flat.height = c.height;
    const ctx = flat.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(c, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => flat.toBlob((b) => (b ? resolve(b) : reject(new Error("Pagina non creata"))), "image/jpeg", 0.92));
    out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height });
  }
  return out;
}

// Più tabelle una sotto l'altra in un'unica immagine (es. "Gara + classifiche")
export async function renderTablesPng(tables: Table[], logo?: string): Promise<Blob> {
  tables = forImages(tables);
  if (tables.length === 1) return renderTablePng(tables[0], logo);
  const parts = await Promise.all(tables.map((t) => renderTableCanvas(t, logo)));
  const gap = 24 * 2;
  const W = Math.max(...parts.map((c) => c.width));
  const H = parts.reduce((a, c) => a + c.height, 0) + gap * (parts.length - 1);
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  let y = 0;
  parts.forEach((c, i) => {
    ctx.drawImage(c, Math.round((W - c.width) / 2), y);
    y += c.height;
    if (i < parts.length - 1) { y += gap; }
  });
  return toPng(out);
}

// ---------------------------------------------------------------------------
// Invio tramite la funzione server (l'indirizzo del canale resta sul server)
// ---------------------------------------------------------------------------
export async function postToDiscord(channelId: string, title: string, content: string, image?: Blob | Blob[], names?: string[]): Promise<void> {
  const form = new FormData();
  form.append("channel_id", channelId);
  form.append("title", title);
  form.append("content", content);
  const images = image ? (Array.isArray(image) ? image : [image]) : [];
  images.forEach((b, i) => {
    const n = (names?.[i] ?? title).replace(/[^\w-]+/g, "_").slice(0, 60) || `dsp_${i + 1}`;
    form.append("file", new File([b], `${n}.png`, { type: "image/png" }));
  });
  const { data, error } = await supabase.functions.invoke("discord-post", { body: form });
  if (error) {
    // il messaggio d'errore vero sta nel corpo della risposta
    let text = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* resta il messaggio generico */ }
    throw new Error(text);
  }
  if (!(data as { ok?: boolean })?.ok) throw new Error((data as { error?: string })?.error ?? "Invio non riuscito");
}

// Più tabelle nello stesso messaggio: un'immagine per tabella (es. risultato + classifiche)
export async function publishTables(channelIds: string[], tables: Table[], content: string, logo?: string): Promise<{ ok: string[]; failed: string[] }> {
  tables = forImages(tables);
  const pngs = await Promise.all(tables.map((t) => renderTablePng(t, logo)));
  const chans = await listChannels();
  const out = { ok: [] as string[], failed: [] as string[] };
  for (const id of channelIds) {
    const name = chans.find((c) => c.id === id)?.name ?? "canale";
    try { await postToDiscord(id, tables.map((t) => t.title).join(" + "), content, pngs, tables.map((t) => t.title)); out.ok.push(name); }
    catch (e) { out.failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return out;
}

// Pubblica la stessa tabella in tutti i canali scelti
export async function publishTable(channelIds: string[], t: Table, content: string, logo?: string): Promise<{ ok: string[]; failed: string[] }> {
  const png = await renderTablePng(t, logo);
  const chans = await listChannels();
  const out = { ok: [] as string[], failed: [] as string[] };
  for (const id of channelIds) {
    const name = chans.find((c) => c.id === id)?.name ?? "canale";
    try { await postToDiscord(id, t.title, content, png); out.ok.push(name); }
    catch (e) { out.failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return out;
}
