// Lettura del documento ufficiale "Balance of Performance" di Le Mans Ultimate (PDF): dal testo con le sue
// coordinate alle tabelle per circuito e classe. Nessuna IA e nessun valore indovinato: se manca anche una sola
// auto o una colonna, la lettura si ferma con un errore e nell'app resta la versione precedente.
export type Item = { s: string; x: number; y: number; w: number };
export type Row = { classe: string; marca: string; auto: string; valori: string[] };
export type Track = { circuito: string; varianti: string; gomme: string[]; righe: Row[] };
export type Doc = { versione: string; data: string; circuiti: Track[] };
type Page = Track & { versione: string; data: string };
// colonne di valori attese per ogni classe
const COLONNE: Record<string, number> = { HYPERCAR: 8, LMGT3: 9, LMGTE: 5, LMP2: 9, LMP3: 3 };
const pulito = (s: string) => s.replace(/\s+/g, " ").trim();
const NOTA = /^[¹²³⁴⁵⁶⁷]/;
// peso, con l'eventuale variazione segnata dal documento: "1137" oppure "1137 (+3)"
const PESO = /^\d{3,4}( ?\([+-]?\d+\))?$/;

// Pezzi di testo spezzati dal PDF ma attaccati tra loro ("1137" + "(+3)") tornano uno solo
function unisci(items: Item[]): (Item & { c: number })[] {
  const it = items.map((i) => ({ ...i, s: pulito(i.s) })).filter((i) => i.s).sort((a, b) => Math.abs(a.y - b.y) > 1.5 ? b.y - a.y : a.x - b.x);
  const out: Item[] = [];
  for (const i of it) {
    const p = out[out.length - 1];
    if (p && Math.abs(p.y - i.y) <= 1.5 && i.x - (p.x + p.w) < 5 && i.x >= p.x && /^\([+-]?[\d.]+\)$/.test(i.s)) { p.s += " " + i.s; p.w = i.x + i.w - p.x; } else out.push({ ...i });
  }
  return out.map((i) => ({ ...i, c: i.x + i.w / 2 }));
}

export function parsePage(items: Item[]): Page | null {
  const it = unisci(items);
  const versione = it.map((i) => i.s.match(/^Version\s*(\d[\d.]*)/)?.[1]).find(Boolean) ?? "";
  const m = it.map((i) => i.s.match(/(\d{2})\/(\d{2})\/(\d{4})/)).find(Boolean);
  const teste = it.filter((i) => i.s in COLONNE).sort((a, b) => b.y - a.y);
  if (!teste.length) return null;
  const alto = teste[0].y;
  const testa = it.filter((i) => i.y > alto + 25 && !/^(Date|Version|NEW TRACK|Vehicles|Mass|Power|Energy|Fuel|Aero|Engine)\b/.test(i.s) && !/^\d{2}\/\d{2}\/\d{4}$/.test(i.s)).sort((a, b) => a.x - b.x);
  const circuito = testa[0]?.s ?? "";
  if (!versione || !m || !circuito) throw new Error("intestazione della pagina non riconosciuta");
  const gommeDa = testa.find((i) => /^Dry Tyre/.test(i.s));
  const gomme = gommeDa ? testa.filter((i) => i.x > gommeDa.x && Math.abs(i.y - gommeDa.y) < 3).map((i) => i.s) : [];
  const varianti = testa.slice(1).find((i) => i !== gommeDa && !gomme.includes(i.s))?.s ?? "";
  const righe: Row[] = [];
  teste.forEach((t, k) => {
    const dove = `${circuito}, ${t.s}`;
    const fine = teste[k + 1]?.y ?? -1;
    const dentro = it.filter((i) => i.y < t.y && i.y > fine);
    const kg = dentro.find((i) => i.s === "[kg]"), mod = dentro.find((i) => /^Car Model/.test(i.s)), man = dentro.find((i) => /^Manufact/.test(i.s));
    if (!kg || !mod || !man) throw new Error(`${dove}: colonne non riconosciute`);
    const pesi = dentro.filter((i) => PESO.test(i.s) && Math.abs(i.c - kg.c) < 25 && i.y < kg.y).sort((a, b) => b.y - a.y);
    if (!pesi.length) throw new Error(`${dove}: nessuna auto`);
    const passo = pesi.length > 1 ? Math.min(...pesi.slice(1).map((p, n) => pesi[n].y - p.y)) : 20;
    const ultimo = pesi[pesi.length - 1].y - passo * 0.6;
    const sinistra = dentro.filter((i) => i.c < kg.c - 25 && i.y < kg.y - 3 && i.y > ultimo && !NOTA.test(i.s));
    const taglio = (man.x + man.w + mod.x) / 2;
    const usati = new Set<Item>();
    for (const p of pesi) {
      const nomi = sinistra.filter((i) => i.c > taglio && Math.abs(i.y - p.y) < passo * 0.55 && pesi.every((q) => Math.abs(i.y - p.y) <= Math.abs(i.y - q.y))).sort((a, b) => Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x);
      const marca = sinistra.filter((i) => i.c <= taglio).sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
      nomi.forEach((i) => usati.add(i)); if (marca) usati.add(marca);
      const valori = dentro.filter((i) => Math.abs(i.y - p.y) < 3.5 && i.c > kg.c - 25 && !NOTA.test(i.s) && !/^Page/.test(i.s)).sort((a, b) => a.x - b.x).map((i) => i.s.replace(/[¹²³⁴⁵⁶⁷]+$/, "")).slice(0, COLONNE[t.s]);
      if (!marca || !nomi.length || valori.length !== COLONNE[t.s]) throw new Error(`${dove}: riga incompleta (${marca?.s ?? "?"} ${nomi.map((i) => i.s).join(" ")})`);
      righe.push({ classe: t.s, marca: marca.s, auto: pulito(nomi.map((i) => i.s).join(" ")), valori });
    }
    const perso = sinistra.find((i) => !usati.has(i));
    if (perso) throw new Error(`${dove}: auto senza valori (${perso.s})`);
  });
  return { circuito, varianti, gomme, versione, data: `${m[3]}-${m[2]}-${m[1]}`, righe };
}

// Tutte le pagine → un circuito per volta, con le stesse auto dappertutto
export function parseDoc(pagine: Item[][]): Doc {
  const circuiti: Track[] = []; let versione = "", data = "";
  for (const p of pagine) {
    const r = parsePage(p); if (!r) continue;
    versione ||= r.versione; data ||= r.data;
    let c = circuiti.find((x) => x.circuito === r.circuito);
    if (!c) circuiti.push(c = { circuito: r.circuito, varianti: r.varianti, gomme: r.gomme, righe: [] });
    else { c.varianti ||= r.varianti; if (!c.gomme.length) c.gomme = r.gomme; }
    c.righe.push(...r.righe);
  }
  if (!circuiti.length) throw new Error("nessuna tabella riconosciuta");
  const chiave = (c: Track) => c.righe.map((r) => `${r.classe}|${r.marca}|${r.auto}`).sort().join("\n");
  const conta = new Map<string, number>(); circuiti.forEach((c) => conta.set(chiave(c), (conta.get(chiave(c)) ?? 0) + 1));
  const tipica = [...conta].sort((a, b) => b[1] - a[1])[0][0];
  const diverso = circuiti.find((c) => chiave(c) !== tipica);
  if (diverso) throw new Error(`${diverso.circuito}: elenco delle auto diverso dagli altri circuiti`);
  return { versione, data, circuiti };
}
