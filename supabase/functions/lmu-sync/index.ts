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
// Gare online ufficiali (giornaliere): home di RaceControl.gg, la piattaforma ufficiale di Le Mans Ultimate.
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

async function syncOnline(db: ReturnType<typeof createClient>): Promise<string> {
  try {
    const r = await fetch(RACECONTROL, { headers: { "User-Agent": "DSP-eSport-Manager" } });
    if (!r.ok) return `gare online: RaceControl.gg ha risposto ${r.status}`;
    const races = parseDailyRaces(await r.text());
    if (!races.length) return "gare online: nessuna gara riconosciuta (la pagina potrebbe aver cambiato formato)";
    // l'elenco della pagina sostituisce quello precedente per le gare future (orari cambiati o tolti)
    await db.from("lmu_online_races").delete().gte("starts_at", new Date().toISOString());
    const { error } = await db.from("lmu_online_races").upsert(races, { onConflict: "tier,name,starts_at" });
    if (error) return `gare online: ${error.message}`;
    // pulizia: via le gare finite da più di un giorno
    await db.from("lmu_online_races").delete().lt("starts_at", new Date(Date.now() - 864e5).toISOString());
    return `${races.length} orari di gare online letti da RaceControl.gg`;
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
