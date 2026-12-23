// Le Mans Ultimate su Discord (richiesta DSP del 23/12/2026, grafica approvata dal proprietario):
// - ogni martedì dalle 12:00 lo specchietto con le gare della settimana (special event, gara della settimana, Beginner,
//   Intermediate, Advanced) con classi e circuiti, e il tag al ruolo LMU;
// - per ogni special event il messaggio con Ci sono / Forse / No: il pilota sceglie più classi e più orari.
// I dati arrivano da LMU Helper (lmuhelper.com), che trascrive il calendario del Discord ufficiale: mai orari inventati.
import type { Api } from "./ingresso.ts";
import { EN_BUTTON } from "./en.ts";
import { safe } from "./logic.ts";

export const CANALE_LMU = "✅presenze-endurance";
const CATEGORIA = "Team Esport LMU";
const IMG = "https://raw.githubusercontent.com/melitofederico-design/DSP-Esport-Manager/main/docs/discord/lmu/";
const V = 1n << 10n, S = 1n << 11n, H = 1n << 16n;
const EPHEMERAL = 64;

export type Series = {
  id: string; kind: string; name: string; tier?: string; trackName?: string; trackVariant?: string; classes?: string[]; classesRaw?: string;
  raceMinutes?: number | null; startEveryMinutes?: number; schedule?: { days: string[]; timesUtc: string[] };
};
export type Week = { weekStart: string; series: Series[]; dailyRotation?: Record<string, string[] | undefined> };
export type LmuEvent = { id: string; name: string; track: string | null; duration_hours: number | null; week_start: string; classes: string[]; slots: string[]; status: string };
export type Answer = { name: string; status: string; classes: string[]; slots: string[] };

/** Settimane contenute nella pagina di LMU Helper (stessa lettura di lmu-sync). */
export function weeksOf(html: string): Week[] {
  let txt = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try { txt += JSON.parse(`"${m[1]}"`); } catch { /* pezzo non leggibile */ }
  }
  const i = txt.indexOf('{"weeks":[');
  if (i < 0) return [];
  let depth = 0, str = false, esc = false;
  for (let k = i; k < txt.length; k++) {
    const c = txt[k];
    if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) {
      try {
        const w = (JSON.parse(txt.slice(i, k + 1)) as { weeks: Week[] }).weeks;
        return w.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x?.weekStart ?? "") && Array.isArray(x.series) && x.series.length);
      } catch { return []; }
    }
  }
  return [];
}

// ---------------------------------------------------------------- testi
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const UTC_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const giorno = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return { wd: GIORNI[x.getUTCDay()], n: x.getUTCDate(), m: MESI[x.getUTCMonth()] }; };

/** "Sab 2 e dom 3 gennaio" (mese ripetuto solo se cambia) */
export function giorni(dates: string[]): string {
  const g = dates.map(giorno);
  const parts = g.map((x, i) => `${i ? x.wd.toLowerCase() : x.wd} ${x.n}${i === g.length - 1 || g[i + 1].m !== x.m ? ` ${x.m}` : ""}`);
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}
export function periodo(weekStart: string): string {
  const a = giorno(weekStart), b = giorno(plus(weekStart, 6));
  return a.m === b.m ? `${a.n} – ${b.n} ${b.m}` : `${a.n} ${a.m} – ${b.n} ${b.m}`;
}
const oraRoma = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const roma = (t: number) => { const p = Object.fromEntries(oraRoma.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };

/** Righe con giorni e orari in ora italiana; con più di 8 partenze regolari si scrive "ogni N ore". */
export function orari(weekStart: string, s: Series): string[] {
  const groups = new Map<string, string[]>();
  for (let i = 0; i < 7; i++) {
    const day = plus(weekStart, i);
    if (!s.schedule?.days?.includes(UTC_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()])) continue;
    const mins = (s.schedule.timesUtc ?? []).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; }).sort((a, b) => a - b);
    if (!mins.length) continue;
    const txt = mins.map((m) => { const r = roma(Date.parse(`${day}T00:00:00Z`) + m * 6e4); return `\`${r.time}\`${r.date > day ? " (notte dopo)" : ""}`; });
    const step = mins[1] - mins[0], regolare = mins.length > 8 && mins.every((m, k) => !k || m - mins[k - 1] === step);
    const line = regolare ? `ogni ${durata(step)}, dalle ${txt[0]} alle ${txt[txt.length - 1]}` : txt.join(" ");
    groups.set(line, [...(groups.get(line) ?? []), day]);
  }
  return [...groups].map(([line, days]) => `🗓️ **${giorni(days)}**\n${line}`);
}
/** 60 → "ora", 120 → "2 ore", 48 → "48 minuti" (dopo "ogni") */
const durata = (m: number) => (m === 60 ? "ora" : m % 60 === 0 ? `${m / 60} ore` : `${m} minuti`);
const lunga = (m: number | null | undefined) => (!m ? "" : m >= 180 ? ` · ⏱️ ${String(Math.round(m / 6) / 10).replace(".", ",")} ore` : ` · ⏱️ ${m} min`);

