// Ingresso dei nuovi piloti (22/12/2026): nel canale di benvenuto il bot mostra un pulsante; il nuovo arrivato
// scrive il suo ID EA, che diventa il soprannome nel server, e riceve il ruolo "Aspirante pilota".
// I ruoli per simulatore li dà l'Onboarding di Discord; quali canali apre il ruolo si decide nelle impostazioni
// del server. Niente dati salvati nel database: il nome resta solo su Discord.
export const RUOLO_NUOVO = "Aspirante pilota";
export const GIA_PILOTI = ["Pilota F1", "Pilota Academy F1"];

const P = { ADMIN: 1n << 3n, VIEW: 1n << 10n, SEND: 1n << 11n, NICK: 1n << 27n, ROLES: 1n << 28n };

// deno-lint-ignore no-explicit-any
export type Api = (path: string, init?: RequestInit) => Promise<any>;
type Role = { id: string; name: string; position: number; permissions: string };

// Il soprannome di Discord va da 1 a 32 caratteri; qui ne chiediamo almeno 2 e niente menzioni.
export function cleanEaId(raw: unknown): string | null {
  const v = String(raw ?? "").replace(/[\u0000-\u001f\u200b-\u200f]/g, "").replace(/\s+/g, " ").trim();
  if (v.length < 2 || v.length > 32 || /[@#:]|```|discord/i.test(v)) return null;
  return v;
}

export const buttonRow = (roleId: string) => [{ type: 1, components: [{ type: 2, style: 3, label: "Inserisci il tuo ID EA", custom_id: `dsp:ea:${roleId}` }] }];
export const eaModal = (roleId: string) => ({
  type: 9,
  data: {
    custom_id: `dsp:eaid:${roleId}`, title: "Il tuo ID EA",
    components: [{ type: 1, components: [{ type: 4, custom_id: "eaid", label: "ID EA, come compare in gioco", style: 1, min_length: 2, max_length: 32, required: true }] }],
  },
});

export const WELCOME = "**Benvenuto in DSP!** 🏎️\nPer correre nei campionati ci serve il tuo **ID EA**: diventerà il tuo nome in questo server.\nPremi il pulsante qui sotto.";

// Soprannome e poi ruolo. Ritorna il testo da mostrare a chi ha premuto.
export async function applyEaId(api: Api, guildId: string, userId: string, memberRoles: string[], roleId: string, eaId: string): Promise<string> {
  const roles = (await api(`/guilds/${guildId}/roles`)) as Role[];
  if (roles.some((r) => GIA_PILOTI.includes(r.name) && memberRoles.includes(r.id))) return "Sei già tra i piloti DSP: non serve fare altro.";
  if (!roles.some((r) => r.id === roleId && r.name === RUOLO_NUOVO)) return "Il pulsante non è più valido: avvisa lo staff.";
  try {
    await api(`/guilds/${guildId}/members/${userId}`, { method: "PATCH", body: JSON.stringify({ nick: eaId }) });
  } catch {
    return "Non riesco a cambiarti il nome (permessi). Avvisa lo staff.";
  }
  try {
    await api(`/guilds/${guildId}/members/${userId}/roles/${roleId}`, { method: "PUT" });
  } catch {
    return "Ho cambiato il nome, ma non riesco a darti il ruolo. Avvisa lo staff.";
  }
  return `Fatto! Ora nel server ti chiami **${eaId.replace(/[\\*_`~|>]/g, "\\$&")}** e sei registrato come ${RUOLO_NUOVO}.`;
}

// Preparazione (solo dal database). apply=false: dice solo cosa c'è e cosa manca. apply=true: crea il ruolo se
// manca (senza permessi) e pubblica il messaggio col pulsante nel canale indicato. Non tocca i permessi dei canali.
export async function ingressoSetup(api: Api, guildId: string, channelName: string, apply: boolean) {
  const me = await api(`/users/@me`);
  const member = await api(`/guilds/${guildId}/members/${me.id}`);
  let roles = (await api(`/guilds/${guildId}/roles`)) as Role[];
  const channels = (await api(`/guilds/${guildId}/channels`)) as { id: string; name: string; type: number; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[] }[];
  const ch = channels.find((c) => c.name === channelName && c.type === 0);
  const mine = roles.filter((r) => member.roles.includes(r.id));
  const top = Math.max(0, ...mine.map((r) => r.position));
  let base = BigInt(roles.find((r) => r.id === guildId)?.permissions ?? "0");
  for (const r of mine) base |= BigInt(r.permissions);
  const admin = !!(base & P.ADMIN);
  let inCh = base;
  const ow = ch?.permission_overwrites ?? [];
  const ev = ow.find((o) => o.id === guildId);
  if (ev) inCh = (inCh & ~BigInt(ev.deny)) | BigInt(ev.allow);
  const mineOw = ow.filter((o) => o.type === 0 && member.roles.includes(o.id));
  inCh = (inCh & ~mineOw.reduce((a, o) => a | BigInt(o.deny), 0n)) | mineOw.reduce((a, o) => a | BigInt(o.allow), 0n);
  const own = ow.find((o) => o.type === 1 && o.id === me.id);
  if (own) inCh = (inCh & ~BigInt(own.deny)) | BigInt(own.allow);

  let role = roles.find((r) => r.name === RUOLO_NUOVO);
  const mancano: string[] = [];
  if (!ch) mancano.push(`canale di testo "${channelName}" non trovato`);
  if (!admin && !(base & P.NICK)) mancano.push("permesso del bot: Gestire soprannomi");
  if (!admin && !(base & P.ROLES)) mancano.push("permesso del bot: Gestire ruoli");
  if (ch && !admin && !(inCh & P.VIEW && inCh & P.SEND)) mancano.push(`nel canale "${channelName}" il bot non può scrivere`);
  if (role && role.position >= top) mancano.push(`il ruolo "${RUOLO_NUOVO}" è più in alto di quello del bot`);
  const stato = { canale: ch?.name ?? null, ruolo_esiste: !!role, mancano };
  if (!apply || mancano.length || !ch) return { ...stato, fatto: false };
  if (!role) {
    role = (await api(`/guilds/${guildId}/roles`, { method: "POST", body: JSON.stringify({ name: RUOLO_NUOVO, permissions: "0", color: 0x5865f2, mentionable: false }) })) as Role;
    roles = (await api(`/guilds/${guildId}/roles`)) as Role[];
  }
  const msgs = (await api(`/channels/${ch.id}/messages?limit=50`).catch(() => [])) as { author: { id: string }; components?: { components: { custom_id?: string }[] }[] }[];
  if (msgs.some((m) => m.author.id === me.id && m.components?.some((r) => r.components.some((b) => b.custom_id === `dsp:ea:${role!.id}`)))) {
    return { ...stato, ruolo_esiste: true, fatto: true, messaggio: "era già pubblicato" };
  }
  await api(`/channels/${ch.id}/messages`, { method: "POST", body: JSON.stringify({ content: WELCOME, components: buttonRow(role.id), allowed_mentions: { parse: [] } }) });
  return { ...stato, ruolo_esiste: true, fatto: true, messaggio: "pubblicato" };
}
