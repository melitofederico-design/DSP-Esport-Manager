// Ingresso dei nuovi piloti (22/12/2026, procedura approvata da DSP). L'Onboarding di Discord chiede il simulatore:
// iRacing e LMU danno subito il loro ruolo; "Formula 1" dà il ruolo provvisorio RUOLO_ATTESA, che vede solo il canale
// CANALE_ID con il pulsante. Il pilota scrive l'ID EA: il bot lo mette come soprannome, dà RUOLO_F1 e toglie il
// provvisorio (il canale sparisce). Niente dati nel database: il nome resta solo su Discord.
import { EN_BUTTON } from "./en.ts";

export const RUOLO_F1 = "Pilota Academy F1";
export const RUOLO_ATTESA = "In attesa ID EA";
export const CANALE_ID = "inserisci-id-ea";
export const GIA_PILOTI = ["Pilota F1", RUOLO_F1];
const RUOLO_VECCHIO = "Aspirante pilota";   // prima versione, scartata da DSP

const P = { ADMIN: 1n << 3n, VIEW: 1n << 10n, SEND: 1n << 11n, HISTORY: 1n << 16n, NICK: 1n << 27n, ROLES: 1n << 28n };

// deno-lint-ignore no-explicit-any
export type Api = (path: string, init?: RequestInit) => Promise<any>;
type Role = { id: string; name: string; position: number; permissions: string };

