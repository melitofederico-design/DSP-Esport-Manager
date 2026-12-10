// Logica della pagina "Risultati di gara" senza interfaccia: dalle righe lette nel PNG alle righe
// da controllare, e gli avvisi (mai bloccanti) mostrati prima del salvataggio.
// Separata dalla pagina per poterla verificare con i test automatici (resultImport.test.ts).
import type { Row } from "../components/CrudPage";
import { parseGap } from "./gap";
import { bestMatch, similarity, type Candidate } from "./match";
import { fixGrid, gapOutliers, okLap, okNum, okTime } from "./gameTable";
import type { OcrResult, OcrRow } from "./ocr";

// Uno o più PNG della stessa sessione (con 22 piloti la schermata del gioco ne mostra una parte:
// servono due PNG, con alcune righe in comune). Le righe si uniscono per posizione: una posizione
// che compare in entrambi i PNG si tiene una volta sola.
export type MergedRead = Pick<OcrResult, "kind" | "series" | "pole" | "fastestLap" | "driverOfTheRace" | "awards"> & { rows: OcrRow[]; notes: string[]; info?: string[] };
// Regole del punteggio che servono alla lettura: il giro veloce vale solo per chi arriva entro i primi N
// (impostazione "fastest_lap_top_n" della stagione; null = nessun limite)
export type ReadRules = { fastestTopN?: number | null };

// Punto bonus del giro veloce (regolamento DSP): solo se chi ha fatto il giro più veloce è classificato
// (non ritirato, squalificato o non partito) ed è arrivato entro i primi N. Altrimenti non va a nessuno.
const OUT_LABEL: Record<string, string> = { dnf: "ritirato", dsq: "squalificato", dnp: "non partito" };
export const outLabel = (pos: number, gap: string) => OUT_LABEL[parseGap(gap, pos === 1)?.status ?? ""] ?? `arrivato ${pos}°`;
export function fastestLapEligible(pos: number, gap: string, topN?: number | null): boolean {
  if (topN && pos > topN) return false;
  const st = parseGap(gap, pos === 1)?.status;
  return !st || st === "classified";
}

const lapMs = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})[.,](\d{3})$/.exec(t);
  return m ? (+m[1] * 60 + +m[2]) * 1000 + +m[3] : Infinity;
};

// Stessa posizione letta in due PNG: ogni dato si prende da dove è leggibile. In particolare il distacco:
// il gioco, nella colonna TEMPO, alterna ogni pochi secondi il distacco e la penalità ("x1 (+3 sec.)").
// Il distacco mostrato comprende già la penalità (la classifica è quella finale), quindi non si somma nulla:
// se in un PNG c'è la penalità e nell'altro il distacco, si tiene il distacco.
function combine(a: OcrRow, b: OcrRow): { merged: OcrRow; filled: boolean } {
  const first = a.pos === 1;
  let filled = false;
  const pick = (x: string, y: string, ok: (v: string) => boolean) => {
    if (ok(x)) return x;
    if (ok(y)) { filled = true; return y; }
    return x || y;
  };
  const merged: OcrRow = {
    ...a,
    driver: a.driver || b.driver,
    driverAlt: a.driverAlt || b.driverAlt,
    team: a.team || b.team,
    grid: pick(a.grid, b.grid, okNum),
    pit: pick(a.pit, b.pit, okNum),
    points: pick(a.points, b.points, okNum),
    best: pick(a.best ?? "", b.best ?? "", okLap),
    gap: pick(a.gap, b.gap, (v) => okTime(v, first)),
    penalty: a.penalty || b.penalty,
    fastest: !!(a.fastest || b.fastest),
  };
  return { merged, filled };
}