const CLASSI: Record<string, [string, string, string]> = {   // codice → colore, nome su Discord, nome nel database (come la pagina ufficiale)
  LMH: ["🟥", "Hypercar", "Hypercar"], LMP2WEC: ["🟦", "LMP2 (WEC)", "WEC LMP2"], LMP2ELMS: ["🟦", "LMP2 (ELMS)", "ELMS LMP2"], LMP3: ["🟪", "LMP3", "LMP3"],
  LMGT3: ["🟩", "LMGT3", "LMGT3"], LMGTE: ["🟧", "LMGTE Am", "LMGTE"], G56: ["🟨", "Garage 56 NASCAR", "Garage 56"],
};
/** Classe come scritta nel database → [colore, nome su Discord] */
export function classe(name: string): [string, string] {
  const f = Object.values(CLASSI).find((c) => c[2].toLowerCase() === name.toLowerCase() || c[1].toLowerCase() === name.toLowerCase());
  if (f) return [f[0], f[1]];
  const k = ([["hyper", "LMH"], ["lmp2", "LMP2WEC"], ["lmp3", "LMP3"], ["lmgt3", "LMGT3"], ["gte", "LMGTE"], ["garage", "G56"]] as const).find(([t]) => name.toLowerCase().includes(t));
  return [k ? CLASSI[k[1]][0] : "⬜", name];
}
export const classiDb = (s: Series) => (s.classes ?? []).map((c) => CLASSI[c]?.[2] ?? c);
function classi(s: Series): string {
  const raw = (s.classesRaw ?? "").trim();
  if (/^all$/i.test(raw)) return "🏁 Tutte le classi";
  const list = s.classes ?? [];
  // una sola auto (es. "McLaren 720S LMGT3"): si scrive il modello
  if (list.length === 1 && raw && !/class$/i.test(raw) && !/^(hypercar|lmp|lmgt|garage)/i.test(raw)) return `${CLASSI[list[0]]?.[0] ?? "⬜"} ${safe(raw)}`;
  return list.map((c) => (CLASSI[c] ? `${CLASSI[c][0]} ${CLASSI[c][1]}` : `⬜ ${safe(c)}`)).join("  ");
}

const PISTE: [RegExp, string][] = [[/le mans|sarthe/i, "le-mans"], [/portim/i, "portimao"], [/sebring/i, "sebring"], [/monza/i, "monza"], [/spa\b/i, "spa"], [/road atlanta/i, "road-atlanta"],
  [/daytona/i, "daytona"], [/qatar|lusail/i, "qatar"], [/silverstone/i, "silverstone"], [/imola/i, "imola"], [/indianapolis|brickyard/i, "indianapolis"], [/watkins/i, "watkins-glen"], [/bahrain/i, "bahrain"],
  [/cota|americas/i, "cota"], [/long beach/i, "long-beach"], [/paul ricard|castellet/i, "paul-ricard"], [/interlagos/i, "interlagos"], [/fuji/i, "fuji"], [/barcelona/i, "barcelona"], [/laguna/i, "laguna-seca"]];
