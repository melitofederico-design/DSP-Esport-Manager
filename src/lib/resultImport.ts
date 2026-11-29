// Logica della pagina "Risultati di gara" senza interfaccia: dalle righe lette nel PNG alle righe
// da controllare, e gli avvisi (mai bloccanti) mostrati prima del salvataggio.
// Separata dalla pagina per poterla verificare con i test automatici (resultImport.test.ts).
import type { Row } from "../components/CrudPage";
import { parseGap } from "./gap";
import { bestMatch, type Candidate } from "./match";
import type { OcrRow } from "./ocr";

export type Line = {
  id?: string; version?: number; driver_id: string; team_id: string; role: string;
  gap_text: string; grid: string; pits: string; game_penalty: string; png_points: string; notes: string;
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

// Righe lette nel PNG -> righe della tabella. Un pilota viene assegnato da solo solo se il
// riconoscimento è sicuro; altrimenti resta vuoto con il nome letto, da scegliere a mano.
export function ocrRowsToLines(rows: OcrRow[], driverCands: Candidate<string>[], teamCands: Candidate<string>[]): { lines: Line[]; skipped: string[] } {
  const out: Line[] = [];
  const skipped: string[] = [];
  rows.forEach((row, i) => {
    const name = row.driver.trim();
    if (!name || /^[-–—_.]+$/.test(name)) return;              // sedile vacante ("-")
    const d = bestMatch(name, driverCands);
    const g = parseGap(row.gap, out.length === 0);
    if (d.score < DRIVER_EMPTY && g?.status === "dnp") { skipped.push(`riga ${i + 1}`); return; }
    const sure = d.score >= DRIVER_SURE && d.score - d.second >= DRIVER_MARGIN;
    const t = bestMatch(row.team, teamCands);
    const pts = row.points === "" ? null : Number(row.points) + (row.bonus ? Number(row.bonus.replace("+", "")) : 0);
    out.push({
      driver_id: sure ? (d.value ?? "") : "",
      team_id: t.score >= TEAM_SURE ? (t.value ?? "") : "",
      role: row.wildCard ? "wild_card" : "official",
      gap_text: row.gap, grid: row.grid, pits: row.pit, game_penalty: row.penalty,
      png_points: pts === null || isNaN(pts) ? "" : String(pts), notes: "",
      read: sure ? undefined : name,
    });
  });
  return { lines: out, skipped };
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

// Avvisi (non bloccanti) sulle righe in modifica
export function lineWarnings(lines: Line[], entries: Row[], driverName: (id: unknown) => string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  lines.forEach((l, i) => {
    if (!l.driver_id) { out.push(l.read ? `Riga ${i + 1}: "${l.read}" non riconosciuto, sceglilo dall'elenco o crealo.` : `Riga ${i + 1}: manca il pilota.`); return; }
    if (seen.has(l.driver_id)) out.push(`${driverName(l.driver_id)} compare due volte.`);
    seen.add(l.driver_id);
    if (l.gap_text && !parseGap(l.gap_text, i === 0)) out.push(`Riga ${i + 1}: distacco "${l.gap_text}" non riconosciuto.`);
    const e = entries.find((x) => x.driver_id === l.driver_id);
    if (l.role !== "substitute" && !e) out.push(`${driverName(l.driver_id)} non è iscritto in questa categoria: è un sostituto o una wild card?`);
    if (l.role === "official" && e && l.team_id && e.team_id && e.team_id !== l.team_id) out.push(`${driverName(l.driver_id)} corre con un team diverso dal suo: controlla il titolo.`);
  });
  return out;
}
