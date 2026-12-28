// Tempi e risultati delle gare online per circuito e classe, da LMU BoP Tourism (bop-tourism.com, CC BY-NC 4.0,
// con il permesso comunicato dal proprietario il 28/12/2026). Si usa solo l'accesso JSON pubblico, poche richieste per giro.
export const CIRCUITI: Record<string, string> = {
  "Bahrain": "bahrain", "Barcelona": "barcelona", "COTA": "cota", "Daytona": "daytona", "Fuji": "fuji", "Imola": "imola", "Indianapolis": "indianapolis",
  "Interlagos": "interlagos", "Laguna Seca": "laguna-seca", "Le Mans": "circuit-de-la-sarthe", "Le Mans Mulsanne": "circuit-de-la-sarthe-mulsanne", "Long Beach": "long-beach",
  "Monza": "monza", "Monza Grande": "monza-curva-grande", "Paul Ricard": "paul-ricard", "Paul Ricard 1A": "paul-ricard-1a", "Portimao": "portimao", "Qatar": "qatar",
  "Road Atlanta": "road-atlanta", "Sebring": "sebring", "Silverstone": "silverstone", "Spa": "spa-francorchamps", "Watkins Glen": "watkins-glen",
};
export const CLASSI: Record<string, string> = { HYPERCAR: "hypercar", LMGT3: "gt3", LMP3: "lmp3" };
export type Auto = { nome: string; giro_ms: number | null; versione: string | null; gare: number; scelta: number; vittorie: number | null; podi: number | null };

// deno-lint-ignore no-explicit-any
export function unisciDati(tempi: any, gare: any): Auto[] {
  if (!Array.isArray(tempi) || !Array.isArray(gare)) throw new Error("formato dei dati cambiato");
  // setup libero e setup fisso hanno righe separate: vale quello con più gare
  const n = (fisso: boolean) => Math.max(0, ...gare.filter((g) => !!g.fixed_setup === fisso).map((g) => Number(g.races_available) || 0));
  const fisso = n(true) > n(false);
  const out = new Map<string, Auto>();
  const auto = (nome: string) => { if (!out.has(nome)) out.set(nome, { nome, giro_ms: null, versione: null, gare: 0, scelta: 0, vittorie: null, podi: null }); return out.get(nome)!; };
  for (const t of tempi) if (t?.car_name && Number(t.laptime_ms) > 0) {
    const a = auto(t.car_name); if (a.giro_ms === null || t.laptime_ms < a.giro_ms) { a.giro_ms = t.laptime_ms; a.versione = t.version ?? null; }
  }
  for (const g of gare) if (g?.car_name && !!g.fixed_setup === fisso)
    Object.assign(auto(g.car_name), { gare: Number(g.races_available) || 0, scelta: Number(g.pick_pct) || 0, vittorie: g.win_pct ?? null, podi: g.podium_pct ?? null });
  return [...out.values()];
}

const BASE = "https://bop-tourism.com/data";
async function prendi(strada: string): Promise<unknown> {
  const r = await fetch(`${BASE}/${strada}`, { headers: { "User-Agent": "DSP-eSport-Manager" }, signal: AbortSignal.timeout(12_000) });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`${strada}: risposta ${r.status}`);
  return await r.json();
}
/** Rilegge i circuiti con i dati più vecchi: 3 ogni ora = tutti circa una volta al giorno */
// deno-lint-ignore no-explicit-any
export async function aggiornaGare(db: any, quante = 3): Promise<string> {
  const { data, error } = await db.from("lmu_car_form").select("circuito,classe,fetched_at");
  if (error) throw new Error(error.message);
  const quando = new Map<string, string>((data ?? []).map((r: { circuito: string; classe: string; fetched_at: string }) => [`${r.circuito}|${r.classe}`, r.fetched_at]));
  const tutti = Object.keys(CIRCUITI).flatMap((c) => Object.keys(CLASSI).map((k) => ({ c, k, t: quando.get(`${c}|${k}`) ?? "" }))).sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : 0);
  let fatti = 0;
  for (const { c, k } of tutti.slice(0, quante)) {
    const via = `${CLASSI[k]}/${CIRCUITI[c]}`;
    const tempi = await prendi(`bop/${via}`), gare = await prendi(`stats/${via}`);
    const { error: e } = await db.from("lmu_car_form").upsert({ circuito: c, classe: k, auto: unisciDati(tempi, gare), fetched_at: new Date().toISOString() }, { onConflict: "circuito,classe" });
    if (e) throw new Error(e.message);
    fatti++; await new Promise((ok) => setTimeout(ok, 400));
  }
  return `${fatti} circuiti aggiornati con i dati delle gare`;
}