export const PISTE_ID = PISTE.map((p) => p[1]);
const pista = (track: string | null | undefined, colore: "oro" | "viola") => { const p = PISTE.find(([re]) => re.test(track ?? "")); return p ? { thumbnail: { url: `${IMG}${p[1]}-${colore}.png` } } : {}; };
const luogo = (s: Series) => (s.trackName ? `📍 ${safe(s.trackName)}${s.trackVariant && !/^(WEC|RC|ELMS|GP)$/i.test(s.trackVariant) ? ` (${safe(s.trackVariant)})` : ""}` : "📍 Circuito da annunciare");

const LIVELLI = [["beginner", "🟢 BEGINNER", 0x2ecc71], ["intermediate", "🟡 INTERMEDIATE", 0xf1c40f], ["advanced", "🔴 ADVANCED", 0xe74c3c]] as const;

/** Lo specchietto della settimana. roleId = ruolo da taggare (vuoto = nessun tag). */
export function specchietto(w: Week, roleId = "") {
  const speciali = w.series.filter((s) => s.kind === "special"), settimanali = w.series.filter((s) => s.kind === "weekly"), daily = w.series.filter((s) => s.kind === "daily");
  const conta = (n: number, uno: string, tanti: string) => (n === 0 ? "" : n === 1 ? uno : `${n} ${tanti}`);
  const riassunto = [conta(speciali.length, "uno special event", "special events"), conta(settimanali.length, "una gara della settimana", "gare della settimana"), conta(daily.length, "una gara sempre aperta", "gare sempre aperte")].filter(Boolean);
  // deno-lint-ignore no-explicit-any
  const embeds: any[] = [{ title: `📅 ${periodo(w.weekStart)}`, color: 0xff5128, image: { url: `${IMG}banner.jpg` },
    description: riassunto.length > 1 ? `Questa settimana: ${riassunto.slice(0, -1).join(", ")} e ${riassunto[riassunto.length - 1]}.` : `Questa settimana: ${riassunto[0] ?? "nessuna gara"}.` }];
  const grande = (s: Series, coda = "") => [`**${safe(s.name)}**`, `${luogo(s)}${lunga(s.raceMinutes)}`, classi(s), "", ...orari(w.weekStart, s), ...(coda ? ["", coda] : [])].join("\n");
  for (const s of speciali.slice(0, 3)) embeds.push({ title: "🏆 SPECIAL EVENT", color: 0xffc83d, description: grande(s, "👇 **Ci sei? Rispondi qui sotto**"), ...pista(s.trackName, "oro") });
  for (const s of settimanali.slice(0, 3)) embeds.push({ title: "⭐ GARA DELLA SETTIMANA", color: 0xb48cff, description: grande(s), ...pista(s.trackName, "viola") });
  for (const [tier, title, color] of LIVELLI) {
    const list = daily.filter((s) => s.tier === tier);
    if (!list.length) continue;
    const rot = w.dailyRotation?.[tier] ?? [], first = rot.map((id) => list.find((s) => s.id === id)).find((s) => s?.startEveryMinutes);
    const ogni = rot.length === list.length && first ? `*Ogni gara riparte circa ogni ${durata(first.startEveryMinutes! * rot.length)}*\n\n` : "";
    embeds.push({ title, color, description: ogni + list.map((s) => `**${safe(s.name)}**\n${luogo(s)}${lunga(s.raceMinutes)}\n${classi(s)}`).join("\n\n") });
  }
  embeds[embeds.length - 1].footer = { text: "Orari in ora italiana · Fonte: LMU Helper, sito non ufficiale" };
  // limite di Discord: 6000 caratteri in tutto
  let tot = embeds.reduce((n, e) => n + e.title.length + (e.description?.length ?? 0), 100);
  for (const e of [...embeds].reverse()) { if (tot <= 5900) break; const n = Math.min(e.description.length - 100, tot - 5900 + 2); if (n > 0) { e.description = e.description.slice(0, -n) + "…"; tot -= n - 1; } }
  return { content: `${roleId ? `<@&${roleId}> e` : "E"}cco le gare della settimana! 🏁`, embeds, components: [{ type: 1, components: [EN_BUTTON("lmu:en")] }], allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] } };
}

