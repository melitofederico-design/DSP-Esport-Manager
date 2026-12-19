// Unione di più ruoli Discord in uno solo (richiesta DSP del 19/12/2026: "Pilota F1 PC/Xbox/PS" → "Pilota F1").
// Parti "pure" (senza rete): permessi effettivi di un membro in un canale, scelta dei permessi del nuovo ruolo
// in modo che nessun membro veda differenze, confronto prima/dopo. Provate in rolesMerge_test.ts.

export type Overwrite = { id: string; type: number; allow: string; deny: string };
export type Role = { id: string; name: string; permissions: string; position: number };
export type Channel = { id: string; name: string; type: number; parent_id?: string | null; permission_overwrites?: Overwrite[] };
export type Member = { id: string; roles: string[] };

export const ADMIN = 1n << 3n;
export const VIEW = 1n << 10n;
export const CONNECT = 1n << 20n;
// permessi che contano per un pilota (quello che vede e può fare); i permessi di gestione non li ha nessun pilota
export const BITS: [string, bigint][] = [
  ["Vedere canale", VIEW], ["Inviare messaggi", 1n << 11n], ["Leggere cronologia", 1n << 16n],
  ["Menzionare tutti", 1n << 17n], ["Incorporare link", 1n << 14n], ["Allegare file", 1n << 15n],
  ["Aggiungere reazioni", 1n << 6n], ["Emoji esterne", 1n << 18n], ["Thread pubblici", 1n << 35n],
  ["Thread privati", 1n << 36n], ["Scrivere nei thread", 1n << 38n], ["Comandi delle app", 1n << 31n],
  ["Collegarsi (voce)", CONNECT], ["Parlare", 1n << 21n], ["Trasmettere", 1n << 9n],
  ["Attivazione vocale", 1n << 25n], ["Priorità voce", 1n << 8n], ["Cambiare nickname", 1n << 26n],
  ["Messaggi vocali", 1n << 46n], ["Sondaggi", 1n << 49n], ["Attività", 1n << 39n],
];
const MASK = BITS.reduce((a, [, b]) => a | b, 0n);
const bit = (n: string) => BITS.find(([x]) => x === n)![1];
// permessi che hanno senso per tipo di canale (testo, vocale/palco); le categorie non contano (contano i loro canali)
const TEXT = ["Vedere canale", "Inviare messaggi", "Leggere cronologia", "Menzionare tutti", "Incorporare link", "Allegare file",
  "Aggiungere reazioni", "Emoji esterne", "Thread pubblici", "Thread privati", "Scrivere nei thread", "Comandi delle app",
  "Messaggi vocali", "Sondaggi"].reduce((a, n) => a | bit(n), 0n);
const VOICE = TEXT | ["Collegarsi (voce)", "Parlare", "Trasmettere", "Attivazione vocale", "Priorità voce", "Attività"].reduce((a, n) => a | bit(n), 0n);
export const relevant = (type: number) => (type === 2 || type === 13 ? VOICE : type === 4 ? 0n : TEXT);
export const names = (v: bigint) => BITS.filter(([, b]) => (v & b) === b).map(([n]) => n);

// Permessi del server (senza canale)
export function basePerms(guildId: string, roles: Map<string, Role>, memberRoles: string[]): bigint {
  let p = BigInt(roles.get(guildId)?.permissions ?? "0");
  for (const r of memberRoles) p |= BigInt(roles.get(r)?.permissions ?? "0");
  return p;
}

// Permessi effettivi in un canale (regola di Discord: @everyone, poi tutti i ruoli insieme, poi il membro).
// Senza "Vedere canale" non si può fare nient'altro: 0. Ritorna solo i permessi che contano per un pilota.
export function channelPerms(guildId: string, base: bigint, memberId: string, memberRoles: string[], ow: Overwrite[]): bigint {
  if (base & ADMIN) return MASK;
  let p = base;
  const ev = ow.find((o) => o.id === guildId);
  if (ev) p = (p & ~BigInt(ev.deny)) | BigInt(ev.allow);
  let allow = 0n, deny = 0n;
  for (const o of ow) if (o.type === 0 && o.id !== guildId && memberRoles.includes(o.id)) { allow |= BigInt(o.allow); deny |= BigInt(o.deny); }
  p = (p & ~deny) | allow;
  const mo = ow.find((o) => o.type === 1 && o.id === memberId);
  if (mo) p = (p & ~BigInt(mo.deny)) | BigInt(mo.allow);
  return p & VIEW ? p & MASK : 0n;
}

export type Plan = {
  rolePerms: string;                                      // permessi del server del nuovo ruolo
  overwrites: { channel: string; name: string; allow: string; deny: string }[];   // canali in cui il nuovo ruolo ha impostazioni
  oldOverwriteChannels: number;                           // canali in cui i vecchi ruoli hanno impostazioni
  affected: number;                                       // membri con almeno uno dei vecchi ruoli
  multi: number;                                          // membri con più di uno dei vecchi ruoli
  diffs: { channel: string; name: string; members: number; gained: string[]; lost: string[] }[];
  serverDiffs: { members: number; gained: string[]; lost: string[] };
};

