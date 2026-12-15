// Confronto tra le due letture di un PNG: OCR (sul dispositivo) e IA (funzione server "png-reader").
// Regole (l'IA non decide mai da sola):
// - casella che l'OCR non legge (o legge in una forma impossibile) e l'IA sì: si prende quella dell'IA, con avviso;
// - entrambe leggibili e diverse: per il distacco si tiene quella che sta in ordine con i vicini, altrimenti
//   resta quella dell'OCR; in tutti e due i casi c'è un avviso con i due valori, da controllare sul PNG;
// - il nome letto dall'IA si usa come secondo nome per abbinare il pilota (vince il più simile a un iscritto);
// - righe che solo l'IA ha letto: si aggiungono, con avviso.
import { cleanTime, gapBounds, gapMs, gapOutliers, okLap, okNum, okTime, parsePenalty } from "./gameTable";
import { gpOfTitle } from "./gpMatch";
import type { OcrResult, OcrRow } from "./ocr";

export type AiRow = { pos?: unknown; driver?: unknown; team?: unknown; grid?: unknown; pits?: unknown; best?: unknown; time?: unknown; points?: unknown };
export type AiAwards = { winner?: unknown; fastest?: unknown; dotd?: unknown };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const int = (v: unknown) => { const s = str(v).replace(/\D/g, ""); return okNum(s) ? String(Number(s)) : ""; };

// Risposta compatta dell'IA: una riga = [pos, pilota, griglia, soste, migliore, tempo, punti, scuderia (solo schermata intera)]
export type AiRowCompact = unknown[];
const fromCompact = (a: AiRow | AiRowCompact): AiRow =>
  Array.isArray(a) ? { pos: a[0], driver: a[1], grid: a[2], pits: a[3], best: a[4], time: a[5], points: a[6], team: a[7] } : a;

// Tempo del vincitore troppo breve per una gara (meno di 10 minuti): una cifra persa, es. "4:14,475" per "44:14,475"
export function winnerTooShort(v: string): boolean {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):\d{2}[.,]\d{3}$/.exec(v);
  return !!m && !m[1] && Number(m[2]) < 10;
}
// Numeri di griglia ripetuti nella stessa schermata (due piloti non partono dalla stessa casella)
const repeatedGrids = (rows: OcrRow[]) => {
  const n = new Map<string, number>();
  rows.forEach((r) => { if (okNum(r.grid)) n.set(r.grid, (n.get(r.grid) ?? 0) + 1); });
  return new Set([...n].filter(([, c]) => c > 1).map(([g]) => g));
};

// Quando serve l'IA: solo se la lettura sul dispositivo ha dubbi (così si risparmiano tempo e richieste,
// che con il piano gratuito sono limitate al minuto). Restituisce i motivi; vuoto = lettura completa.
export function needsAiCheck(rows: OcrRow[], rowsSeen: number): string[] {
  const why: string[] = [];
  if (rows.length < rowsSeen) why.push("righe non lette");
  rows.forEach((r) => {
    const first = r.pos === 1;
    const out = /^(DNF|DSQ|DNP)$/.test(r.gap);
    if (!okNum(r.grid) || !okNum(r.pit)) why.push(`${r.pos}: numeri`);
    if (!okLap(r.best ?? "") && !out) why.push(`${r.pos}: giro migliore`);
    if (!okTime(r.gap, first) && !r.penalty) why.push(`${r.pos}: distacco`);
    if (r.driver.replace(/[^A-Za-z0-9]/g, "").length < 3) why.push(`${r.pos}: nome`);
  });
  if (gapOutliers(rows.map((r) => r.gap), rows.map((r) => r.pos ?? 0)).length) why.push("distacchi fuori ordine");
  const rep = repeatedGrids(rows);
  if (rep.size) why.push(`griglia ripetuta (${[...rep].join(", ")})`);
  const w = rows.find((r) => r.pos === 1);
  if (w && winnerTooShort(w.gap)) why.push("tempo del vincitore troppo breve");
  return why;
}