/** Date vere delle fasce "Sab 19:00": la settimana di gara va da martedì a lunedì. */
function righeFasce(ev: LmuEvent): string {
  const by = new Map<string, string[]>();
  for (const sl of ev.slots) {
    const [wd, t] = sl.split(" "), i = [0, 1, 2, 3, 4, 5, 6].find((n) => giorno(plus(ev.week_start, n)).wd === wd);
    if (i === undefined || !t) continue;
    const d = plus(ev.week_start, i); by.set(d, [...(by.get(d) ?? []), `\`${t}\``]);
  }
  const g = new Map<string, string[]>();
  for (const [d, ts] of [...by].sort()) g.set(ts.join(" "), [...(g.get(ts.join(" ")) ?? []), d]);
  return [...g].map(([ts, ds]) => `🗓️ **${giorni(ds)}**\n${ts}`).join("\n") || "🗓️ Orari non ancora pubblicati";
}
const evLuogo = (ev: LmuEvent) => `📍 ${safe(ev.track ?? "Circuito da annunciare")}${lunga(ev.duration_hours ? ev.duration_hours * 60 : null)}`;

/** Messaggio dello special event con i pulsanti. */
export function messaggioEvento(ev: LmuEvent, answers: Answer[], closed = false, roleId = "") {
  const nomi = (st: string) => { const l = answers.filter((a) => a.status === st).map((a) => safe(a.name)); const t = l.slice(0, 40).join(", "); return `(${l.length})**${l.length ? `: ${t}${l.length > 40 ? "…" : ""}` : ""}`; };
  return {
    content: roleId ? `<@&${roleId}> nuovo special event! 🏁` : "",
    embeds: [{
      title: `🏁 ${safe(ev.name)}`.slice(0, 250), color: closed ? 0x80848e : 0xffc83d, ...pista(`${ev.track ?? ""} ${ev.name}`, "oro"),
      description: [evLuogo(ev), ev.classes.map((c) => classe(c).map((x) => safe(x)).join(" ")).join("  "), "", righeFasce(ev), "", `✅ **Ci sono ${nomi("yes")}`, `❔ **Forse ${nomi("maybe")}`].join("\n").slice(0, 4000),
      footer: { text: closed ? "Evento concluso." : "Puoi scegliere più classi e più orari, e cambiare idea quando vuoi." },
    }],
    components: closed ? [] : [{ type: 1, components: [
      { type: 2, style: 3, label: "Ci sono", emoji: { name: "✅" }, custom_id: `lmu:p:yes:${ev.id}` },
      { type: 2, style: 2, label: "Forse", emoji: { name: "❔" }, custom_id: `lmu:p:maybe:${ev.id}` },
      { type: 2, style: 4, label: "No", emoji: { name: "✖️" }, custom_id: `lmu:p:no:${ev.id}` },
      EN_BUTTON("lmu:en"),
    ] }],
    allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] },
  };
}

// ---------------------------------------------------------------- clic dei piloti
export type Store = {
  event: (id: string) => Promise<LmuEvent | null>;
  answer: (ev: string, st: string, classes: string[], slots: string[]) => Promise<{ error?: string; linked?: boolean }>;
};
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const isLmu = (cid: string) => new RegExp(`^lmu:(p:(yes|maybe|no)|c:(yes|maybe)|s:(yes|maybe):\\d{1,3}):${UUID}$`).test(cid);