export function mergeReads(allReads: OcrResult[], rules: ReadRules = {}): MergedRead {
  // schermata dei premi di fine gara: si tengono le righe lette, il pilota si sceglie con pickAward
  const aw = allReads.filter((r) => r.kind === "awards" && r.awards).map((r) => r.awards!);
  const awards = aw.length ? { winner: aw.flatMap((a) => a.winner), fastest: aw.flatMap((a) => a.fastest), dotd: aw.flatMap((a) => a.dotd) } : undefined;
  const merged = { ...mergeRaceReads(allReads.filter((r) => r.kind !== "qualifying" && r.kind !== "awards"), rules), awards };
  // avvisi del confronto con l'IA, PNG per PNG
  merged.notes.push(...allReads.flatMap((r) => r.notes ?? []));
  // schermata di fine qualifiche: la pole (pilota e tempo) si prende da lì, non da "chi partiva 1° in griglia"
  const quali = allReads.filter((r) => r.kind === "qualifying");
  if (!quali.length) return merged;
  const qp = quali.find((r) => r.pole)?.pole ?? null;
  if (!qp) {
    merged.notes.push("Nella schermata delle qualifiche non si legge la 1ª posizione: carica quella con la pole in cima, oppure scegli la pole a mano.");
    return merged;
  }
  const qs = quali.map((r) => r.series).find(Boolean);
  if (qs && merged.series && qs !== merged.series) merged.notes.push(`Attenzione: la schermata delle qualifiche è di un'altra categoria (${qs}).`);
  if (merged.pole?.name && similarity(merged.pole.name, qp.name) < 0.6) {
    merged.notes.push(`Pole dalle qualifiche: ${qp.name}. In griglia partiva 1° ${merged.pole.name} (penalità in griglia?): controlla.`);
  }
  if (!qp.time) merged.notes.push("Tempo della pole non leggibile nella schermata delle qualifiche: scrivilo a mano.");
  return { ...merged, pole: qp };
}

