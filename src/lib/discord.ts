import wordmark from "../assets/dsp-logo-testo.jpg";
import { textOn } from "./color";
import type { Table } from "./exporter";
import { itDate } from "./options";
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
// Immagine PNG in stile DSP (tema scuro), con i piloti sul colore della vettura
// ---------------------------------------------------------------------------
const C = { bg: "#111317", panel: "#191c22", band: "#1f232b", line: "#2a2e37", text: "#e8eaee", muted: "#9aa1ae", accent: "#ff6a3d" };
const FONT = `"Inter", "Segoe UI", system-ui, sans-serif`;
const DISPLAY = `"Space Grotesk", "Segoe UI", system-ui, sans-serif`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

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

async function renderTableCanvas(t0: Table, logo?: string): Promise<HTMLCanvasElement> {
  if (t0.sheet) return renderStandingsCanvas(t0.sheet, logo);   // classifica: stesso disegno per piloti e costruttori
  const t = trTable(t0);
  await Promise.all([
    document.fonts.load(`500 18px ${FONT}`), document.fonts.load(`600 18px ${FONT}`), document.fonts.load(`700 30px ${DISPLAY}`),
  ]).catch(() => undefined);
  const [mark, cat] = await Promise.all([loadImage(wordmark), logo ? loadImage(logo) : Promise.resolve(null)]);

  const scale = 2;                    // immagine nitida anche su schermi ad alta densità
  const pad = 32, rowH = 40, headH = 120, theadH = 40, footH = 44;
  const measure = document.createElement("canvas").getContext("2d")!;
  // larghezza delle colonne in base al contenuto (con un minimo e un massimo)
  const widths = t.columns.map((c, i) => {
    measure.font = `600 14px ${FONT}`;
    let w = measure.measureText(c.toUpperCase()).width;
    measure.font = `500 17px ${FONT}`;
    t.rows.forEach((r) => { w = Math.max(w, measure.measureText(String(r[i] ?? "")).width + (i === t.colorCol ? 24 : i === t.teamCol ? 18 : 0)); });
    return Math.min(Math.max(w + 28, 56), i === t.colorCol ? 300 : 340);
  });
  const tableW = widths.reduce((a, b) => a + b, 0);
  const W = Math.max(900, tableW + pad * 2);
  const H = headH + theadH + Math.max(1, t.rows.length) * rowH + footH + pad;

  const canvas = document.createElement("canvas");
  canvas.width = W * scale; canvas.height = H * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.textBaseline = "middle";

  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.accent; ctx.fillRect(0, 0, W, 5);

  // intestazione: logo DSP, titolo, logo categoria
  let x = pad;
  if (mark) { const h = 64, w = (mark.width / mark.height) * h; roundRect(ctx, x, 26, w, h, 10); ctx.save(); ctx.clip(); ctx.drawImage(mark, x, 26, w, h); ctx.restore(); x += w + 22; }
  ctx.fillStyle = C.text; ctx.font = `700 30px ${DISPLAY}`;
  ctx.fillText(fit(ctx, t.title, W - x - pad - 110), x, 48);
  if (t.subtitle) { ctx.fillStyle = C.muted; ctx.font = `500 16px ${FONT}`; ctx.fillText(fit(ctx, t.subtitle, W - x - pad - 110), x, 80); }
  if (cat) { const h = 64, w = (cat.width / cat.height) * h; ctx.drawImage(cat, W - pad - w, 26, w, h); }

  // tabella
  const left = (W - tableW) / 2;
  let y = headH;
  ctx.fillStyle = C.panel; roundRect(ctx, left - 8, y, tableW + 16, theadH + Math.max(1, t.rows.length) * rowH + 8, 12); ctx.fill();
  ctx.font = `600 14px ${FONT}`; ctx.fillStyle = C.muted;
  let cx = left;
  t.columns.forEach((c, i) => { ctx.fillText(fit(ctx, c.toUpperCase(), widths[i] - 16), cx + 12, y + theadH / 2); cx += widths[i]; });
  ctx.fillStyle = C.line; ctx.fillRect(left, y + theadH - 1, tableW, 1);
  y += theadH;

  t.rows.forEach((r, ri) => {
    if (ri % 2 === 1) { ctx.fillStyle = C.band; ctx.fillRect(left, y, tableW, rowH); }
    cx = left;
    r.forEach((v, i) => {
      const s = v === null || v === undefined ? "" : String(v);
      const color = hex(t.colors?.[ri]);
      const pod = i === t.posCol ? PODIUM[Number(s)] : undefined;
      if (pod) {
        // posizione sul podio: cerchio oro / argento / bronzo
        ctx.fillStyle = pod.bg; ctx.beginPath(); ctx.arc(cx + 26, y + rowH / 2, 14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pod.fg; ctx.font = `700 16px ${FONT}`; ctx.textAlign = "center";
        ctx.fillText(s, cx + 26, y + rowH / 2 + 1); ctx.textAlign = "left";
      } else if (i === t.colorCol && color) {
        // pilota (o team) sul colore della vettura
        ctx.font = `600 16px ${FONT}`;
        const label = fit(ctx, s, widths[i] - 30);
        const w = ctx.measureText(label).width + 20;
        ctx.fillStyle = color;
        roundRect(ctx, cx + 6, y + 6, w, rowH - 12, 7); ctx.fill();
        ctx.fillStyle = textOn(color) ?? C.text;
        ctx.fillText(label, cx + 16, y + rowH / 2 + 1);
      } else if (i === t.teamCol && color && s) {
        // team: barretta del colore del team
        ctx.fillStyle = color; roundRect(ctx, cx + 10, y + 10, 5, rowH - 20, 2); ctx.fill();
        ctx.font = `500 17px ${FONT}`; ctx.fillStyle = C.text;
        ctx.fillText(fit(ctx, s, widths[i] - 32), cx + 24, y + rowH / 2 + 1);
      } else {
        ctx.font = i === 0 ? `600 17px ${FONT}` : `500 17px ${FONT}`;
        ctx.fillStyle = /^(DNF|DNP|DSQ)$/.test(s) ? C.muted : C.text;
        ctx.fillText(fit(ctx, s, widths[i] - 20), cx + 12, y + rowH / 2 + 1);
      }
      cx += widths[i];
    });
    y += rowH;
  });
  if (t.rows.length === 0) { ctx.fillStyle = C.muted; ctx.font = `500 17px ${FONT}`; ctx.fillText(tr("Nessun dato."), left + 12, y + rowH / 2); y += rowH; }

  ctx.fillStyle = C.muted; ctx.font = `500 14px ${FONT}`;
  ctx.fillText(`DSP eSport Community · ${itDate(new Date().toISOString().slice(0, 10))}`, pad, H - footH / 2 - 6);
  return canvas;
}

const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Immagine non creata"))), "image/png"));

// Piloti e costruttori escono nella stessa immagine: se ci sono entrambe le classifiche se ne disegna una sola
const forImages = (tables: Table[]) => { let seen = false; return tables.filter((t) => { if (!t.sheet) return true; if (seen) return false; seen = true; return true; }); };

export async function renderTablePng(t: Table, logo?: string): Promise<Blob> {
  return toPng(await renderTableCanvas(t, logo));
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
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  let y = 0;
  parts.forEach((c, i) => {
    ctx.drawImage(c, Math.round((W - c.width) / 2), y);
    y += c.height;
    if (i < parts.length - 1) { ctx.fillStyle = C.accent; ctx.fillRect(0, y + gap / 2 - 2, W, 4); y += gap; }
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
