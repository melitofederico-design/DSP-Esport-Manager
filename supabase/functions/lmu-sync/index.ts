// Funzione server "lmu-sync": legge la pagina ufficiale degli special events di Le Mans Ultimate
// e aggiorna gli eventi nel gestionale (nuovi eventi, "TBA" che diventano circuiti).
// - chiamata ogni giorno dal database (codice interno x-dsp-cron)
// - oppure dall'app con "Controlla adesso" (permesso Le Mans Ultimate → Crea)
// Le modifiche fatte a mano dallo staff non vengono toccate (lo decide il database, dsp.lmu_import).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const CLASS_RE = "(?:Hypercar|WEC\\s+LMP2|ELMS\\s+LMP2|LMP2|LMP3|LMGT3|GTE|GT3)";
type Ev = { name: string; track: string | null; duration_hours: number | null; week_start: string; classes: string[] };

// Testo leggibile dalla pagina HTML
function pageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&#8211;|&ndash;|&#8212;|&mdash;/g, "–").replace(/&#038;|&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ")
    .replace(/&#8217;|&rsquo;/g, "'").replace(/[ \t]+/g, " ");
}

// Righe come: "w/c 10/11 – 8 Hours Bahrain – Hypercar, LMGT3" oppure "w/c 17/11 – 6 Hours Monza, Hypercar, LMGT3"
export function parseEvents(html: string, url: string): Ev[] {
  const text = pageText(html);
  const urlYear = Number((url.match(/(20\d\d)/) ?? [])[1]) || new Date().getUTCFullYear();
  const re = new RegExp(`w\\/c\\s*(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?\\s*[–\\-:]\\s*(.+?)\\s*[–\\-,]\\s*(${CLASS_RE}(?:\\s*[,&/]\\s*${CLASS_RE})*)`, "gi");
  const out: Ev[] = [];
  const months: number[] = [];
  for (const m of text.matchAll(re)) months.push(Number(m[2]));
  const maxMonth = Math.max(...months, 1);
  for (const m of text.matchAll(re)) {
    const day = Number(m[1]), month = Number(m[2]);
    let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : urlYear;
    // pagina a cavallo d'anno (es. dicembre → gennaio)
    if (!m[3] && maxMonth >= 10 && month <= 3) year += 1;
    if (!(day >= 1 && day <= 31 && month >= 1 && month <= 12)) continue;
    const name = m[4].replace(/[–\-,\s]+$/, "").replace(/\s+/g, " ").trim();
    const dur = name.match(/(\d+(?:[.,]\d+)?)\s*(?:Hours?|Ore|h)\b/i);
    let track: string | null = name.replace(/^\s*\d+(?:[.,]\d+)?\s*(?:Hours?|Ore|h)\s*(?:of\s+)?/i, "").trim();
    if (!track || /^TBA$/i.test(track) || /^TBC$/i.test(track)) track = null;
    const classes = [...new Set(m[5].split(/\s*[,&/]\s*/).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean))];
    out.push({
      name, track, duration_hours: dur ? Number(dur[1].replace(",", ".")) : null,
      week_start: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, classes,
    });
  }
  // stessi eventi ripetuti nella pagina
  return out.filter((e, i) => out.findIndex((x) => x.week_start === e.week_start && x.name.toLowerCase() === e.name.toLowerCase()) === i);
}