/** Passi: risposta → classi → orari. Le classi scelte viaggiano nel custom_id come numero (un bit per classe). */
export async function clic(store: Store, cid: string, values: string[], ephemeral: boolean): Promise<{ type: number; data: Record<string, unknown>; saved?: string }> {
  const p = cid.split(":"), kind = p[1], st = p[2], id = p[p.length - 1];
  const out = (content: string, components: unknown[] = [], saved?: string) => ({ type: ephemeral ? 7 : 4, data: { content, components, embeds: [], flags: EPHEMERAL, allowed_mentions: { parse: [] } }, saved });
  const ev = await store.event(id);
  if (!ev || ev.status !== "scheduled") return out("Questo evento non è più aperto.");
  const cl = ev.classes.slice(0, 7), slots = ev.slots.slice(0, 25), nome = `**${safe(ev.name)}**`;
  const save = async (classes: string[], sl: string[]) => {
    const r = await store.answer(id, st, classes, sl);
    if (r.error) return out(r.error);
    const testo = st === "no" ? `Segnato: per ${nome} non ci sei.` : `✅ Fatto! ${st === "maybe" ? "Sei segnato come **Forse**" : "**Ci sei**"} per ${nome}.${classes.length ? `\n${classes.map((c) => classe(c).join(" ")).join("  ")}` : ""}${sl.length ? `\n🗓️ ${sl.map((x) => `\`${x}\``).join(" ")}` : ""}`;
    return out(`${testo}${r.linked === false ? "\n\nSei nuovo per l'app DSP: lo staff ti collega al tuo profilo, la risposta vale già da adesso." : ""}\n\nHai cambiato idea? Premi di nuovo un pulsante nel messaggio dell'evento.`, [], id);
  };
  const chiediOrari = (scelte: string[]) => {
    const mask = cl.reduce((n, c, i) => n | (scelte.includes(c) ? 1 << i : 0), 0);
    return out(`**Passo 2 di 2 · In quali orari puoi correre?**\n${scelte.map((c) => classe(c).join(" ")).join("  ")}\nApri l'elenco e tocca **tutti** gli orari che ti vanno bene.`, [
      { type: 1, components: [{ type: 3, custom_id: `lmu:s:${st}:${mask}:${id}`, placeholder: "Scegli uno o più orari", min_values: 1, max_values: slots.length,
        options: slots.map((x) => { const d = [0, 1, 2, 3, 4, 5, 6].map((n) => giorno(plus(ev.week_start, n))).find((g) => g.wd === x.split(" ")[0]); return { label: d ? `${d.wd} ${d.n} ${d.m} · ${x.split(" ")[1]}` : x, value: x }; }) }] },
      ...(cl.length > 1 ? [{ type: 1, components: [{ type: 2, style: 2, label: "Cambia classi", custom_id: `lmu:p:${st}:${id}` }] }] : []),
    ]);
  };
  if (kind === "p") {
    if (st === "no") return save([], []);
    if (cl.length < 2) return slots.length ? chiediOrari(cl) : save(cl, []);
    return out(`**Passo 1 di 2 · Con quali classi correresti?**\n${nome}\nApri l'elenco e tocca **tutte** quelle che ti vanno bene.`, [
      { type: 1, components: [{ type: 3, custom_id: `lmu:c:${st}:${id}`, placeholder: "Scegli una o più classi", min_values: 1, max_values: cl.length,
        options: cl.map((c) => ({ label: classe(c)[1], value: c, emoji: { name: classe(c)[0] } })) }] }]);
  }
  if (kind === "c") { const v = cl.filter((c) => values.includes(c)); return slots.length ? chiediOrari(v) : save(v, []); }
  const mask = Number(p[3]);
  return save(cl.filter((_, i) => mask & (1 << i)), slots.filter((x) => values.includes(x)));
}

// ---------------------------------------------------------------- pubblicazione
export type Post = { id?: string; kind: "settimana" | "evento"; week_start: string; event_id: string | null; channel_id: string; message_id: string; test: boolean; closed: boolean };
export type Db = {
  cfg: () => Promise<{ mode: string; channel_id: string | null; role_name: string }>;
  setCfg: (r: Record<string, unknown>) => Promise<void>;
  weeks: () => Promise<Week[]>;
  /** aggiunge l'evento se manca (e gli orari) e lo restituisce */
  ensureEvent: (weekStart: string, s: Series) => Promise<LmuEvent | null>;
  event: (id: string) => Promise<LmuEvent | null>;
  answers: (id: string) => Promise<Answer[]>;
  posts: () => Promise<Post[]>;
  addPost: (p: Post) => Promise<void>;
  closePost: (id: string) => Promise<void>;
  removePost: (id: string) => Promise<void>;
};
/** Martedì in cui è iniziata la settimana di gara */
export const martedi = (date: string) => plus(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 5) % 7));

