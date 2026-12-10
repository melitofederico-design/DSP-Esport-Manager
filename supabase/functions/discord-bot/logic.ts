// Parti "pure" della funzione discord-bot (senza database né rete), provate in logic_test.ts.
export type QueueRow = {
  kind: "absent" | "offer"; pos: number; driver_id: string; nickname: string; team_name: string | null; role: string;
  at: string; in_time: boolean | null; paired_driver_id: string | null; paired_nickname: string | null;
};

// ---------------------------------------------------------------- firma di Discord
export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2) return new Uint8Array(new ArrayBuffer(0));
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export async function verifyDiscord(publicKeyHex: string, signatureHex: string, timestamp: string, body: string): Promise<boolean> {
  try {
    const key = hexToBytes(publicKeyHex), sig = hexToBytes(signatureHex);
    if (key.length !== 32 || sig.length !== 64 || !timestamp) return false;
    // richieste vecchie di oltre 5 minuti: scartate (contro chi le ripete)
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
    const k = await crypto.subtle.importKey("raw", key, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify("Ed25519", k, sig, new TextEncoder().encode(timestamp + body));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- abbinamento nickname (come segnalazioni-sync)
export const MAP: Record<string, string> = { "0": "o", "1": "i", l: "i", "3": "s", "5": "s", "8": "s", "9": "s", "4": "a", "2": "z", "6": "g", "7": "t", "|": "i" };
export const norm = (s: string) => s.toLowerCase().split("").map((c) => MAP[c] ?? c).join("").replace(/[^a-z]/g, "");
export function lev(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}
export function similarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  let s = 1 - lev(x, y) / Math.max(x.length, y.length);
  if (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))) s = Math.max(s, 0.9);
  return s;
}
// ---------------------------------------------------------------- testo del messaggio della gara
export const ROME = "Europe/Rome";
export const fmtAt = (iso: string) => new Intl.DateTimeFormat("it-IT", { timeZone: ROME, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso)).replace(",", "");
export const fmtDay = (d: string) => new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" }).format(new Date(`${d}T12:00:00Z`));
// nickname mostrati esatti: i simboli di formattazione di Discord vengono "neutralizzati" (\_), le @ non menzionano
export const safe = (s: string | null | undefined) =>
  String(s ?? "").slice(0, 40).replace(/[\\*_`~|>\[\]]/g, (c) => `\\${c}`).replace(/@/g, "@\u200b");

export type EventInfo = { id: string; title: string; round_number: number | null; starts_on: string; start_time: string | null; code: string };
export type WeekItem = { ev: EventInfo; queue: QueueRow[]; closed: boolean };

// Righe della fila di una gara (testo dell'embed)
function queueText(queue: QueueRow[], closed: boolean): string {
  const abs = queue.filter((q) => q.kind === "absent").sort((a, b) => a.pos - b.pos);
  const off = queue.filter((q) => q.kind === "offer").sort((a, b) => a.pos - b.pos);
  const lines: string[] = [];
  if (closed) lines.push("_Indisponibilità chiuse: per correzioni scrivete allo staff._", "");
  lines.push(`**ASSENTI** (in ordine di segnalazione) · ${abs.length}`);
  if (!abs.length) lines.push("_nessuno_");
  for (const a of abs) {
    lines.push(`${a.pos}. ${safe(a.nickname)}${a.team_name ? ` – ${safe(a.team_name)}` : ""} · ${fmtAt(a.at)}${a.in_time === false ? " (dopo le 20:00: ingiustificata)" : ""}` +
      ` → ${a.paired_nickname ? `sostituito da **${safe(a.paired_nickname)}**` : "cerca sostituto"}`);
  }
  lines.push("", `**PRONTI A SOSTITUIRE** (in ordine di arrivo) · ${off.length}`);
  if (!off.length) lines.push("_nessuno_");
  for (const o of off) {
    lines.push(`${o.pos}. ${safe(o.nickname)} (${o.role === "wild_card" ? "wild card" : "sostituto"}) · ${fmtAt(o.at)}` +
      ` → ${o.paired_nickname ? `al posto di **${safe(o.paired_nickname)}**` : "in riserva"}`);
  }
  let t = lines.join("\n");
  if (t.length > 3900) t = t.slice(0, 3850) + "\n… (elenco completo nell'app)";
  return t;
}

const COLORS: Record<string, number> = { F1: 0xe10600, F2: 0x0090d0 };

// Testi del messaggio modificabili dallo staff (Comunicazione → Indisponibilità); vuoti = testo predefinito
export type Texts = { intro?: string | null; closed?: string | null; btn_absent?: string | null; btn_offer?: string | null; btn_cancel?: string | null };
export const DEFAULT_TEXTS: Required<{ [K in keyof Texts]: string }> = {
  intro: "**Indisponibilità della settimana** · assenza entro le 20:00 del giorno di gara.\n" +
    "**Chi segna prima l'assenza viene sostituito per primo**; sostituti e wild card sono abbinati in ordine di arrivo. Usa i pulsanti della tua categoria.",
  closed: "**Indisponibilità della settimana** · chiuse",
  btn_absent: "Non ci sono",
  btn_offer: "Posso sostituire",
  btn_cancel: "Annulla la mia scelta",
};
const pickText = (v: string | null | undefined, d: string, max: number) => {
  const t = String(v ?? "").trim();
  return (t || d).slice(0, max);
};

// Un messaggio per tutta la settimana di gare: un riquadro (embed) e una fila di pulsanti per ogni gara
// roles: per categoria (F1, F2…) l'id del ruolo Discord da menzionare in cima al messaggio (scelta DSP del 10/12/2026).
// Si menzionano solo i ruoli delle gare ancora aperte; Discord avvisa solo alla pubblicazione, non alle modifiche.
export function buildWeekMessage(items: WeekItem[], texts: Texts = {}, roles: Record<string, string> = {}) {
  const sorted = [...items].sort((a, b) => a.ev.starts_on.localeCompare(b.ev.starts_on) || a.ev.code.localeCompare(b.ev.code)).slice(0, 5);
  const allClosed = sorted.every((i) => i.closed);
  // niente @everyone/@here: si avvisano solo i ruoli delle categorie indicati nelle impostazioni
  const roleIds = allClosed ? [] : [...new Set(sorted.filter((i) => !i.closed).map((i) => roles[i.ev.code]).filter((r): r is string => !!r && /^[0-9]{17,20}$/.test(r)))];
  const text = allClosed ? pickText(texts.closed, DEFAULT_TEXTS.closed, 1800) : pickText(texts.intro, DEFAULT_TEXTS.intro, 1800);
  const content = roleIds.length ? `${roleIds.map((r) => `<@&${r}>`).join(" ")}\n${text}` : text;
  const lbl = (c: string, v: string | null | undefined, d: string) => `${c} · ${pickText(v, d, 60)}`.slice(0, 80);
  const embeds = sorted.map((i) => ({
    title: `${safe(i.ev.code)} · Round ${i.ev.round_number ?? "?"} – ${safe(i.ev.title)} · ${fmtDay(i.ev.starts_on)}${i.ev.start_time ? ` ${String(i.ev.start_time).slice(0, 5)}` : ""}`.slice(0, 250),
    description: queueText(i.queue, i.closed),
    color: COLORS[i.ev.code] ?? 0x5865f2,
  }));
  // limite totale di Discord: 6000 caratteri negli embed
  let total = embeds.reduce((n, e) => n + e.title.length + e.description.length, 0);
  for (const e of embeds) {
    if (total <= 5800) break;
    const cut = Math.min(e.description.length - 200, total - 5800);
    if (cut > 0) { e.description = e.description.slice(0, e.description.length - cut - 40) + "\n… (elenco completo nell'app)"; total -= cut; }
  }
  const components = sorted.filter((i) => !i.closed).map((i) => {
    const c = safe(i.ev.code) || `R${i.ev.round_number ?? "?"}`;
    return {
      type: 1,
      components: [
        { type: 2, style: 4, label: lbl(c, texts.btn_absent, DEFAULT_TEXTS.btn_absent), custom_id: `dsp:abs:${i.ev.id}` },
        { type: 2, style: 3, label: lbl(c, texts.btn_offer, DEFAULT_TEXTS.btn_offer), custom_id: `dsp:off:${i.ev.id}` },
        { type: 2, style: 2, label: lbl(c, texts.btn_cancel, DEFAULT_TEXTS.btn_cancel), custom_id: `dsp:out:${i.ev.id}` },
      ],
    };
  });
  return { content, embeds, components, allowed_mentions: roleIds.length ? { parse: [] as string[], roles: roleIds } : { parse: [] as string[] } };
}

// ---------------------------------------------------------------- quando pubblicare
// Regola DSP (08/12/2026): un messaggio per settimana di gare (lunedì-domenica), pubblicato alle 00:01
// (ora italiana) del giorno dopo l'ultima gara della settimana precedente. Dopo una pausa (nessuna gara
// nelle 2 settimane prima): alle 00:01 di "daysBefore" giorni prima della prima gara della settimana.
export type Race = { id: string; starts_on: string; status: string };
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const mondayOf = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

export function publishAt(races: Race[], weekMonday: string, daysBefore: number): string {
  const prev = races.filter((r) => r.status !== "cancelled" && r.starts_on < weekMonday).map((r) => r.starts_on).sort().pop();
  if (prev && prev >= addDays(weekMonday, -14)) return `${addDays(prev, 1)} 00:01`;
  const first = races.filter((r) => r.status !== "cancelled" && mondayOf(r.starts_on) === weekMonday).map((r) => r.starts_on).sort()[0] ?? weekMonday;
  return `${addDays(first, -daysBefore)} 00:01`;
}

// Gare da pubblicare adesso, raggruppate per settimana. nowRome = "AAAA-MM-GG HH:MM" (ora italiana)
export function planPosts(races: Race[], posted: Set<string>, nowRome: string, daysBefore: number): string[][] {
  const today = nowRome.slice(0, 10);
  const weeks = new Map<string, string[]>();
  for (const r of races) {
    if (r.status !== "scheduled" || r.starts_on < today || posted.has(r.id)) continue;
    const w = mondayOf(r.starts_on);
    weeks.set(w, [...(weeks.get(w) ?? []), r.id]);
  }
  const out: string[][] = [];
  for (const [w, ids] of [...weeks.entries()].sort()) if (nowRome >= publishAt(races, w, daysBefore)) out.push(ids);
  return out;
}