function mergeRaceReads(reads: OcrResult[], rules: ReadRules = {}): MergedRead {
  const notes: string[] = [];
  const kinds = [...new Set(reads.map((r) => r.kind).filter(Boolean))];
  const series = [...new Set(reads.map((r) => r.series).filter(Boolean))];
  if (kinds.length > 1) notes.push("Attenzione: i PNG non sono della stessa sessione (uno è una Gara, l'altro una Sprint).");
  if (series.length > 1) notes.push(`Attenzione: i PNG sono di categorie diverse (${series.join(", ")}).`);
  const base = { kind: kinds.length === 1 ? kinds[0] : null, series: series.length === 1 ? series[0] : null, driverOfTheRace: reads.find((r) => r.driverOfTheRace)?.driverOfTheRace ?? null };

  // vecchio PNG DSP (senza posizioni): righe nell'ordine in cui sono
  if (reads.some((r) => r.rows.some((x) => x.pos === undefined))) {
    return { ...base, rows: reads.flatMap((r) => r.rows), pole: reads.find((r) => r.pole)?.pole ?? null, fastestLap: reads.find((r) => r.fastestLap)?.fastestLap ?? null, notes };
  }

  const byPos = new Map<number, OcrRow>();
  const overlapInfo: string[] = [];
  reads.forEach((r, k) => {
    let useful = 0;
    const clash: { p: number; prev: string; row: string }[] = [];
    for (const row of r.rows) {
      const p = row.pos!;
      const prev = byPos.get(p);
      if (!prev) { byPos.set(p, row); useful++; continue; }
      // stessa posizione in due PNG: deve essere lo stesso pilota. Se non lo è, la riga
      // di questo PNG è letta fuori posto: si tiene quella già letta e non si mescolano i dati.
      if (row.driver && prev.driver && similarity(row.driver, prev.driver) < 0.6) {
        clash.push({ p, prev: prev.driver, row: row.driver });
        continue;
      }
      const { merged, filled } = combine(prev, row);
      byPos.set(p, merged);
      if (filled) useful++;
      if (okTime(prev.gap, p === 1) && okTime(row.gap, p === 1) && prev.gap !== row.gap) {
        notes.push(`Posizione ${p}: distacco "${prev.gap}" in un PNG e "${row.gap}" nell'altro. Controlla quale è giusto.`);
      }
    }
    if (clash.length) {
      // righe solo spostate: il pilota c'è, ma in una posizione vicina (lettura sfasata di questo PNG)
      const near = (c: { p: number; row: string }) => [-2, -1, 1, 2].some((d) => {
        const o = byPos.get(c.p + d);
        return !!o?.driver && similarity(o.driver, c.row) >= 0.6;
      });
      const where = clash.map((c) => c.p).join(", ");
      if (clash.every(near)) {
        overlapInfo.push(`Il PNG n. ${k + 1} ripete le posizioni ${where} ma con le righe sfasate: ho tenuto i piloti dell'altro PNG.`);
      } else {
        for (const c of clash) notes.push(`Posizione ${c.p}: nei PNG c'è "${c.prev}" e "${c.row}". Controlla quale è giusto.`);
      }
    }
    if (k > 0 && useful === 0 && !clash.length) notes.push(`Il PNG n. ${k + 1} non aggiunge nulla: forse è lo stesso caricato due volte.`);
  });
  // le posizioni che mancano restano come righe vuote: così l'ordine d'arrivo salvato è giusto
  const last = Math.max(0, ...byPos.keys());
  const missing = Array.from({ length: last }, (_, i) => i + 1).filter((p) => !byPos.has(p));
  if (missing.length) notes.push(`Mancano le posizioni ${missing.join(", ")}: carica anche l'altro PNG o completale a mano.`);
  const empty = (pos: number): OcrRow => ({ pos, missing: true, driver: "", wildCard: false, team: "", grid: "", pit: "", penalty: "", gap: "", points: "", bonus: "" });
  const rows = Array.from({ length: last }, (_, i) => byPos.get(i + 1) ?? empty(i + 1));
  // controlli incrociati: griglia (numeri da 1 a N tutti diversi) e distacchi (crescono con la posizione)
  const g = fixGrid(rows.map((x) => x.grid));
  const checks: string[] = [];
  g.fixed.forEach((i) => {
    checks.push(`Posizione ${rows[i].pos}: in griglia letto "${rows[i].grid}", corretto in ${g.grids[i]} (era l'unico numero mancante). Controlla.`);
    rows[i] = { ...rows[i], grid: g.grids[i] };
  });
  if (g.doubtful.length) checks.push(`Griglia da controllare (numero ripetuto o impossibile) alle posizioni ${g.doubtful.map((i) => rows[i].pos).join(", ")}.`);
  const outOfOrder = gapOutliers(rows.map((x) => x.gap), rows.map((x) => x.pos!));
  if (outOfOrder.length) checks.push(`Distacchi non in ordine alle posizioni ${outOfOrder.map((i) => `${rows[i].pos} (${rows[i].gap})`).join(", ")}: probabilmente una cifra letta male. Controlla con il PNG.`);
  // penalità al posto del distacco in tutti i PNG: il distacco non si inventa, va scritto a mano
  const noGap = rows.filter((x) => !x.missing && x.penalty && !okTime(x.gap, x.pos === 1)).map((x) => x.pos);
  if (noGap.length) notes.push(`Posizion${noGap.length > 1 ? "i" : "e"} ${noGap.join(", ")}: nel PNG al posto del distacco c'è la penalità. Scrivi il distacco a mano (quello del gioco comprende già la penalità) oppure aggiungi uno screenshot della stessa schermata fatto qualche secondo dopo.`);

  // giro veloce: chi l'ha fatto davvero, cioè il tempo in viola (se più PNG ne segnalano uno, il più basso);
  // senza il viola (lettura dell'IA) il giro migliore più basso di tutta la classifica. Vale solo entro i primi N
  // e da classificato: se l'ha fatto un pilota più indietro o ritirato non si segna (né il tempo né il punto
  // bonus, scelta DSP del 10/12/2026). Pole: chi partiva 1° in griglia.
  const info: string[] = [...overlapInfo];
  const byLap = (a: OcrRow, b: OcrRow) => lapMs(a.best ?? "") - lapMs(b.best ?? "");
  const fl = rows.filter((r) => r.fastest).sort(byLap)[0]
    ?? rows.filter((r) => !r.missing && lapMs(r.best ?? "") < Infinity).sort(byLap)[0];
  if (fl && !fastestLapEligible(fl.pos!, fl.gap, rules.fastestTopN)) {
    info.push(`Giro più veloce di ${fl.driver} (${outLabel(fl.pos!, fl.gap)}): ${rules.fastestTopN ? `fuori dai primi ${rules.fastestTopN}` : "non classificato"}, il giro veloce non si segna (né tempo né punto bonus).`);
  }
  const flOk = fl && fastestLapEligible(fl.pos!, fl.gap, rules.fastestTopN) ? fl : null;
  const poles = rows.filter((r) => r.grid === "1");
  if (poles.length > 1) notes.push("Più piloti risultano partiti 1° in griglia: scegli la pole a mano.");
  notes.push(...checks);
  return {
    ...base, rows, notes, info,
    fastestLap: flOk ? { name: flOk.driver, time: flOk.best ?? "" } : null,
    pole: poles.length === 1 ? { name: poles[0].driver, time: "" } : null,
  };
}