async function pubblica(api: Api, db: Db, channel: string, w: Week, roleId: string, test: boolean, posts: Post[]) {
  const post = (body: unknown) => api(`/channels/${channel}/messages`, { method: "POST", body: JSON.stringify(body) });
  const out = { specchietto: false, eventi: 0 };
  if (!posts.some((p) => p.kind === "settimana" && p.week_start === w.weekStart && p.test === test)) {
    const m = await post(specchietto(w, roleId));
    await db.addPost({ kind: "settimana", week_start: w.weekStart, event_id: null, channel_id: channel, message_id: m.id, test, closed: false });
    out.specchietto = true;
  }
  for (const s of w.series.filter((x) => x.kind === "special")) {
    const ev = await db.ensureEvent(w.weekStart, s);
    if (!ev || ev.status !== "scheduled" || posts.some((p) => p.event_id === ev.id && p.test === test)) continue;
    // il tag parte una volta sola se esce insieme allo specchietto
    const m = await post(messaggioEvento(ev, await db.answers(ev.id), false, out.specchietto ? "" : roleId));
    await db.addPost({ kind: "evento", week_start: w.weekStart, event_id: ev.id, channel_id: channel, message_id: m.id, test, closed: false });
    out.eventi++;
  }
  return out;
}

export async function aggiorna(api: Api, db: Db, eventId: string, oggi: string) {
  const ev = await db.event(eventId);
  if (!ev) return 0;
  const closed = ev.status !== "scheduled" || oggi >= plus(ev.week_start, 7), answers = await db.answers(eventId);
  let n = 0;
  for (const p of (await db.posts()).filter((x) => x.event_id === eventId && !x.closed)) {
    const { content: _c, allowed_mentions: _a, ...body } = messaggioEvento(ev, answers, closed);   // il testo con il tag resta com'è
    try { await api(`/channels/${p.channel_id}/messages/${p.message_id}`, { method: "PATCH", body: JSON.stringify({ ...body, allowed_mentions: { parse: [] } }) }); n++; }
    catch (e) { if (!/Discord 404/.test((e as Error).message)) throw e; await db.closePost(p.id!); continue; }   // messaggio cancellato a mano
    if (closed) await db.closePost(p.id!);
  }
  return n;
}