// ---------------------------------------------------------------------------------------------
// Gare online ufficiali (giornaliere): home di RaceControl.gg (se non dà orari, si usa LMU Helper, più sotto), la piattaforma ufficiale di Le Mans Ultimate.
// Ogni scheda ha livello, nome, durata, circuito e gli orari di partenza.
// ---------------------------------------------------------------------------------------------
const RACECONTROL = "https://racecontrol.gg/";
type Daily = { tier: string; name: string; track: string | null; duration_min: number | null; starts_at: string };
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const clean = (t: string) => t.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export function parseDailyRaces(html: string): Daily[] {
  const start = html.indexOf("Upcoming Daily Races");
  if (start < 0) return [];
  const area = html.slice(start);
  // ogni scheda finisce con il suo </li>: il resto della pagina (eventi delle community) non c'entra
  const cards = area.split('scheduled-race-card').slice(1).map((x) => x.split('</li>')[0]);
  const out: Daily[] = [];
  for (const c of cards) {
    const tier = (c.match(/tier-badge[^>]*>[\s\S]*?<\/i>\s*([a-z]+)/i) ?? [])[1]?.toLowerCase();
    const name = clean((c.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i) ?? [])[1] ?? "");
    if (!tier || !["beginner", "intermediate", "advanced"].includes(tier) || !name) continue;
    // righe "Duration ... valore" e "Track ... valore"
    const row = (label: string) => {
      const m = c.match(new RegExp(`${label}\\s*</span>[\\s\\S]*?<span[^>]*>([\\s\\S]*?)</span>`, "i"));
      return m ? clean(m[1]) : "";
    };
    const dur = row("Duration");
    let mins: number | null = null;
    const h = dur.match(/(\d+)\s*h(?:ours?)?/i), mi = dur.match(/(\d+)\s*min/i);
    if (h || mi) mins = (h ? Number(h[1]) * 60 : 0) + (mi ? Number(mi[1]) : 0);
    const track = row("Track") || null;
    const add = (d: Date) => { if (!isNaN(d.getTime())) out.push({ tier, name, track, duration_min: mins, starts_at: d.toISOString() }); };
    // orari con data completa (<time datetime="2026-11-27T18:00:00Z">)
    for (const t of c.matchAll(/datetime="(20\d\d-\d\d-\d\dT[\d:]+Z)"/g)) add(new Date(t[1]));
    // orari scritti come "27 Nov at 6:10pm": la pagina li genera in UTC (il browser poi li converte)
    const now = new Date();
    for (const t of c.matchAll(/>\s*(\d{1,2}) ([A-Za-z]{3}) at\s+(\d{1,2}):(\d{2})\s*(am|pm)\s*</gi)) {
      const mo = MONTHS.findIndex((m) => m.startsWith(t[2].toLowerCase()));
      if (mo < 0) continue;
      let hh = Number(t[3]) % 12; if (t[5].toLowerCase() === "pm") hh += 12;
      let year = now.getUTCFullYear();
      if (mo < now.getUTCMonth() - 6) year += 1;          // dicembre → gennaio
      else if (mo > now.getUTCMonth() + 6) year -= 1;     // gennaio → dicembre
      add(new Date(Date.UTC(year, mo, Number(t[1]), hh, Number(t[4]))));
    }
  }
  return out.filter((e, i) => out.findIndex((x) => x.tier === e.tier && x.name === e.name && x.starts_at === e.starts_at) === i);
}

// ---------------------------------------------------------------------------------------------
// Fonte di riserva: LMU Helper (lmuhelper.com), sito gratuito e non ufficiale che trascrive il calendario
// pubblicato ogni settimana sul Discord ufficiale di Le Mans Ultimate (robots.txt: consentito).
// La pagina contiene i dati della settimana (serie, circuiti, durata, ogni quanti minuti parte una gara
// e l'ordine di rotazione per livello). Gli orari si calcolano come fa il sito stesso:
// ogni livello parte a intervalli fissi (sfasati di 0, 10 e 25 minuti) e le serie si alternano nell'ordine
// della rotazione. Si usano solo i livelli con la rotazione confermata: mai orari inventati.
// ---------------------------------------------------------------------------------------------
const LMUHELPER = "https://lmuhelper.com/";
const TIER_OFFSET: Record<string, number> = { beginner: 0, intermediate: 10, advanced: 25 };
type HelperSeries = { id: string; kind: string; name: string; tier?: string; trackName?: string; trackVariant?: string; raceMinutes?: number | null; startEveryMinutes?: number; schedule?: { days: string[]; timesUtc: string[] } };
type HelperWeek = { weekStart: string; series: HelperSeries[]; dailyRotation?: Record<string, string[] | undefined> };

/** Estrae le settimane dai dati che Next.js mette nella pagina (self.__next_f.push). */
export function helperWeeks(html: string): HelperWeek[] {
  let txt = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try { txt += JSON.parse(`"${m[1]}"`); } catch { /* pezzo non leggibile */ }
  }
  const i = txt.indexOf('{"weeks":[');
  if (i < 0) return [];
  // fine dell'oggetto: si contano le parentesi fuori dalle stringhe
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let k = i; k < txt.length; k++) {
    const ch = txt[k];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  if (end < 0) return [];
  try {
    const weeks = (JSON.parse(txt.slice(i, end)) as { weeks?: HelperWeek[] }).weeks;
    return Array.isArray(weeks) ? weeks.filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w?.weekStart ?? "") && Array.isArray(w.series)) : [];
  } catch { return []; }
}