// Il soprannome di Discord va da 1 a 32 caratteri; qui ne chiediamo almeno 2 e niente menzioni.
export function cleanEaId(raw: unknown): string | null {
  const v = String(raw ?? "").replace(/[\u0000-\u001f\u200b-\u200f]/g, "").replace(/\s+/g, " ").trim();
  if (v.length < 2 || v.length > 32 || /[@#:]|```|discord/i.test(v)) return null;
  return v;
}

const buttonRow = [{ type: 1, components: [{ type: 2, style: 3, label: "Inserisci il tuo ID EA", custom_id: "dsp:ea" }, EN_BUTTON("dsp:ingen")] }];
export const eaModal = {
  type: 9,
  data: {
    custom_id: "dsp:eaid", title: "Il tuo ID EA",
    components: [{ type: 1, components: [{ type: 4, custom_id: "eaid", label: "ID EA, come compare in gioco", style: 1, min_length: 2, max_length: 32, required: true }] }],
  },
};
const WELCOME = "**Benvenuto in DSP!** 🏎️\nPer correre in Formula 1 ci serve il tuo **ID EA**: diventerà il tuo nome in questo server.\nPremi il pulsante qui sotto: subito dopo si aprono i canali della Formula 1.";

// Il bot e la sua posizione nell'elenco dei ruoli
async function botInfo(api: Api, g: string, roles: Role[]) {
  const me = await api("/users/@me");
  const member = await api(`/guilds/${g}/members/${me.id}`);
  const mine = roles.filter((r) => member.roles.includes(r.id));
  const top = mine.reduce((a, r) => (r.position > a.position ? r : a), { name: "nessuno", position: 0 });
  let perms = BigInt(roles.find((r) => r.id === g)?.permissions ?? "0");
  for (const r of mine) perms |= BigInt(r.permissions);
  const has = (p: bigint) => !!(perms & P.ADMIN) || !!(perms & p);
  return { id: String(me.id), top, has };
}

// Ritorna il testo da mostrare e l'eventuale ultimo passo (togliere il ruolo provvisorio), da fare dopo che il
// pilota ha letto la conferma: togliendolo il canale sparisce.
export async function applyEaId(api: Api, g: string, userId: string, memberRoles: string[], eaId: string): Promise<{ ok?: boolean; text: string; after?: () => Promise<unknown> }> {
  const roles = (await api(`/guilds/${g}/roles`)) as Role[];
  const attesa = roles.find((r) => r.name === RUOLO_ATTESA), f1 = roles.find((r) => r.name === RUOLO_F1);
  const after = attesa && memberRoles.includes(attesa.id) ? () => api(`/guilds/${g}/members/${userId}/roles/${attesa.id}`, { method: "DELETE" }) : undefined;
  // Academy arrivata per un'altra via (staff o altri bot) mentre manca ancora l'ID EA: si può completare lo stesso (26/12/2026)
  const manca = !!after && !!f1 && memberRoles.includes(f1.id);
  if (roles.some((r) => GIA_PILOTI.includes(r.name) && memberRoles.includes(r.id) && !(manca && r.id === f1!.id))) return { text: "Sei già tra i piloti DSP: non serve fare altro.", after };
  if (!f1) return { text: `Non trovo il ruolo "${RUOLO_F1}": avvisa lo staff.` };
  try {
    await api(`/guilds/${g}/members/${userId}`, { method: "PATCH", body: JSON.stringify({ nick: eaId }) });
  } catch (e) {
    console.error("ingresso: soprannome", (e as Error).message);
    // Discord non permette a nessun bot di rinominare il proprietario o chi ha un ruolo pari o superiore al suo
    const guild = await api(`/guilds/${g}`), bot = await botInfo(api, g, roles);
    const top = Math.max(0, ...roles.filter((r) => memberRoles.includes(r.id)).map((r) => r.position));
    if (guild.owner_id === userId || top >= bot.top.position) {
      return { text: "Il tuo account è dello staff: Discord non permette al bot di cambiarti il nome. Per provare usa un account senza ruoli dello staff." };
    }
    return { text: "Non riesco a cambiarti il nome. Avvisa lo staff." };
  }
  try {
    await api(`/guilds/${g}/members/${userId}/roles/${f1.id}`, { method: "PUT" });
  } catch (e) {
    console.error("ingresso: ruolo", (e as Error).message);
    return { text: "Ho cambiato il nome, ma non riesco a darti il ruolo. Avvisa lo staff." };
  }
  return { ok: true, text: `Fatto! Ora nel server ti chiami **${eaId.replace(/[\\*_`~|>]/g, "\\$&")}** e hai il ruolo **${RUOLO_F1}**: i canali della Formula 1 sono aperti.`, after };
}

// deno-lint-ignore no-explicit-any
const hasButton = (m: any, bot: string) => m.author?.id === bot && (m.components ?? []).some((r: any) => (r.components ?? []).some((b: any) => /^dsp:ea(:|$)/.test(String(b.custom_id ?? ""))));

// Passi interni (solo dal database):
//  "stato"    sola lettura;
//  "rimuovi"  toglie il messaggio con il pulsante da "benvenuto" e il ruolo scartato (solo se nessuno lo ha);
//  "prepara"  crea ruolo provvisorio e canale riservato con il pulsante (non tocca i canali esistenti);
//  "messaggio" aggiorna il testo del messaggio fisso nel canale riservato;
//  "canali"   nasconde #permessi tra i dismessi e mette #regole in sola lettura (restituisce le impostazioni di prima);
//  "domanda"  nella domanda dell'Onboarding "Formula 1" dà il ruolo provvisorio; non lo accende.
export async function ingressoStep(api: Api, g: string, step: string, testoPasso = "") {
  const roles = (await api(`/guilds/${g}/roles`)) as Role[];
  // deno-lint-ignore no-explicit-any
  const channels = (await api(`/guilds/${g}/channels`)) as any[];
  const bot = await botInfo(api, g, roles);
  const attesa = roles.find((r) => r.name === RUOLO_ATTESA), f1 = roles.find((r) => r.name === RUOLO_F1);
  const ch = channels.find((c) => c.name === CANALE_ID && c.type === 0);

  if (step === "stato") {
    // da dove arrivano i ruoli "doppi" (registro di controllo di Discord, fino a 45 giorni):
    // Academy a chi non ha ancora scritto l'ID EA, e ruolo provvisorio a chi è già Pilota F1
    const pilota = roles.find((r) => r.name === "Pilota F1");
    // deno-lint-ignore no-explicit-any
    const membri = attesa ? (await api(`/guilds/${g}/members?limit=1000`)) as any[] : [];
    // deno-lint-ignore no-explicit-any
    const voci: any[] = [], utenti: any[] = [];
    for (let k = 0, prima = ""; k < 10; k++) {
      const log = await api(`/guilds/${g}/audit-logs?action_type=25&limit=100${prima ? `&before=${prima}` : ""}`).catch(() => null);
      const e = log?.audit_log_entries ?? [];
      voci.push(...e); utenti.push(...(log?.users ?? []));
      if (e.length < 100) break;
      prima = e[e.length - 1].id;
    }
    const origine = (chi: Role | undefined, dato: Role | undefined) => !chi || !dato || !attesa ? [] : membri.filter((m) => m.roles.includes(attesa.id) && m.roles.includes(chi.id)).map((m) => {
      // deno-lint-ignore no-explicit-any
      const e = voci.find((x) => x.target_id === m.user.id && (x.changes ?? []).some((c: any) => c.key === "$add" && (c.new_value ?? []).some((r: any) => r.id === dato.id)));
      const u = utenti.find((x) => x.id === e?.user_id), nome = m.nick ?? m.user.global_name ?? m.user.username ?? m.user.id;
      return { membro: nome, entrato: m.joined_at, da: !e ? "non risulta nel registro" : e.user_id === m.user.id ? "il pilota stesso (Onboarding)" : `${u?.username ?? "?"}${u?.bot ? " (bot)" : ""}`,
        quando: e ? new Date(Number((BigInt(e.id) >> 22n) + 1420070400000n)).toISOString() : null };
    });
    const academy_data_da = origine(f1, f1), attesa_data_da = origine(pilota, attesa);
    return {
      academy_data_da, attesa_data_da, voci_lette: voci.length,
      bot: { ruolo_piu_alto: bot.top.name, soprannomi: bot.has(P.NICK), ruoli: bot.has(P.ROLES), sopra_academy: !!f1 && bot.top.position > f1.position },
      ruolo_vecchio: roles.some((r) => r.name === RUOLO_VECCHIO), ruolo_attesa: !!attesa, canale: !!ch,
    };
  }
  if (step === "rimuovi") {
    const w = channels.find((c) => c.name === "benvenuto" && c.type === 0);
    let messaggi = 0;
    for (const m of w ? await api(`/channels/${w.id}/messages?limit=100`) : []) {
      if (hasButton(m, bot.id)) { await api(`/channels/${w.id}/messages/${m.id}`, { method: "DELETE" }); messaggi++; }
    }
    const old = roles.find((r) => r.name === RUOLO_VECCHIO);
    let ruolo = "non c'era";
    if (old) {
      const members = (await api(`/guilds/${g}/members?limit=1000`)) as { roles: string[] }[];
      const n = members.filter((m) => m.roles.includes(old.id)).length;
      if (n) ruolo = `non tolto: lo hanno ${n} membri`;
      else { await api(`/guilds/${g}/roles/${old.id}`, { method: "DELETE" }); ruolo = "cancellato"; }
    }
    return { messaggi_tolti: messaggi, ruolo };
  }
  if (step === "prepara") {
    if (!f1 || bot.top.position <= f1.position || !bot.has(P.NICK) || !bot.has(P.ROLES)) throw new Error("permessi del bot non sufficienti");
    const role = attesa ?? (await api(`/guilds/${g}/roles`, { method: "POST", body: JSON.stringify({ name: RUOLO_ATTESA, permissions: "0", mentionable: false }) })) as Role;
    const near = channels.find((c) => c.name === "benvenuto" && c.type === 0);
    const c = ch ?? await api(`/guilds/${g}/channels`, {
      method: "POST",
      body: JSON.stringify({
        name: CANALE_ID, type: 0, parent_id: near?.parent_id ?? null,
        permission_overwrites: [
          { id: g, type: 0, allow: "0", deny: String(P.VIEW | P.SEND) },
          { id: role.id, type: 0, allow: String(P.VIEW | P.HISTORY), deny: String(P.SEND) },
          { id: bot.id, type: 1, allow: String(P.VIEW | P.SEND | P.HISTORY), deny: "0" },
        ],
      }),
    });
    // deno-lint-ignore no-explicit-any
    const gia = ((await api(`/channels/${c.id}/messages?limit=50`)) as any[]).some((m) => hasButton(m, bot.id));
    if (!gia) await api(`/channels/${c.id}/messages`, { method: "POST", body: JSON.stringify({ content: WELCOME, components: buttonRow, allowed_mentions: { parse: [] } }) });
    return { ruolo: RUOLO_ATTESA, canale: CANALE_ID, messaggio: gia ? "c'era già" : "pubblicato" };
  }
  if (step === "messaggio") {   // testo del messaggio fisso nel canale, con le istruzioni a passi
    // deno-lint-ignore no-explicit-any
    const m = ch ? ((await api(`/channels/${ch.id}/messages?limit=50`)) as any[]).find((x) => hasButton(x, bot.id)) : null;
    if (!m) throw new Error("messaggio con il pulsante non trovato");
    await api(`/channels/${ch.id}/messages/${m.id}`, { method: "PATCH", body: JSON.stringify({ content: `**Benvenuto in DSP!** 🏎️ Ti manca **un solo passaggio** per vedere i canali della Formula 1.\n\n${testoPasso}`, components: buttonRow, allowed_mentions: { parse: [] } }) });
    return { messaggio: "aggiornato" };
  }
  if (step === "domanda") {
    if (!attesa || !ch) throw new Error("prima serve il passo prepara");
    const ob = await api(`/guilds/${g}/onboarding`);
    let cambiate = 0;
    // deno-lint-ignore no-explicit-any
    const prompts = ob.prompts.map((q: any) => ({
      ...q,
      // deno-lint-ignore no-explicit-any
      options: q.options.map(({ emoji, ...o }: any) => {
        const f = o.title.trim() === "Formula 1";
        if (f) cambiate++;
        return { ...o, role_ids: f ? [attesa.id] : o.role_ids, emoji_id: emoji?.id ?? null, emoji_name: emoji?.name ?? null, emoji_animated: emoji?.animated ?? false };
      }),
    }));
    if (cambiate !== 1) throw new Error(`risposta "Formula 1" trovata ${cambiate} volte: non cambio niente`);
    await api(`/guilds/${g}/onboarding`, { method: "PUT", body: JSON.stringify({ prompts }) });
    return { risposta: "Formula 1", ruolo: RUOLO_ATTESA, onboarding_attivo: ob.enabled, prima: ob.prompts };
  }
  if (step === "canali") {   // richiesta DSP del 23/12/2026
    const uno = (what: string, ok: (c: { name: string; type: number }) => boolean) => {
      const f = channels.filter(ok);
      if (f.length !== 1) throw new Error(`${what}: trovati ${f.length}, non cambio niente`);
      return f[0];
    };
    const permessi = uno("canale permessi", (c) => c.name === "permessi" && c.type === 0);
    const regole = uno("canale regole", (c) => c.name === "regole" && c.type === 0);
    const dismessi = uno("categoria dismessi", (c) => c.type === 4 && /^canali dismessi$/i.test(c.name.trim()));
    // deno-lint-ignore no-explicit-any
    const copia = (c: any) => ({ nome: c.name, parent_id: c.parent_id ?? null, permission_overwrites: c.permission_overwrites ?? [] });
    const prima = [copia(permessi), copia(regole)];
    // permessi: solo gli amministratori (vedono sempre tutto)
    await api(`/channels/${permessi.id}`, { method: "PATCH", body: JSON.stringify({ parent_id: dismessi.id, permission_overwrites: [{ id: g, type: 0, allow: "0", deny: String(P.VIEW) }] }) });
    // regole: tutti leggono, scrivono solo gli amministratori; le altre impostazioni restano
    const NO = P.SEND | 1n << 35n | 1n << 36n | 1n << 38n;   // messaggi, discussioni pubbliche e private, messaggi nelle discussioni
    const ow = prima[1].permission_overwrites, ev = ow.find((o: { id: string }) => o.id === g) ?? { id: g, type: 0, allow: "0", deny: "0" };
    const nuovo = { id: g, type: 0, allow: String((BigInt(ev.allow) | P.VIEW | P.HISTORY) & ~NO), deny: String((BigInt(ev.deny) | NO) & ~(P.VIEW | P.HISTORY)) };
    await api(`/channels/${regole.id}`, { method: "PATCH", body: JSON.stringify({ permission_overwrites: [...ow.filter((o: { id: string }) => o.id !== g), nuovo] }) });
    return { permessi: "solo amministratori, in Canali dismessi", regole: "sola lettura", prima };
  }
  throw new Error("passo sconosciuto");
}
