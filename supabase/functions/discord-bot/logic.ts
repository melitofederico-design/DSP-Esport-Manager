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
// niente @ menzioni, niente formattazione Discord dentro i nickname
export const safe = (s: string | null | undefined) => String(s ?? "").replace(/[*_`~|>@#]/g, "").slice(0, 40);

export type EventInfo = { id: string; title: string; round_number: number | null; starts_on: string; start_time: string | null; code: string };
export function buildMessage(ev: EventInfo, queue: QueueRow[], closed: boolean) {
  const abs = queue.filter((q) => q.kind === "absent").sort((a, b) => a.pos - b.pos);
  const off = queue.filter((q) => q.kind === "offer").sort((a, b) => a.pos - b.pos);
  const head = `**${safe(ev.code)} · Round ${ev.round_number ?? "?"} – ${safe(ev.title)}** · ${fmtDay(ev.starts_on)}${ev.start_time ? ` ${String(ev.start_time).slice(0, 5)}` : ""}`;
  const lines: string[] = [head];
  lines.push(closed
    ? "_Indisponibilità chiuse: per correzioni scrivete allo staff._"
    : "Assenza entro le 20:00 del giorno di gara. **Chi segna prima l'assenza viene sostituito per primo**; i sostituti sono abbinati in ordine di arrivo.");
  lines.push("", `**ASSENTI** (in ordine di segnalazione) · ${abs.length}`);
  if (!abs.length) lines.push("_nessuno_");
  for (const a of abs) {
    lines.push(`${a.pos}. ${safe(a.nickname)}${a.team_name ? ` – ${safe(a.team_name)}` : ""} · ${fmtAt(a.at)}${a.in_time === false ? " (in ritardo)" : ""}` +
      ` → ${a.paired_nickname ? `sostituito da **${safe(a.paired_nickname)}**` : "cerca sostituto"}`);
  }
  lines.push("", `**PRONTI A SOSTITUIRE** (in ordine di arrivo) · ${off.length}`);
  if (!off.length) lines.push("_nessuno_");
  for (const o of off) {
    lines.push(`${o.pos}. ${safe(o.nickname)} (${o.role === "wild_card" ? "wild card" : "sostituto"}) · ${fmtAt(o.at)}` +
      ` → ${o.paired_nickname ? `al posto di **${safe(o.paired_nickname)}**` : "in riserva"}`);
  }
  let content = lines.join("\n");
  if (content.length > 1950) content = content.slice(0, 1900) + "\n… (elenco completo nell'app)";
  const components = closed ? [] : [{
    type: 1,
    components: [
      { type: 2, style: 4, label: "Non ci sono", custom_id: `dsp:abs:${ev.id}` },
      { type: 2, style: 3, label: "Posso sostituire", custom_id: `dsp:off:${ev.id}` },
      { type: 2, style: 2, label: "Annulla la mia scelta", custom_id: `dsp:out:${ev.id}` },
    ],
  }];
  return { content, components, allowed_mentions: { parse: [] } };
}