// Passi interni (solo dal database):
//  "stato"    sola lettura;   "prepara"  crea il canale, visibile solo agli amministratori;
//  "prova"    pubblica la prossima settimana nel canale, senza tag;   "pulisci"  toglie i messaggi di prova;
//  "apri"     apre il canale (sola lettura) a chi ha il ruolo LMU e accende la pubblicazione del martedì;
//  "anticipa" pubblica subito, con il tag, l'ultima settimana presente sul sito (il martedì non viene ripetuta);
//  "giro"     controllo di ogni ora.
export async function lmuStep(api: Api, db: Db, g: string, step: string, now: number) {
  const cfg = await db.cfg(), r = roma(now);
  if (step === "giro") {
    if (!cfg.channel_id) return { spento: true };
    const posts = await db.posts();
    let aggiornati = 0; const errori: string[] = [];
    for (const id of new Set(posts.filter((p) => p.event_id && !p.closed).map((p) => p.event_id!))) await aggiorna(api, db, id, r.date).then((n) => { aggiornati += n; }).catch((e) => errori.push((e as Error).message));
    if (cfg.mode !== "attivo") return { aggiornati, errori };
    const ws = martedi(r.date), uscito = posts.some((p) => p.kind === "settimana" && p.week_start === ws && !p.test);
    // martedì dalle 12:00; se la fonte è in ritardo si riprova ogni ora fino a mercoledì. Dopo lo specchietto si guardano solo i nuovi special events
    if (!uscito && !((r.date === ws && r.time >= "12:00") || r.date === plus(ws, 1))) return { aggiornati, errori };
    if (uscito && Number(r.time.slice(0, 2)) % 6) return { aggiornati, errori };   // la fonte si rilegge solo 4 volte al giorno
    const w = (await db.weeks()).find((x) => x.weekStart === ws);
    if (!w) return { aggiornati, errori, attesa: "la settimana non è ancora sul sito" };
    const role = ((await api(`/guilds/${g}/roles`)) as { id: string; name: string }[]).find((x) => x.name === cfg.role_name);
    if (!role) throw new Error(`ruolo "${cfg.role_name}" non trovato`);
    return { aggiornati, errori, ...await pubblica(api, db, cfg.channel_id, w, role.id, false, posts) };
  }
  // deno-lint-ignore no-explicit-any
  const channels = (await api(`/guilds/${g}/channels`)) as any[], roles = (await api(`/guilds/${g}/roles`)) as { id: string; name: string }[];
  const role = roles.find((x) => x.name === cfg.role_name), ch = channels.find((c) => c.name === CANALE_LMU && c.type === 0);
  if (step === "stato") return { modo: cfg.mode, canale: !!ch, collegato: !!ch && ch.id === cfg.channel_id, ruolo: !!role, visibile_al_ruolo: !!ch?.permission_overwrites?.some((o: { id: string; allow: string }) => o.id === role?.id && (BigInt(o.allow) & V)), messaggi: (await db.posts()).map(({ kind, week_start, test, closed }) => ({ kind, week_start, test, closed })) };
  if (step === "prepara") {
    const cat = channels.filter((c) => c.type === 4 && c.name.trim().toLowerCase() === CATEGORIA.toLowerCase());
    if (cat.length !== 1 || !role) throw new Error(`categoria "${CATEGORIA}" o ruolo LMU non trovati: non cambio niente`);
    const me = await api("/users/@me"), info = channels.find((c) => c.parent_id === cat[0].id && c.name.endsWith("info-endurance"));
    const c = ch ?? await api(`/guilds/${g}/channels`, { method: "POST", body: JSON.stringify({
      name: CANALE_LMU, type: 0, parent_id: cat[0].id, topic: "Gare LMU della settimana e presenze per gli special events. Per scrivere: info-endurance.", ...(info ? { position: info.position + 1 } : {}),
      permission_overwrites: [{ id: g, type: 0, allow: "0", deny: String(V | S) }, { id: me.id, type: 1, allow: String(V | S | H), deny: "0" }] }) });
    await db.setCfg({ channel_id: c.id });
    return { canale: CANALE_LMU, creato: !ch, visibile: "solo amministratori" };
  }
  if (!ch || ch.id !== cfg.channel_id) throw new Error("prima serve il passo prepara");
  if (step === "prova" || step === "anticipa") {
    const w = (await db.weeks()).filter((x) => x.weekStart > r.date || plus(x.weekStart, 7) > r.date).sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0];
    if (!w) throw new Error("nessuna settimana sul sito");
    if (step === "anticipa" && (cfg.mode !== "attivo" || !role)) throw new Error("pubblicazione spenta o ruolo LMU non trovato");
    return { settimana: w.weekStart, ...await (step === "prova" ? pubblica(api, db, ch.id, w, "", true, await db.posts()) : pubblica(api, db, ch.id, w, role!.id, false, await db.posts())) };
  }
  const pulisci = async () => {
    let n = 0;
    for (const p of (await db.posts()).filter((x) => x.test)) {
      await api(`/channels/${p.channel_id}/messages/${p.message_id}`, { method: "DELETE" }).catch((e) => { if (!/Discord 404/.test((e as Error).message)) throw e; });
      await db.removePost(p.id!); n++;
    }
    return n;
  };
  if (step === "pulisci") return { tolti: await pulisci() };
  if (step === "inglese") {   // mette il pulsante English negli specchietti già usciti (nessun tag: è una modifica)
    let n = 0;
    for (const p of (await db.posts()).filter((x) => x.kind === "settimana" && !x.closed && !x.test)) {
      await api(`/channels/${p.channel_id}/messages/${p.message_id}`, { method: "PATCH", body: JSON.stringify({ components: [{ type: 1, components: [EN_BUTTON("lmu:en")] }] }) }); n++;
    }
    return { aggiornati: n };
  }
  if (step === "apri") {
    if (!role) throw new Error("ruolo LMU non trovato");
    const tolti = await pulisci(), ow = (ch.permission_overwrites as { id: string }[]).filter((o) => o.id !== role.id);
    await api(`/channels/${ch.id}`, { method: "PATCH", body: JSON.stringify({ permission_overwrites: [...ow, { id: role.id, type: 0, allow: String(V | H), deny: String(S | 1n << 35n | 1n << 36n | 1n << 38n) }] }) });
    await db.setCfg({ mode: "attivo" });
    return { aperto_a: cfg.role_name, prove_tolte: tolti, prossimo: "martedì dalle 12:00" };
  }
  throw new Error("passo sconosciuto");
}
