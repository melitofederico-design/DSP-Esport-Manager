// Salute del sistema: dai dati di dsp.system_health() (migrazione 0045) ai semafori della pagina.
// Le soglie stanno tutte qui (progetto approvato il 02/12/2026): per cambiarle basta modificare questo file.

export type Level = "ok" | "warn" | "bad" | "off";
export type Item = { key: string; title: string; level: Level; text: string; advice?: string; at?: string | null; manual?: Manual };
// Voce resa verde a mano da un amministratore (migrazione 0058, tabella dsp.health_acks)
export type Ack = { key: string; level: "warn" | "bad"; until: string; note: string | null; acked_name: string | null; acked_at: string };
export type Manual = { from: Level; until: string; by: string | null; note: string | null; worse: boolean };

// le date arrivano dal database come stringhe ISO
export type Health = {
  checked_at: string;
  jobs: { name: string; schedule: string; active: boolean; last_run: string | null; last_status: string | null; last_message: string | null; last_ok: string | null; runs_24h: number; failed_24h: number }[];
  http: { total_24h: number; ok_24h: number; errors_24h: number; errors_1h: number; total_1h: number; since?: string | null; last_error: { at: string; status: number | null; message: string | null } | null } | null;
  twitch: { checked_at: string | null; last_error: string | null; is_live: boolean; channel_set: boolean } | null;
  segnalazioni: { auto: boolean; last_at: string | null; last_result: string | null } | null;
  lmu: { auto: boolean; last_at: string | null; last_result: string | null } | null;
  ai: { answers_7d: number; suggestions_7d: number; reserve_7d: number; last_at: string | null; errors_7d?: number; last_error_at?: string | null; last_error?: string | null };
  discord: { channels: number; posts_7d: number; failed_7d: number; last3_failed: boolean | null; last_error: string | null; last_error_at: string | null };
  release: { version: string; published: boolean; published_at: string | null; created_at: string; android: boolean } | null;
  space: { db_bytes: number; files_bytes: number; files_count: number };
  quality: { warnings: number };
  requests: { pending: number; oldest_at: string | null };
  // registro eventi delle funzioni server (fase B, migrazione 0046)
  events?: { errors_24h: number; warnings_24h: number; recent: SysEvent[] };
  // gare senza risultati o non convalidati, segnalazioni in ritardo (migrazione 0056)
  results?: { event_id: string; title: string; round: number | null; category: string | null; starts_on: string; missing: boolean; provisional: boolean }[];
  verdicts?: { open: number; late: number; late_7d: number; oldest_due: string | null } | null;
};
export type SysEvent = { at: string; source: string; level: "info" | "warning" | "error"; message: string };
export const SOURCE_LABEL: Record<string, string> = { "race-control-ai": "IA di Race Control", aggiornamenti: "Aggiornamenti", "discord-post": "Discord", avvisi: "Avvisi su Discord" };

// Limiti del piano gratuito di Supabase
export const DB_LIMIT = 500 * 1024 * 1024;
export const FILES_LIMIT = 1024 * 1024 * 1024;