// Una riga dell'IA nella stessa forma di quelle dell'OCR
export function aiToRow(raw: AiRow | AiRowCompact): OcrRow | null {
  const a = fromCompact(raw);
  const pos = Number(int(a.pos));
  if (!pos) return null;
  const rawTime = str(a.time);
  const pen = parsePenalty(rawTime);
  const best = str(a.best).replace(/[^0-9:.,]/g, "");
  return {
    pos, driver: str(a.driver), wildCard: false, team: str(a.team),
    grid: int(a.grid), pit: int(a.pits), points: int(a.points), bonus: "",
    best: okLap(best) ? best : "",
    penalty: pen && pen !== "+? Sec" ? pen : "",
    gap: pen ? "" : cleanTime(rawTime, pos === 1),
  };
}

export function applyAiRows(ocr: OcrRow[], aiRaw: (AiRow | AiRowCompact)[], model: string): { rows: OcrRow[]; notes: string[] } {
  const ai = aiRaw.map(aiToRow).filter((x): x is OcrRow => !!x);
  if (!ai.length) return { rows: ocr, notes: [] };
  const byPos = new Map(ai.map((r) => [r.pos!, r]));
  const notes: string[] = [];
  const filled: string[] = [];
  const rows = ocr.map((r) => ({ ...r }));
  const gaps = rows.map((r) => r.gap), positions = rows.map((r) => r.pos ?? 0);
  const repeated = repeatedGrids(rows);
  rows.forEach((r, i) => {
    const a = r.pos !== undefined ? byPos.get(r.pos) : undefined;
    if (!a) return;
    if (a.driver) r.driverAlt = a.driver;
    const first = r.pos === 1;
    const field = (label: string, key: "grid" | "pit" | "points" | "best", ok: (v: string) => boolean) => {
      const o = String(r[key] ?? ""), v = String(a[key] ?? "");
      if (!v || o === v) return;
      if (!ok(o) && ok(v)) { r[key] = v; filled.push(`${r.pos} ${label}`); return; }
      if (ok(o) && ok(v)) notes.push(`Posizione ${r.pos}, ${label}: OCR "${o}", IA "${v}". Controlla sul PNG.`);
    };
    // griglia ripetuta (es. "1" letto al posto di "15"): vale quella dell'IA se nessun altro pilota parte da lì
    const gAi = String(a.grid ?? "");
    if (repeated.has(String(r.grid)) && okNum(gAi) && gAi !== r.grid && !rows.some((x, j) => j !== i && x.grid === gAi)) {
      notes.push(`Posizione ${r.pos}, griglia: letta "${r.grid}" (ripetuta), presa quella dell'IA "${gAi}". Controlla sul PNG.`);
      r.grid = gAi;
    } else field("griglia", "grid", okNum);
    field("soste", "pit", okNum);
    field("punti", "points", okNum);
    field("giro migliore", "best", okLap);
    // penalità che l'OCR non ha visto
    if (!r.penalty && a.penalty) { r.penalty = a.penalty; filled.push(`${r.pos} penalità`); }
    // distacco
    if (a.gap && a.gap !== r.gap) {
      if (!okTime(r.gap, first) && okTime(a.gap, first)) { r.gap = a.gap; filled.push(`${r.pos} distacco`); }
      else if (first && winnerTooShort(r.gap) && okTime(a.gap, true) && !winnerTooShort(a.gap)) {
        notes.push(`Tempo del vincitore: letto "${r.gap}" (troppo breve per una gara), preso quello dell'IA "${a.gap}". Controlla sul PNG.`);
        r.gap = a.gap;
      }
      else if (okTime(r.gap, first) && okTime(a.gap, first)) {
        const [lo, hi] = gapBounds(gaps, positions, i, []);
        const fits = (v: string) => { const ms = gapMs(v, first); return ms === null || (ms >= lo && ms <= hi); };
        if (!fits(r.gap) && fits(a.gap)) {
          notes.push(`Posizione ${r.pos}, distacco: OCR "${r.gap}" fuori ordine, preso quello dell'IA "${a.gap}". Controlla sul PNG.`);
          r.gap = a.gap;
        } else notes.push(`Posizione ${r.pos}, distacco: OCR "${r.gap}", IA "${a.gap}". Controlla sul PNG.`);
      }
    }
  });
  // righe della stessa schermata che l'OCR non ha letto
  const have = new Set(rows.map((r) => r.pos));
  const extra = ai.filter((a) => !have.has(a.pos) && (a.gap || a.penalty || a.best));
  extra.forEach((a) => rows.push({ ...a, driverAlt: a.driver }));
  rows.sort((x, y) => (x.pos ?? 0) - (y.pos ?? 0));
  if (extra.length) notes.push(`Righe lette solo dall'IA (${model}), posizioni ${extra.map((a) => a.pos).join(", ")}: controlla.`);
  // troppe differenze: l'elenco intero non serve, basta dire di controllare
  if (notes.length > 6) { const n = notes.length - 5; notes.splice(5, notes.length, `…e altre ${n} differenze tra OCR e IA: controlla la tabella con il PNG.`); }
  if (filled.length) notes.push(`Completato con l'IA (${model}) dove l'OCR non leggeva: ${filled.join(", ")}.`);
  return { rows, notes };
}

