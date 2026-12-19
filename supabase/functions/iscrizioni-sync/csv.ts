// Lettura del CSV del foglio delle risposte (campi tra virgolette, virgole e a capo dentro i campi).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

// Colonne del modulo DSP → chiavi della funzione dsp.signups_import. Le altre colonne (tempi, screenshot) vanno in "raw".
const COLS: [string, (h: string) => boolean][] = [
  ["submitted", (h) => h.includes("cronologic") || h === "timestamp"],
  ["type", (h) => h.includes("tipo di registrazione")],
  ["first", (h) => h === "nome"],
  ["last", (h) => h === "cognome"],
  ["email", (h) => h.includes("email") || h.includes("e-mail")],
  ["phone", (h) => h.includes("telefono")],
  ["ea", (h) => h.replace(/\s+/g, " ") === "id ea" || h.includes("ea id") || h.includes("id ea")],
  ["discord", (h) => h.includes("discord")],
  ["unavailability", (h) => h.includes("indisponibil")],
  ["roles", (h) => h.includes("ruolo")],
];
export function toRows(table: string[][]): Record<string, unknown>[] {
  if (!table.length) return [];
  const head = table[0].map((h) => h.trim().toLowerCase());
  const idx: Record<string, number> = {};
  for (const [key, test] of COLS) { const i = head.findIndex(test); if (i >= 0) idx[key] = i; }
  const known = new Set(Object.values(idx));
  return table.slice(1).map((r) => {
    const o: Record<string, unknown> = {};
    for (const [k, i] of Object.entries(idx)) o[k] = (r[i] ?? "").trim();
    o.raw = Object.fromEntries(head.map((h, i) => [table[0][i], (r[i] ?? "").trim()]).filter((_, i) => !known.has(i) && (r[i] ?? "").trim() !== ""));
    return o;
  });
}