/** Partenze delle gare giornaliere tra `from` e `to` (solo livelli con rotazione confermata). */
export function helperDailyRaces(weeks: HelperWeek[], from: Date, to: Date): Daily[] {
  const out: Daily[] = [];
  const a = from.getTime(), b = to.getTime();
  for (const w of weeks) {
    const ws = Date.parse(`${w.weekStart}T00:00:00Z`), we = ws + 7 * 864e5;
    const lo = Math.max(a, ws), hi = Math.min(b, we);
    if (lo >= hi) continue;
    for (const tier of Object.keys(TIER_OFFSET)) {
      const order = w.dailyRotation?.[tier];
      if (!order?.length) continue;
      const list = order.map((id) => w.series.find((s) => s.id === id && s.kind === "daily" && s.tier === tier)).filter((s): s is HelperSeries => !!s);
      if (!list.length || list.length !== order.length) continue;
      const step = list.find((s) => s.startEveryMinutes)?.startEveryMinutes;
      if (!step || step < 5) continue;
      const off = TIER_OFFSET[tier];
      let m = Math.ceil((lo / 6e4 - off) / step) * step + off;
      for (; m * 6e4 < hi; m += step) {
        const s = list[(((Math.floor((m - off) / step)) % list.length) + list.length) % list.length];
        out.push({
          tier, name: s.name,
          track: s.trackName ? (s.trackVariant && s.trackVariant !== "WEC" ? `${s.trackName} (${s.trackVariant})` : s.trackName) : null,
          duration_min: s.raceMinutes ?? null,
          starts_at: new Date(m * 6e4).toISOString(),
        });
      }
    }
  }
  return out;
}

