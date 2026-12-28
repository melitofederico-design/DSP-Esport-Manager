import campione from "./bop_campione.json" with { type: "json" };
import { type Item, parseDoc, parsePage } from "./bop.ts";
// Pagine vere del documento 1.5.0.2: copertina e le tre pagine di un circuito (Hypercar, LMGT3, LMGTE + LMP2 + LMP3)
const pagine = (campione as unknown as [string, number, number, number][][]).map((p) => p.map(([s, x, y, w]) => ({ s, x, y, w }) as Item));
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const errore = (f: () => unknown) => { try { f(); } catch (e) { return (e as Error).message; } throw new Error("doveva fallire"); };

Deno.test("legge un circuito intero: tutte le classi, i valori e le variazioni segnate dal documento", () => {
  const d = parseDoc(pagine);
  eq([d.versione, d.data, d.circuiti.length], ["1.5.0.2", "2026-12-15", 1]);
  const r = d.circuiti[0].righe, n = (c: string) => r.filter((x) => x.classe === c).length;
  eq(["HYPERCAR", "LMGT3", "LMGTE", "LMP2", "LMP3"].map(n), [14, 10, 4, 2, 4]);
  eq(r.find((x) => x.auto === "Valkyrie"), { classe: "HYPERCAR", marca: "Aston Martin", auto: "Valkyrie", valori: ["1137 (+3)", "480", "230", "240", "469.6", "-", "899", "0.0"] });
  eq(r.filter((x) => x.marca === "Peugeot").map((x) => x.auto), ["9x8", "9x8 Evo"]);
  eq(r.find((x) => x.marca === "Lamborghini" && x.classe === "LMGT3")?.auto, "Huracan LMGT3 Evo2");
});
Deno.test("la copertina si salta", () => eq(parsePage(pagine[0]), null));
Deno.test("se manca un valore o il peso di un'auto, si ferma invece di salvare dati incompleti", () => {
  const p = pagine[1], y = p.find((i) => i.s === "Valkyrie")!.y;
  const senza = (x: number) => p.filter((i) => !(Math.abs(i.y - y) < 3 && i.x > x && i.x < x + 60));
  if (!/riga incompleta/.test(errore(() => parsePage(senza(290))))) throw new Error("valore");
  if (!/Valkyrie|Aston|incompleta|senza valori/.test(errore(() => parsePage(senza(220))))) throw new Error("peso");
});
Deno.test("se un circuito ha un elenco di auto diverso, si ferma", () => {
  const altro = [pagine[1], pagine[2], pagine[3]].map((p) => p.map((i) => ({ ...i }))); const nome = parsePage(pagine[1])!.circuito;
  const rinomina = (p: Item[], n: string) => p.map((i) => i.s === nome ? { ...i, s: n } : i);
  eq(parseDoc([...pagine, ...altro.map((p) => rinomina(p, "Prova"))]).circuiti.length, 2);
  if (!/elenco delle auto diverso/.test(errore(() => parseDoc([...pagine, ...altro.slice(0, 2).map((p) => rinomina(p, "Prova"))])))) throw new Error("elenco");
});

import { CIRCUITI, unisciDati } from "./gare.ts";
Deno.test("dati delle gare: giro migliore per auto e setup con più gare", () => {
  const g = (car_name: string, fixed_setup: boolean, races_available: number, win_pct: number | null) => ({ car_name, fixed_setup, races_available, pick_pct: 10, win_pct, podium_pct: win_pct });
  const r = unisciDati([{ car_name: "A", laptime_ms: 100, version: "V1.5" }, { car_name: "A", laptime_ms: 90, version: "V1.4" }], [g("A", false, 2, 50), g("A", true, 40, 20), g("B", true, 40, null)]);
  eq(r, [{ nome: "A", giro_ms: 90, versione: "V1.4", gare: 40, scelta: 10, vittorie: 20, podi: 20 }, { nome: "B", giro_ms: null, versione: null, gare: 40, scelta: 10, vittorie: null, podi: null }]);
  if (!/formato/.test(errore(() => unisciDati({}, [])))) throw new Error("formato");
});
Deno.test("tutti i circuiti del documento hanno il collegamento ai dati", () => eq([Object.keys(CIRCUITI).length, CIRCUITI[parseDoc(pagine).circuiti[0].circuito]], [23, "indianapolis"]));