export type Line = {
  id?: string; version?: number; driver_id: string; team_id: string; role: string;
  gap_text: string; grid: string; pits: string; game_penalty: string; png_points: string; notes: string;
  laps?: string;      // giri scritti a mano (ritirati o correzioni); vuoto = calcolati dai giri della gara
  read?: string;      // nome letto nel PNG, se non riconosciuto con sicurezza
};

export const emptyLine = (): Line => ({ driver_id: "", team_id: "", role: "official", gap_text: "", grid: "", pits: "", game_penalty: "", png_points: "", notes: "" });

// Soglie dell'abbinamento automatico (0 = nessuna somiglianza, 1 = identico)
export const DRIVER_SURE = 0.75;     // pilota assegnato da solo solo se così simile...
export const DRIVER_MARGIN = 0.08;   // ...e staccato almeno così dal secondo più simile
export const DRIVER_EMPTY = 0.4;     // sotto questa soglia una riga DNP è un sedile vuoto
export const TEAM_SURE = 0.6;
export const FOOTER_SURE = 0.6;      // pole, giro veloce, pilota del giorno

// Nickname e alias dei piloti; nome completo e nome breve dei team
export function driverCandidates(drivers: Row[], aliases: Row[]): Candidate<string>[] {
  return [
    ...drivers.map((d) => ({ text: d.nickname as string, value: d.id as string })),
    ...aliases.map((a) => ({ text: a.alias as string, value: a.driver_id as string })),
  ];
}
export function teamCandidates(teams: Row[]): Candidate<string>[] {
  return teams.flatMap((t) => [
    { text: t.name as string, value: t.id as string },
    ...(t.short_name ? [{ text: t.short_name as string, value: t.id as string }] : []),
  ]);
}

// Ruolo del pilota in questa gara, dalle iscrizioni della stagione (regolamento 5.3 e 5.4, migrazioni 0007 e 0008):
//  - iscritto a questa categoria come "Pilota ufficiale" -> official   (punti pilota e team)
//  - iscritto a questa categoria come "Wild card"        -> wild_card  (punti team; punti pilota accumulati, 5.4.2)
//  - iscritto a un'altra categoria della stagione        -> substitute (sostituto: solo punti team)
//  - non iscritto a nessuna categoria                    -> substitute, da controllare
// Le iscrizioni ritirate non contano.
export type RoleInfo = { role: "official" | "wild_card" | "substitute"; from?: string; unregistered?: boolean };
export function roleFor(driverId: string, categoryId: string, seasonEntries: Row[], categoryCode: (id: string) => string): RoleInfo {
  const mine = seasonEntries.filter((e) => e.driver_id === driverId && e.status !== "withdrawn");
  const here = mine.find((e) => e.category_id === categoryId);
  if (here) return { role: here.role === "wild_card" ? "wild_card" : "official" };
  const other = mine[0];
  if (other) return { role: "substitute", from: categoryCode(other.category_id as string) };
  return { role: "substitute", unregistered: true };
}