// Sceglie i permessi del nuovo ruolo (server e canali) che cambiano meno possibile i permessi effettivi dei membri:
// per ogni permesso si provano "concesso", "negato" e "non impostato" e si tiene quello con meno differenze
// (a pari merito: non impostato, poi quello dei vecchi ruoli). Poi confronta prima/dopo per tutti i membri.
export function planMerge(guildId: string, roles: Role[], channels: Channel[], members: Member[], oldIds: string[], NEW = "__new__"): Plan {
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  const old = new Set(oldIds);
  const aff = members.filter((m) => m.roles.some((r) => old.has(r)));
  const after = (m: Member) => [...m.roles.filter((r) => !old.has(r)), NEW];

  // 1) permessi del server
  let newPerms = 0n;
  const anyOld = oldIds.reduce((a, id) => a | BigInt(roleMap.get(id)?.permissions ?? "0"), 0n);
  const beforeBase = aff.map((m) => basePerms(guildId, roleMap, m.roles));
  // permessi del server: l'unione di quelli dei vecchi ruoli (nessuno perde niente; dove serve, i canali correggono)
  newPerms = anyOld & MASK;
  const roleMap2 = new Map(roleMap);
  roleMap2.set(NEW, { id: NEW, name: "nuovo", permissions: newPerms.toString(), position: 0 });
  const afterBase = aff.map((m) => basePerms(guildId, roleMap2, after(m)));

  // 2) impostazioni dei canali
  const overwrites: Plan["overwrites"] = [];
  const diffs: Plan["diffs"] = [];
  let oldOverwriteChannels = 0;
  for (const ch of channels) {
    const ow = (ch.permission_overwrites ?? []);
    const olds = ow.filter((o) => o.type === 0 && old.has(o.id));
    if (olds.length) oldOverwriteChannels++;
    const before = aff.map((m, i) => channelPerms(guildId, beforeBase[i], m.id, m.roles, ow));
    const rest = ow.filter((o) => !(o.type === 0 && old.has(o.id)));
    const oldAllow = olds.reduce((a, o) => a | BigInt(o.allow), 0n), oldDeny = olds.reduce((a, o) => a | BigInt(o.deny), 0n);
    let allow = 0n, deny = 0n;
    const effAfter = (a: bigint, d: bigint) => {
      const list = [...rest, { id: NEW, type: 0, allow: a.toString(), deny: d.toString() }];
      return aff.map((m, i) => channelPerms(guildId, afterBase[i], m.id, after(m), list));
    };
    const rel = relevant(ch.type);
    // costo: nessuno deve perdere un permesso (peso enorme: se serve si concede a tutti); vedere un canale prima
    // nascosto pesa di più di un permesso in più (scelta DSP del 19/12/2026 per comunicati-f1 e calendari-f1)
    const count = (eff: bigint[], b: bigint) => eff.reduce((n, v, i) => {
      if (!(rel & b)) return n;
      const lost = before[i] & ~v & b, gain = v & ~before[i] & b;
      return n + (lost ? 100000 : 0) + (gain ? (b === VIEW ? 100 : 1) : 0);
    }, 0);
    // prima "Vedere canale" (senza, il resto non conta), poi gli altri permessi
    for (const [, b] of [BITS[0], ...BITS.slice(1)]) {
      const opts: [bigint, bigint, number][] = [[allow, deny, 0], [allow | b, deny, 1], [allow, deny | b, 2]];
      let best = opts[0], bestCost = Infinity;
      for (const o of opts) {
        const c = count(effAfter(o[0], o[1]), b);
        const pref = o[2] === 0 ? 0 : ((o[2] === 1 && (oldAllow & b)) || (o[2] === 2 && (oldDeny & b))) ? 1 : 2;
        const score = c * 10 + pref;   // a parità: non impostato, poi come i vecchi ruoli
        if (score < bestCost) { bestCost = score; best = o; }
      }
      [allow, deny] = [best[0], best[1]];
    }
    // categoria: conta solo per i canali "sincronizzati"; si tiene ciò che i vecchi ruoli avevano in comune
    if (ch.type === 4 && olds.length) {
      allow = olds.reduce((a, o) => a & BigInt(o.allow), MASK);
      deny = olds.reduce((a, o) => a & BigInt(o.deny), MASK);
    }
    if (allow || deny) overwrites.push({ channel: ch.id, name: ch.name, allow: allow.toString(), deny: deny.toString() });
    const eff = effAfter(allow, deny);
    let gained = 0n, lost = 0n, n = 0;
    eff.forEach((v, i) => { const a = v & rel, b = before[i] & rel; if (a !== b) { n++; gained |= a & ~b; lost |= b & ~a; } });
    if (n) diffs.push({ channel: ch.id, name: ch.name, members: n, gained: names(gained), lost: names(lost) });
  }
  let sg = 0n, sl = 0n, sn = 0;
  aff.forEach((_, i) => { const a = afterBase[i] & MASK, b = beforeBase[i] & MASK; if (a !== b) { sn++; sg |= a & ~b; sl |= b & ~a; } });
  // (differenze del server: indicative; quelle che contano sono nei canali)
  return {
    rolePerms: newPerms.toString(), overwrites, oldOverwriteChannels, affected: aff.length,
    multi: aff.filter((m) => m.roles.filter((r) => old.has(r)).length > 1).length,
    diffs, serverDiffs: { members: sn, gained: names(sg), lost: names(sl) },
  };
}