const MIN = 60_000;
const ago = (iso: string | null | undefined, now: number) => (iso ? now - new Date(iso).getTime() : Infinity);
const mb = (b: number) => `${Math.round(b / 1024 / 1024)} MB`;
export const agoText = (iso: string | null | undefined, now: number) => {
  const m = Math.round(ago(iso, now) / MIN);
  if (!isFinite(m)) return "mai";
  if (m < 1) return "adesso";
  if (m < 60) return `${m} min fa`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${h === 1 ? "ora" : "ore"} fa`;
  return `${Math.round(h / 24)} giorni fa`;
};
const looksLikeError = (s: string | null | undefined) => !!s && /errore|error|non riuscit|impossibile|fallit|failed|timeout|401|403|500/i.test(s);

// Ogni quanti minuti gira un'attività (solo le forme usate da DSP: "*/N * * * *", "M-59/N * * * *", "M */N * * *", "M H * * *", "M H1,H2 * * *")
export function cronEveryMinutes(schedule: string): number {
  const [mi, h, dom, mo, dow] = schedule.trim().split(/\s+/);
  const step = (f: string) => (/^\*\/(\d+)$/.exec(f ?? "")?.[1] ? Number(/^\*\/(\d+)$/.exec(f)![1]) : null);
  if (step(mi) && h === "*") return step(mi)!;
  const range = /^\d+-59\/(\d+)$/.exec(mi ?? "");
  if (range && h === "*") return Number(range[1]);
  if (mi === "*" && h === "*") return 1;
  if (/^\d+$/.test(mi) && step(h)) return step(h)! * 60;
  if (/^\d+$/.test(mi) && h === "*") return 60;
  if (/^\d+$/.test(mi) && /^\d+$/.test(h) && dom === "*" && mo === "*" && dow === "*") return 24 * 60;
  // "M H1,H2 * * *": una volta al giorno in ora italiana (due ore UTC per ora legale e solare)
  if (/^\d+$/.test(mi) && /^\d+(,\d+)+$/.test(h) && dom === "*" && mo === "*" && dow === "*") return 24 * 60;
  return 24 * 60 * 7;   // forma non riconosciuta: soglia larga, nessun falso allarme
}

const JOB_LABEL: Record<string, string> = {
  "dsp-twitch": "Twitch (ogni 2 minuti)",
  "dsp-segnalazioni": "Segnalazioni da Google Sheets (ogni 10 minuti)",
  "dsp-lmu": "Le Mans Ultimate (ogni giorno)",
  "dsp-lmu-online": "Gare online LMU (ogni 3 ore)",
  "dsp-allarmi": "Avvisi su Discord e pulizia del registro (ogni 10 minuti)",
  "dsp-assenze-discord": "Assenze su Discord (ogni 10 minuti)",
  "dsp-assenze-discord-mezzanotte": "Assenze su Discord, messaggio della settimana (alle 00:01)",
};

export function evaluate(h: Health, now = Date.now()): Item[] {
  const items: Item[] = [];

  // 1. attività programmate
  for (const j of h.jobs) {
    const every = cronEveryMinutes(j.schedule);
    const title = `Attività: ${JOB_LABEL[j.name] ?? j.name}`;
    const late = ago(j.last_ok, now) > Math.max(3 * every, 15) * MIN;
    if (j.active && !j.last_run) items.push({ key: `job:${j.name}`, title, level: "ok", text: "Nuova: non ha ancora fatto il primo giro." });
    else if (!j.active) items.push({ key: `job:${j.name}`, title, level: "bad", text: "Spenta: non gira più.", advice: "Va riattivata nel database (chiedi a Claude).", at: j.last_run });
    else if (late) items.push({ key: `job:${j.name}`, title, level: "bad", text: `Nessun giro riuscito da ${agoText(j.last_ok, now).replace(" fa", "")}${j.last_message && j.last_status === "failed" ? ` · ultimo errore: ${j.last_message}` : ""}.`, advice: "Si è fermata: controlla in Supabase o chiedi a Claude.", at: j.last_run });
    else if (j.failed_24h > 0) items.push({ key: `job:${j.name}`, title, level: "warn", text: `${j.failed_24h} giri falliti su ${j.runs_24h} nelle ultime 24 ore; l'ultimo riuscito ${agoText(j.last_ok, now)}.`, at: j.last_run });
    else items.push({ key: `job:${j.name}`, title, level: "ok", text: `Ultimo giro ${agoText(j.last_run, now)} · ${j.runs_24h === 1 ? "1 giro nelle ultime 24 ore, riuscito" : `${j.runs_24h} giri nelle ultime 24 ore, tutti riusciti`}.`, at: j.last_run });
  }
  if (!h.jobs.length) items.push({ key: "jobs", title: "Attività programmate", level: "bad", text: "Nessuna attività programmata trovata.", advice: "Le sincronizzazioni automatiche non girano: chiedi a Claude." });

  // 2. chiamate alle funzioni server (Supabase conserva le risposte solo per qualche ora: si dice il periodo vero)
  const x = h.http;
  const win = (() => {
    const hrs = x?.since ? Math.max(1, Math.min(24, Math.round(ago(x.since, now) / (60 * MIN)))) : 24;
    return hrs >= 24 ? "nelle ultime 24 ore" : `nelle ultime ${hrs} ${hrs === 1 ? "ora" : "ore"}`;
  })();
  if (!x || x.total_24h === 0) items.push({ key: "http", title: "Chiamate alle funzioni server", level: "ok", text: "Nessuna chiamata registrata nelle ultime ore." });
  else if (x.total_1h > 0 && x.errors_1h === x.total_1h) items.push({ key: "http", title: "Chiamate alle funzioni server", level: "bad", text: `Tutte le ${x.total_1h} chiamate dell'ultima ora sono fallite${x.last_error ? ` (codice ${x.last_error.status ?? "nessuna risposta"}${x.last_error.message ? `: ${x.last_error.message}` : ""})` : ""}.`, advice: "Le funzioni server non rispondono: controlla i registri delle Edge Functions in Supabase.", at: x.last_error?.at });
  else if (x.errors_24h > 0) items.push({ key: "http", title: "Chiamate alle funzioni server", level: "warn", text: `${x.errors_24h} su ${x.total_24h} fallite ${win}${x.last_error ? `; l'ultima ${agoText(x.last_error.at, now)} (codice ${x.last_error.status ?? "nessuna risposta"})` : ""}.`, at: x.last_error?.at });
  else items.push({ key: "http", title: "Chiamate alle funzioni server", level: "ok", text: `${x.total_24h} chiamate ${win}, tutte riuscite.` });

  // 3. Twitch
  const t = h.twitch;
  if (!t || !t.channel_set) items.push({ key: "twitch", title: "Twitch", level: "off", text: "Canale non impostato." });
  else if (ago(t.checked_at, now) > 30 * MIN) items.push({ key: "twitch", title: "Twitch", level: "bad", text: `Non controllato da ${agoText(t.checked_at, now).replace(" fa", "")}.`, advice: "La diretta e i video non si aggiornano: guarda l'attività Twitch qui sopra.", at: t.checked_at });
  else if (t.last_error) items.push({ key: "twitch", title: "Twitch", level: "warn", text: `Ultimo controllo ${agoText(t.checked_at, now)} con errore: ${t.last_error}`, at: t.checked_at });
  else items.push({ key: "twitch", title: "Twitch", level: "ok", text: `Controllato ${agoText(t.checked_at, now)}${t.is_live ? " · in diretta adesso" : ""}.`, at: t.checked_at });

  // 4. Segnalazioni
  const s = h.segnalazioni;
  if (!s || !s.auto) items.push({ key: "segnalazioni", title: "Segnalazioni (Google Sheets)", level: "off", text: "Importazione automatica spenta." });
  else if (ago(s.last_at, now) > 60 * MIN) items.push({ key: "segnalazioni", title: "Segnalazioni (Google Sheets)", level: "bad", text: `Nessuna importazione da ${agoText(s.last_at, now).replace(" fa", "")}.`, advice: "Le nuove segnalazioni dei piloti non arrivano in Race Control.", at: s.last_at });
  else items.push({ key: "segnalazioni", title: "Segnalazioni (Google Sheets)", level: looksLikeError(s.last_result) ? "warn" : "ok", text: `Ultima importazione ${agoText(s.last_at, now)}: ${s.last_result ?? "—"}`, at: s.last_at });

  // 5. Le Mans Ultimate
  const l = h.lmu;
  if (!l || !l.auto) items.push({ key: "lmu", title: "Le Mans Ultimate", level: "off", text: "Importazione automatica spenta." });
  else if (ago(l.last_at, now) > 48 * 60 * MIN) items.push({ key: "lmu", title: "Le Mans Ultimate", level: "bad", text: `Nessuna importazione da ${agoText(l.last_at, now).replace(" fa", "")}.`, advice: "Gli eventi LMU non si aggiornano.", at: l.last_at });
  else items.push({ key: "lmu", title: "Le Mans Ultimate", level: ago(l.last_at, now) > 26 * 60 * MIN || looksLikeError(l.last_result) ? "warn" : "ok", text: `Ultima importazione ${agoText(l.last_at, now)}: ${l.last_result ?? "—"}`, at: l.last_at });

  // 6. IA di Race Control (errori dal registro eventi, fase B)
  const a = h.ai;
  const used = a.answers_7d + a.suggestions_7d;
  const errs = a.errors_7d ?? 0;
  const failingNow = errs > 0 && ago(a.last_error_at, now) < 24 * 60 * MIN && ago(a.last_error_at, now) < ago(a.last_at, now);
  const errText = errs > 0 ? ` · ${errs} ${errs === 1 ? "richiesta senza risposta" : "richieste senza risposta"} (l'ultima ${agoText(a.last_error_at, now)}${a.last_error ? `: ${a.last_error}` : ""})` : "";
  if (failingNow) items.push({ key: "ai", title: "IA di Race Control", level: "bad", text: `L'ultima richiesta all'IA non ha avuto risposta${a.last_error ? `: ${a.last_error}` : ""}.`, advice: "Riprova tra qualche minuto; se continua, Groq e Gemini potrebbero essere entrambi fermi o le chiavi scadute.", at: a.last_error_at });
  else if (used === 0 && errs === 0) items.push({ key: "ai", title: "IA di Race Control", level: "ok", text: "Non usata negli ultimi 7 giorni.", at: a.last_at });
  else items.push({ key: "ai", title: "IA di Race Control", level: a.reserve_7d > 0 || errs > 0 ? "warn" : "ok",
    text: `${used} risposte negli ultimi 7 giorni${a.reserve_7d > 0 ? `, di cui ${a.reserve_7d} dalla riserva Gemini (Groq era al limite o non ha risposto)` : used ? ", tutte da Groq" : ""}${used ? ` · ultima ${agoText(a.last_at, now)}` : ""}${errText}.`, at: a.last_at });

  // 7. Discord
  const d = h.discord;
  if (!d.channels) items.push({ key: "discord", title: "Discord", level: "off", text: "Nessun canale collegato." });
  else if (d.last3_failed) items.push({ key: "discord", title: "Discord", level: "bad", text: `Le ultime 3 pubblicazioni sono fallite${d.last_error ? `: ${d.last_error}` : ""}.`, advice: "Controlla i canali in Esportazioni → Canali Discord (webhook cancellato o cambiato?).", at: d.last_error_at });
  else if (d.failed_7d > 0) items.push({ key: "discord", title: "Discord", level: "warn", text: `${d.failed_7d} pubblicazioni fallite su ${d.posts_7d} negli ultimi 7 giorni${d.last_error ? `; l'ultima: ${d.last_error}` : ""}.`, at: d.last_error_at });
  else items.push({ key: "discord", title: "Discord", level: "ok", text: d.posts_7d ? `${d.posts_7d} pubblicazioni negli ultimi 7 giorni, tutte riuscite.` : `${d.channels} canali collegati; nessuna pubblicazione negli ultimi 7 giorni.` });

  // 8. Aggiornamenti dell'app
  const r = h.release;
  if (!r) items.push({ key: "release", title: "Aggiornamenti dell'app", level: "warn", text: "Nessuna versione registrata." });
  else if (!r.published) items.push({ key: "release", title: "Aggiornamenti dell'app", level: ago(r.created_at, now) > 60 * MIN ? "bad" : "warn", text: `Versione ${r.version} caricata ma non pubblicata (${agoText(r.created_at, now)}).`, advice: ago(r.created_at, now) > 60 * MIN ? "Il rilascio si è fermato a metà: va rilanciato." : "Rilascio in corso.", at: r.created_at });
  else if (!r.android) items.push({ key: "release", title: "Aggiornamenti dell'app", level: "warn", text: `Versione ${r.version} pubblicata per Windows, senza APK Android.`, at: r.published_at });
  else items.push({ key: "release", title: "Aggiornamenti dell'app", level: "ok", text: `Versione ${r.version} pubblicata ${agoText(r.published_at, now)} per Windows e Android.`, at: r.published_at });

  // 9. Spazio
  const sp = h.space;
  const pct = (v: number, max: number) => Math.round((v / max) * 100);
  const worst = Math.max(sp.db_bytes / DB_LIMIT, sp.files_bytes / FILES_LIMIT);
  items.push({ key: "space", title: "Spazio", level: worst > 0.9 ? "bad" : worst > 0.7 ? "warn" : "ok",
    text: `Database ${mb(sp.db_bytes)} su 500 MB (${pct(sp.db_bytes, DB_LIMIT)}%) · file ${mb(sp.files_bytes)} su 1 GB (${pct(sp.files_bytes, FILES_LIMIT)}%, ${sp.files_count} file).`,
    advice: worst > 0.7 ? "Vicino al limite del piano gratuito: chiedi a Claude cosa si può pulire." : undefined });

  // 10. Qualità dei dati (solo avvisi, mai rosso)
  items.push({ key: "quality", title: "Qualità dei dati", level: h.quality.warnings > 0 ? "warn" : "ok",
    text: h.quality.warnings > 0 ? `${h.quality.warnings} avvisi da controllare.` : "Nessun avviso.",
    advice: h.quality.warnings > 0 ? "Apri Registro operazioni → Controlli per i dettagli." : undefined });

  // 11. Richieste di accesso dei piloti
  const q = h.requests;
  items.push({ key: "requests", title: "Richieste di accesso dei piloti", level: q.pending > 0 && ago(q.oldest_at, now) > 3 * 24 * 60 * MIN ? "warn" : "ok",
    text: q.pending > 0 ? `${q.pending} in attesa, la più vecchia ${agoText(q.oldest_at, now)}.` : "Nessuna richiesta in attesa.",
    advice: q.pending > 0 ? "Si approvano in Anagrafica iscritti." : undefined });

  // 12. Risultati di gara: inseriti e convalidati dopo ogni gara
  if (h.results) {
    const rs = h.results;
    const day = (iso: string) => Math.floor((now - new Date(`${iso}T23:59:59`).getTime()) / (24 * 60 * MIN));
    const name = (x: (typeof rs)[number]) => `${x.category ?? ""} R${x.round ?? "?"} ${x.title}`.trim();
    const miss = rs.filter((x) => x.missing), prov = rs.filter((x) => !x.missing && x.provisional);
    const parts = [
      miss.length ? `${miss.length === 1 ? "manca il risultato di" : `mancano i risultati di ${miss.length} gare:`} ${miss.map(name).join(", ")}` : "",
      prov.length ? `${prov.length === 1 ? "da convalidare:" : `${prov.length} da convalidare:`} ${prov.map(name).join(", ")}` : "",
    ].filter(Boolean);
    const oldest = rs.reduce((m, x) => Math.max(m, day(x.starts_on)), 0);
    items.push({ key: "results", title: "Risultati di gara", level: !rs.length ? "ok" : oldest > 3 ? "bad" : "warn",
      text: rs.length ? `${parts.join(" · ")}.` : "Tutte le gare passate hanno i risultati inseriti e convalidati.",
      advice: rs.length ? "Inseriscili in Risultati e premi \"Convalida\": finché sono provvisori la classifica non è definitiva." : undefined });
  }

  // 13. Puntualità dei giudici: segnalazioni ancora aperte dopo la scadenza del responso
  const v = h.verdicts;
  if (v) items.push({ key: "verdicts", title: "Responsi dei giudici", level: v.late_7d > 0 ? "bad" : v.late > 0 ? "warn" : "ok",
    text: v.late > 0 ? `${v.late} ${v.late === 1 ? "segnalazione è" : "segnalazioni sono"} ancora da decidere oltre la scadenza${v.late_7d > 0 ? ` (${v.late_7d} da più di 7 giorni)` : ""}; la più vecchia è scaduta ${agoText(v.oldest_due, now)}.`
      : v.open > 0 ? `${v.open} ${v.open === 1 ? "segnalazione" : "segnalazioni"} da decidere, tutte entro la scadenza.` : "Nessuna segnalazione da decidere.",
    advice: v.late > 0 ? "Apri Race Control: quelle in ritardo hanno il segno rosso. Se sono già state decise fuori dall'app, segnatele come Decisa o Archiviata." : undefined,
    at: v.oldest_due });

  return items;
}

// Applica le voci rese verdi a mano: restano verdi fino alla scadenza, ma se nel frattempo
// peggiorano (gialla segnata verde che diventa rossa) tornano del loro colore, con l'avviso.
const RANK: Record<Level, number> = { off: 0, ok: 0, warn: 1, bad: 2 };
export function applyAcks(items: Item[], acks: Ack[], now = Date.now()): Item[] {
  const byKey = new Map(acks.filter((a) => new Date(a.until).getTime() > now).map((a) => [a.key, a]));
  return items.map((i) => {
    const a = byKey.get(i.key);
    if (!a || RANK[i.level] === 0) return i;
    const manual: Manual = { from: i.level, until: a.until, by: a.acked_name, note: a.note, worse: RANK[i.level] > RANK[a.level] };
    return manual.worse ? { ...i, manual } : { ...i, level: "ok" as Level, manual };
  });
}

export const summary = (items: Item[]) => {
  const bad = items.filter((i) => i.level === "bad").length, warn = items.filter((i) => i.level === "warn").length;
  return { bad, warn, level: (bad ? "bad" : warn ? "warn" : "ok") as Level,
    text: bad + warn === 0 ? "Tutto funziona" : `${bad + warn} ${bad + warn === 1 ? "cosa" : "cose"} da controllare` };
};