// Punti stampati nel PNG: servono solo come controllo. Se la lettura dà un numero impossibile per la
// posizione (es. "12" per un 14° o per un ritirato: errore dell'OCR) si scarta, così non nasce un falso avviso.
// Limite largo, valido anche per i vecchi PNG DSP che contano già i bonus: punti della gara per quella posizione
// + 1 pole (a qualunque posizione) + 1 giro veloce (nei primi 10); non classificato = al massimo la pole.
// Le sprint danno meno punti, quindi restano dentro il limite.
const GAME_RACE_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export function plausiblePngPoints(pts: number | null, pos: number, status: string | undefined): number | null {
  if (pts === null || isNaN(pts) || pts < 0) return null;
  const max = status && status !== "classified" ? 1 : (GAME_RACE_POINTS[pos - 1] ?? 0) + 1 + (pos <= 10 ? 1 : 0);
  return pts > max ? null : pts;
}

// Righe lette nel PNG -> righe della tabella. Un pilota viene assegnato da solo solo se il
// riconoscimento è sicuro; altrimenti resta vuoto con il nome letto, da scegliere a mano.
// roleOf: ruolo del pilota in questa gara dalle iscrizioni (vedi roleFor); la schermata del gioco non lo indica
export function ocrRowsToLines(rows: OcrRow[], driverCands: Candidate<string>[], teamCands: Candidate<string>[],
  roleOf?: (driverId: string) => string | undefined): { lines: Line[]; skipped: string[] } {
  const out: Line[] = [];
  const skipped: string[] = [];
  rows.forEach((row, i) => {
    if (row.missing) { out.push(emptyLine()); return; }          // posizione non letta in nessun PNG
    const name = row.driver.trim();
    // vecchio PNG DSP: "-" = sedile vacante. Nella schermata del gioco ogni riga è un pilota:
    // se il nome non si legge la riga resta, da completare a mano, per non spostare le posizioni
    if (row.pos === undefined && (!name || /^[-–—_.]+$/.test(name))) return;
    // nome letto dall'OCR e, se c'è, quello letto dall'IA: vale il più simile a un iscritto
    const d0 = bestMatch(name, driverCands);
    const alt = row.driverAlt?.trim();
    const d1 = alt ? bestMatch(alt, driverCands) : null;
    const d = d1 && d1.score > d0.score ? d1 : d0;
    const g = parseGap(row.gap, out.length === 0);
    if (row.pos === undefined && d.score < DRIVER_EMPTY && g?.status === "dnp") { skipped.push(`riga ${row.pos ?? i + 1}`); return; }
    const sure = d.score >= DRIVER_SURE && d.score - d.second >= DRIVER_MARGIN;
    const t = bestMatch(row.team, teamCands);
    const raw = row.points === "" ? null : Number(row.points) + (row.bonus ? Number(row.bonus.replace("+", "")) : 0);
    const pts = plausiblePngPoints(raw, row.pos ?? out.length + 1, g?.status);
    const driverId = sure ? (d.value ?? "") : "";
    out.push({
      driver_id: driverId,
      team_id: t.score >= TEAM_SURE ? (t.value ?? "") : "",
      // ruolo dalle iscrizioni (ufficiale / wild card / sostituto); vecchio PNG DSP: l'asterisco segna la wild card
      role: row.wildCard ? "wild_card" : (driverId && roleOf?.(driverId)) || "official",
      gap_text: row.gap, grid: row.grid, pits: row.pit, game_penalty: row.penalty,
      png_points: pts === null ? "" : String(pts), notes: "",
      read: sure ? undefined : (d === d1 && alt ? alt : name),
    });
  });
  return { lines: out, skipped };
}

