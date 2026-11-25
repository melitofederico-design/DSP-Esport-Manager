import { invoke } from "@tauri-apps/api/core";
import * as XLSX from "xlsx";
import { isAndroid, isTauri } from "./supabase";
import { trTable } from "./i18n";
import type { StandingsSheet } from "./standingsImage";

export type Table = {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number | null)[][];
  colorCol?: number;            // colonna da mostrare sul colore della vettura (pilota o team)
  colors?: (string | null)[];   // colore per riga
  teamCol?: number;             // colonna del team: segno colorato del team (stesso colore)
  posCol?: number;              // colonna della posizione: podio oro / argento / bronzo
  sheet?: StandingsSheet;       // classifica gara per gara: l'immagine usa questo disegno (piloti + costruttori)
};

// Salva i byte di un file: nell'app con la finestra "Salva con nome", nel browser come download
export async function saveBytes(name: string, bytes: Uint8Array): Promise<boolean> {
  if (isTauri && !isAndroid) return invoke<boolean>("save_file", { name, data: Array.from(bytes) });
  const blob = new Blob([bytes as BlobPart]);
  // Android: si apre il menu "Condividi" del telefono (Drive, WhatsApp, Discord, Salva…)
  if (isAndroid && typeof navigator.share === "function") {
    const file = new File([blob], name);
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return true; }
      catch (e) { if (e instanceof DOMException && e.name === "AbortError") return false; /* altrimenti prova il download */ }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();

export async function exportExcel(t0: Table): Promise<boolean> {
  const t = trTable(t0);
  const aoa = [[t.title], ...(t.subtitle ? [[t.subtitle]] : []), [], t.columns, ...t.rows.map((r) => r.map((c) => (c === null ? "" : c)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = t.columns.map((c, i) => ({ wch: Math.max(c.length, ...t.rows.map((r) => String(r[i] ?? "").length)) + 2 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safe(t.title).slice(0, 31) || "Foglio1");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return saveBytes(`${safe(t.title)}.xlsx`, new Uint8Array(out));
}

export async function exportCsv(t0: Table): Promise<boolean> {
  const t = trTable(t0);
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = "﻿" + [t.columns, ...t.rows].map((r) => r.map(esc).join(";")).join("\r\n");
  return saveBytes(`${safe(t.title)}.csv`, new TextEncoder().encode(text));
}

// Più tabelle in un unico file Excel: un foglio per tabella
export async function exportExcelMulti(tables0: Table[], fileTitle: string): Promise<boolean> {
  const tables = tables0.map((x) => trTable(x));
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  tables.forEach((t, i) => {
    const aoa = [[t.title], ...(t.subtitle ? [[t.subtitle]] : []), [], t.columns, ...t.rows.map((r) => r.map((c) => (c === null ? "" : c)))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = t.columns.map((c, j) => ({ wch: Math.max(c.length, ...t.rows.map((r) => String(r[j] ?? "").length)) + 2 }));
    let name = safe(t.title).slice(0, 28) || `Foglio${i + 1}`;
    while (used.has(name)) name = `${name.slice(0, 26)}_${i}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return saveBytes(`${safe(fileTitle)}.xlsx`, new Uint8Array(out));
}