// Orari degli special events (partenze fisse nei giorni indicati, in UTC) come fasce orarie in ora italiana,
// es. "Ven 03:00". Una voce per settimana e durata (la 24 Ore ha due serie: venerdì e sabato).
type SlotItem = { week_start: string; duration_hours: number | null; track: string | null; slots: string[] };
const DAYS_UTC = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function helperSpecialSlots(weeks: HelperWeek[]): SlotItem[] {
  const fmt = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const label = (d: Date) => {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    const wd = String(p.weekday ?? "").replace(".", "");
    return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${p.hour}:${p.minute}`;
  };
  const map = new Map<string, { item: SlotItem; times: number[] }>();
  for (const w of weeks) {
    const ws = Date.parse(`${w.weekStart}T00:00:00Z`);
    for (const s of w.series) {
      if (s.kind !== "special" || !s.schedule?.days?.length || !s.schedule.timesUtc?.length || !s.raceMinutes) continue;
      const key = `${w.weekStart}|${s.raceMinutes}`;
      const cur = map.get(key) ?? { item: { week_start: w.weekStart, duration_hours: Math.round(s.raceMinutes / 6) / 10, track: s.trackName ?? null, slots: [] }, times: [] };
      for (let d = 0; d < 7; d++) {
        const day = ws + d * 864e5;
        if (!s.schedule.days.includes(DAYS_UTC[new Date(day).getUTCDay()])) continue;
        for (const t of s.schedule.timesUtc) {
          const [hh, mm] = t.split(":").map(Number);
          if (Number.isFinite(hh) && Number.isFinite(mm)) cur.times.push(day + (hh * 60 + mm) * 6e4);
        }
      }
      map.set(key, cur);
    }
  }
  return [...map.values()].map(({ item, times }) => ({ ...item, slots: [...new Set(times.sort((a, b) => a - b).map((t) => label(new Date(t))))] }))
    .filter((x) => x.slots.length);
}

async function fillSpecialSlots(db: ReturnType<typeof createClient>): Promise<string> {
  try {
    const r = await fetch(LMUHELPER, { headers: { "User-Agent": "DSP-eSport-Manager" } });
    if (!r.ok) return `orari special events: LMU Helper ha risposto ${r.status}`;
    const items = helperSpecialSlots(helperWeeks(await r.text()));
    if (!items.length) return "orari special events: nessun orario trovato su LMU Helper";
    const { data, error } = await db.rpc("lmu_fill_slots", { p_items: items });
    if (error) return `orari special events: ${error.message}`;
    return `orari special events aggiunti a ${data ?? 0} eventi`;
  } catch (e) { return `orari special events: ${(e as Error).message}`; }
}

async function readRaceControl(): Promise<{ races: Daily[]; note: string }> {
  try {
    const r = await fetch(RACECONTROL, { headers: { "User-Agent": "DSP-eSport-Manager" } });
    if (!r.ok) return { races: [], note: `RaceControl.gg ha risposto ${r.status}` };
    const races = parseDailyRaces(await r.text());
    return { races, note: races.length ? "" : "RaceControl.gg: nessuna gara riconosciuta" };
  } catch (e) { return { races: [], note: `RaceControl.gg: ${(e as Error).message}` }; }
}

async function readLmuHelper(): Promise<{ races: Daily[]; note: string }> {
  try {
    const r = await fetch(LMUHELPER, { headers: { "User-Agent": "DSP-eSport-Manager" } });
    if (!r.ok) return { races: [], note: `LMU Helper ha risposto ${r.status}` };
    const now = new Date();
    const races = helperDailyRaces(helperWeeks(await r.text()), now, new Date(now.getTime() + 30 * 3600e3));
    return { races, note: races.length ? "" : "LMU Helper: nessuna gara riconosciuta" };
  } catch (e) { return { races: [], note: `LMU Helper: ${(e as Error).message}` }; }
}

async function syncOnline(db: ReturnType<typeof createClient>): Promise<string> {
  try {
    // prima la piattaforma ufficiale; se non dà orari, la fonte di riserva
    let src = "RaceControl.gg", got = await readRaceControl();
    const notes = got.note ? [got.note] : [];
    if (!got.races.length) { src = "LMU Helper (calendario del Discord ufficiale)"; got = await readLmuHelper(); if (got.note) notes.push(got.note); }
    const races = got.races;
    if (!races.length) return `gare online: nessuna gara riconosciuta (${notes.join("; ")})`;
    // l'elenco della pagina sostituisce quello precedente per le gare future (orari cambiati o tolti)
    await db.from("lmu_online_races").delete().gte("starts_at", new Date().toISOString());
    const { error } = await db.from("lmu_online_races").upsert(races, { onConflict: "tier,name,starts_at" });
    if (error) return `gare online: ${error.message}`;
    // pulizia: via le gare finite da più di un giorno
    await db.from("lmu_online_races").delete().lt("starts_at", new Date(Date.now() - 864e5).toISOString());
    return `${races.length} orari di gare online letti da ${src}`;
  } catch (e) { return `gare online: ${(e as Error).message}`; }
}

// Possibili indirizzi delle pagine dei trimestri successivi (lo schema usato finora è "q3-4-2026")
function candidates(now = new Date()): string[] {
  const y = now.getUTCFullYear();
  const parts = ["q1-2", "q1", "q2", "q2-3", "q3-4", "q3", "q4"];
  const out: string[] = [];
  for (const yr of [y, y + 1]) for (const p of parts) out.push(`https://lemansultimate.com/special-events-calendar-${p}-${yr}/`);
  return out;
}

async function sync(db: ReturnType<typeof createClient>, onlineOnly = false) {
  if (onlineOnly) return { ok: true, report: [await syncOnline(db)] };
  const { data: st } = await db.from("lmu_settings").select("*").eq("id", 1).single();
  const report: string[] = [];
  const { data: closed } = await db.rpc("lmu_auto_complete");
  if (closed) report.push(`${closed} eventi passati a Disputato`);
  if (!st?.auto_import) {
    await db.from("lmu_settings").update({ last_import_at: new Date().toISOString(), last_import_result: [...report, "importazione automatica spenta"].join(" · ") }).eq("id", 1);
    return { ok: true, report };
  }
  let urls: string[] = [...(st.source_urls ?? [])];

  // cerca pagine nuove (solo quelle che esistono e parlano di special events)
  for (const u of candidates()) {
    if (urls.includes(u)) continue;
    try {
      const r = await fetch(u, { redirect: "follow", headers: { "User-Agent": "DSP-eSport-Manager" } });
      if (r.ok && r.url.replace(/\/+$/, "") === u.replace(/\/+$/, "")) {
        const h = await r.text();
        if (/special events/i.test(h) && parseEvents(h, u).length) { urls.push(u); report.push(`nuova pagina trovata: ${u}`); }
      }
    } catch { /* pagina non raggiungibile: si riprova domani */ }
  }

  let added = 0, updated = 0, found = 0;
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": "DSP-eSport-Manager" } });
      if (!r.ok) { report.push(`${u}: risposta ${r.status}`); continue; }
      const evs = parseEvents(await r.text(), u);
      found += evs.length;
      if (!evs.length) { report.push(`${u}: nessun evento riconosciuto (la pagina potrebbe aver cambiato formato)`); continue; }
      const { data: res, error } = await db.rpc("lmu_import", { p_events: evs, p_url: u });
      if (error) { report.push(`${u}: ${error.message}`); continue; }
      added += res?.nuovi ?? 0; updated += res?.aggiornati ?? 0;
    } catch (e) { report.push(`${u}: ${(e as Error).message}`); }
  }
  report.unshift(`${found} eventi letti, ${added} nuovi, ${updated} aggiornati`);
  report.push(await fillSpecialSlots(db));
  report.push(await syncOnline(db));
  await db.from("lmu_settings").update({ source_urls: urls, last_import_at: new Date().toISOString(), last_import_result: report.join(" · ") }).eq("id", 1);
  return { ok: true, report };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });
  try {
    const cron = req.headers.get("x-dsp-cron");
    if (cron) {
      // stesso codice interno usato dal controllo Twitch
      const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
      if (!p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
      const b = await req.json().catch(() => ({}));
      return json(200, await sync(db, b?.action === "online"));
    }
    const caller = createClient(url, anon, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json(401, { error: "Non autenticato" });
    const { data: ok } = await caller.rpc("has_permission", { p_module: "endurance", p_action: "create" });
    if (ok !== true) return json(403, { error: "Serve il permesso Le Mans Ultimate → Crea" });
    const b = await req.json().catch(() => ({}));
    return json(200, await sync(db, b?.action === "online"));
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