// Scuderia mancante (l'IA non l'ha letta, o non combacia con nessuna): si prende da quella dell'iscrizione del pilota
// alla categoria. Solo per piloti già riconosciuti; i sostituti di un'altra categoria restano da scegliere a mano.
// Scuderia: per gli iscritti attivi della categoria è sempre quella dell'iscrizione (le scuderie sono fisse,
// scelta DSP del 10/12/2026); quella letta nel PNG serve solo per chi non è iscritto (sostituti).
// "filled" = iscritti la cui scuderia non era letta nel PNG o era diversa.
export function fillTeamsFromEntries(lines: Line[], entries: { driver_id?: unknown; team_id?: unknown; status?: unknown }[]): { lines: Line[]; filled: number } {
  let filled = 0;
  const out = lines.map((l) => {
    if (!l.driver_id) return l;
    const e = entries.find((x) => x.driver_id === l.driver_id && x.team_id && x.status === "active");
    if (!e || l.team_id === String(e.team_id)) return l;
    filled++;
    return { ...l, team_id: String(e.team_id) };
  });
  return { lines: out, filled };
}

// Pole, giro veloce, pilota del giorno: cercati solo tra i piloti di questa gara
export function footerPicker(lines: Line[], driverCands: Candidate<string>[]): (name?: string | null) => string {
  const inRace = new Set(lines.map((l) => l.driver_id).filter(Boolean));
  const footCands = driverCands.filter((c) => inRace.has(c.value));
  return (n) => {
    if (!n) return "";
    const m = bestMatch(n, footCands);
    return m.score >= FOOTER_SURE ? (m.value ?? "") : "";
  };
}

// Schermata dei premi: tra le righe lette in un riquadro (nome, scuderia...) quella più simile a un pilota
export function pickAward(lines: string[] | undefined, cands: Candidate<string>[]): string {
  let best = "", score = 0;
  for (const l of lines ?? []) {
    const m = bestMatch(l, cands);
    if (m.value && m.score > score) { best = m.value; score = m.score; }
  }
  return score >= FOOTER_SURE ? best : "";
}

// Nomi del gioco non riconosciuti e scelti a mano: diventano "altri nomi" del pilota, così la prossima volta
// il PNG lo riconosce da solo (anche quando il nome nel gioco è diverso da quello su Discord o in anagrafica)
export function aliasesToLearn(lines: Line[], drivers: Row[], aliases: Row[]): { driver_id: string; alias: string }[] {
  const taken = new Set([...drivers.map((d) => String(d.nickname ?? "")), ...aliases.map((a) => String(a.alias ?? ""))].map((t) => t.trim().toLowerCase()));
  const out: { driver_id: string; alias: string }[] = [];
  for (const l of lines) {
    const a = (l.read ?? "").replace(/\s+/g, " ").trim();
    if (!l.driver_id || a.length < 3 || a.length > 40 || taken.has(a.toLowerCase())) continue;
    taken.add(a.toLowerCase());
    out.push({ driver_id: l.driver_id, alias: a });
  }
  return out;
}

// Avvisi (non bloccanti) sulle righe in modifica
export function lineWarnings(lines: Line[], entries: Row[], driverName: (id: unknown) => string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    if (!l.driver_id) { out.push(l.read ? `Riga ${i + 1}: "${l.read}" non riconosciuto, sceglilo dall'elenco o crealo.` : `Riga ${i + 1}: manca il pilota.`); return; }
    if (seen.has(l.driver_id)) out.push(`${driverName(l.driver_id)} compare due volte.`);
    seen.add(l.driver_id);
    if (!l.gap_text.trim()) out.push(`Riga ${i + 1}: manca il distacco (tempo in secondi, oppure DNF / DNP / DSQ).`);
    else if (!parseGap(l.gap_text, i === 0)) out.push(`Riga ${i + 1}: distacco "${l.gap_text}" non riconosciuto.`);
    const e = entries.find((x) => x.driver_id === l.driver_id);
    if (l.role !== "substitute" && !e) out.push(`${driverName(l.driver_id)} non è iscritto in questa categoria: è un sostituto o una wild card?`);
    if (l.role === "official" && e && l.team_id && e.team_id && e.team_id !== l.team_id) out.push(`${driverName(l.driver_id)} corre con un team diverso dal suo: controlla il titolo.`);
  });
  return out;
}
