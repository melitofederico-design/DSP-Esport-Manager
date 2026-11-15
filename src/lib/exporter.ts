import { invoke } from "@tauri-apps/api/core";
import * as XLSX from "xlsx";
import { isTauri } from "./supabase";

export type Table = {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number | null)[][];
  colorCol?: number;            // colonna da mostrare sul colore della vettura
  colors?: (string | null)[];   // colore per riga
};

// Salva i byte di un file: nell'app con la finestra "Salva con nome", nel browser come download
export async function saveBytes(name: string, bytes: Uint8Array): Promise<boolean> {
  if (isTauri) return invoke<boolean>("save_file", { name, data: Array.from(bytes) });
  const blob = new Blob([bytes as BlobPart]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();

export async function exportExcel(t: Table): Promise<boolean> {
  const aoa = [[t.title], ...(t.subtitle ? [[t.subtitle]] : []), [], t.columns, ...t.rows.map((r) => r.map((c) => (c === null ? "" : c)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = t.columns.map((c, i) => ({ wch: Math.max(c.length, ...t.rows.map((r) => String(r[i] ?? "").length)) + 2 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safe(t.title).slice(0, 31) || "Foglio1");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return saveBytes(`${safe(t.title)}.xlsx`, new Uint8Array(out));
}

export async function exportCsv(t: Table): Promise<boolean> {
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const text = "﻿" + [t.columns, ...t.rows].map((r) => r.map(esc).join(";")).join("\r\n");
  return saveBytes(`${safe(t.title)}.csv`, new TextEncoder().encode(text));
}
