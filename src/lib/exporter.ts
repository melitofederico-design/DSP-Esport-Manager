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

// Salva i byte di un file. Restituisce null se l'utente annulla, altrimenti dove è finito il file
// ("" quando non c'è altro da dire: Windows con "Salva con nome", browser con il download).
// - Windows: finestra "Salva con nome".
// - App Android: nelle cartelle pubbliche del telefono (immagini nella Galleria, album "DSP eSport";
//   Excel/CSV in Download › DSP eSport). La WebView di Android non sa né scaricare né condividere file.
// - Browser: download (sul telefono, se possibile, il menu "Condividi").
export async function saveBytes(name: string, bytes: Uint8Array): Promise<string | null> {
  if (isTauri && !isAndroid) return (await invoke<boolean>("save_file", { name, data: Array.from(bytes) })) ? "" : null;
  if (isTauri && isAndroid) {
    // il file viaggia come testo base64: sul telefono il canale verso Android accetta solo testo (i byte
    // "grezzi" non arrivano, una lista JSON di numeri era troppo pesante). Se Android non risponde entro
    // 30 secondi lo si dice, invece di restare fermi senza messaggi
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("il telefono non ha risposto entro 30 secondi")), 30000); });
    try {
      return await Promise.race([invoke<string>("save_file_android", { name, data: toBase64(bytes) }), late]);
    } catch (e) {
      throw new Error(`il telefono non ha salvato il file (${e instanceof Error ? e.message : String(e)}). Con Android 10 o precedenti usa l'app dal computer.`);
    } finally {
      clearTimeout(timer);
    }
  }
  const blob = new Blob([bytes as BlobPart]);
  if (isAndroid && typeof navigator.share === "function") {
    const file = new File([blob], name);
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return ""; }
      catch (e) { if (e instanceof DOMException && e.name === "AbortError") return null; /* altrimenti prova il download */ }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "";
}

// Byte -> base64, a pezzi (String.fromCharCode con milioni di argomenti supera i limiti del browser)
export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Messaggio da mostrare dopo il salvataggio, es. "Immagine salvata in Galleria, album «DSP eSport»."
export const savedText = (kind: "image" | "file", where: string) =>
  `${kind === "image" ? "Immagine salvata" : "File salvato"}${where ? ` in ${where}` : ""}.`;

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();

export async function exportExcel(t0: Table): Promise<string | null> {
  const t = trTable(t0);
  const aoa = [[t.title], ...(t.subtitle ? [[t.subtitle]] : []), [], t.columns, ...t.rows.map((r) => r.map((c) => (c === null ? "" : c)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = t.columns.map((c, i) => ({ wch: Math.max(c.length, ...t.rows.map((r) => String(r[i] ?? "").length)) + 2 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safe(t.title).slice(0, 31) || "Foglio1");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return saveBytes(`${safe(t.title)}.xlsx`, new Uint8Array(out));
}

export async function exportCsv(t0: Table): Promise<string | null> {
  const t = trTable(t0);
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = "﻿" + [t.columns, ...t.rows].map((r) => r.map(esc).join(";")).join("\r\n");
  return saveBytes(`${safe(t.title)}.csv`, new TextEncoder().encode(text));
}

// Più tabelle in un unico file Excel: un foglio per tabella
export async function exportExcelMulti(tables0: Table[], fileTitle: string): Promise<string | null> {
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