// Premi: il nome letto dall'IA va in cima alle righe del riquadro (pickAward sceglie il più simile a un iscritto)
export function applyAiAwards(aw: { winner: string[]; fastest: string[]; dotd: string[] }, ai: AiAwards) {
  const add = (lines: string[], v: unknown) => (str(v) ? [str(v), ...lines.filter((l) => l !== str(v))] : lines);
  return { winner: add(aw.winner, ai.winner), fastest: add(aw.fastest, ai.fastest), dotd: add(aw.dotd, ai.dotd) };
}

// Schermata intera letta dall'IA (prima lettura su Android): la risposta diventa una lettura come quella dell'OCR,
// così valgono gli stessi controlli (posizioni mancanti, griglia, distacchi, giro veloce, ruoli dei piloti).
// null = schermata non riconosciuta o risposta inutilizzabile: l'app legge allora sul dispositivo.
export function aiScreenToResult(data: Record<string, unknown>, model: string): OcrResult | null {
  const type = str(data.type).toLowerCase();
  const title = str(data.title);
  const s = /FORMULA\s*([123])\b/i.exec(title);
  const base: OcrResult = { format: "game", kind: null, series: s ? `F${s[1]}` : null, gp: gpOfTitle(title), rows: [], pole: null, fastestLap: null, driverOfTheRace: null, notes: [] };
  if (type === "race") {
    const raw = Array.isArray(data.rows) ? (data.rows as (AiRow | AiRowCompact)[]) : [];
    const byPos = new Map<number, OcrRow>();
    raw.map(aiToRow).forEach((r) => { if (r && r.driver && !byPos.has(r.pos!)) byPos.set(r.pos!, r); });
    const rows = [...byPos.values()].sort((a, b) => a.pos! - b.pos!);
    if (!rows.length) return null;
    const why = needsAiCheck(rows, rows.length);
    const notes = why.length ? [`Letto dall'IA (${model}), da controllare: ${why.slice(0, 6).join(", ")}${why.length > 6 ? "…" : ""}.`] : [];
    return { ...base, kind: /\bSPRINT\b/i.test(title) ? "sprint" : "race", rows, notes };
  }
  if (type === "qualifying") {
    const p = Array.isArray(data.pole) ? data.pole : [];
    const name = str(p[1]);
    const time = str(p[2]).replace(/[^0-9:.,]/g, "");
    return { ...base, kind: "qualifying", pole: int(p[0]) === "1" && name ? { name, time: okLap(time) ? time : "" } : null };
  }
  if (type === "awards") {
    const one = (v: unknown) => (str(v) ? [str(v)] : []);
    const awards = { winner: one(data.winner), fastest: one(data.fastest), dotd: one(data.dotd) };
    if (!awards.winner.length && !awards.dotd.length) return null;
    return { ...base, kind: "awards", awards, driverOfTheRace: awards.dotd[0] ?? null };
  }
  return null;
}
