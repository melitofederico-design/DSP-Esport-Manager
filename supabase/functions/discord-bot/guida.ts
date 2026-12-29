// Ingresso guidato (richiesta DSP del 22/12/2026): il bot chiama il nuovo pilota di Formula 1 in una conversazione
// privata, gli fa scrivere e confermare l'ID EA e alla fine gli mostra da dove iniziare. Un solo promemoria dopo 24 ore.
import { type Api, CANALE_ID, cleanEaId, GIA_PILOTI, RUOLO_ATTESA, RUOLO_F1 } from "./ingresso.ts";
import { EN_BUTTON } from "./en.ts";
import { basePerms, channelPerms, type Role } from "./rolesMerge.ts";

const VIEW = 1n << 10n;
const MIN = 60_000;
export type Ingresso = { user_id: string; joined_at: string; thread_id: string | null; called_at: string; reminded_at: string | null; done_at: string | null; closed_at: string | null };
export type Store = { list: () => Promise<Ingresso[]>; save: (r: Partial<Ingresso> & { user_id: string }) => Promise<void>; remove: (id: string) => Promise<void> };
export type Cfg = { mode: string; test_username: string | null };

export const guidato = (c: Cfg | null, username: string) => c?.mode === "attivo" || (c?.mode === "prova" && !!c.test_username && c.test_username === username);
const md = (s: string) => s.replace(/[\\*_`~|>]/g, "\\$&");
const btn = (style: number, label: string, custom_id: string) => ({ type: 2, style, label, custom_id });
const START = [{ type: 1, components: [btn(3, "Inserisci il tuo ID EA", "dsp:ea"), EN_BUTTON("dsp:ingen")] }];
const SOLO_EN = [{ type: 1, components: [EN_BUTTON("dsp:ingen")] }];

export const PASSO1 = "**Passo 1 di 2: scrivi il tuo ID EA**\nÈ il nome che gli altri vedono quando corri online. Scrivilo uguale, con maiuscole, numeri e trattini.\n✅ Marco_46   ❌ Marco Rossi";
export const conferma = (ea: string) => ({
  content: `**Passo 2 di 2: controlla**\nNel server ti chiamerai **${md(ea)}**. È giusto?`,
  components: [{ type: 1, components: [btn(3, "Sì, conferma", `dsp:eaok:${ea}`), btn(2, "Correggi", "dsp:ea")] }],
  allowed_mentions: { parse: [] },
});
export const nomeConfermato = (customId: string) => (customId.startsWith("dsp:eaok:") ? cleanEaId(customId.slice(9)) : null);

// Messaggio finale: i pulsanti portano ai canali che il ruolo apre davvero (i vecchi canali omonimi sono nascosti)
export async function finale(api: Api, g: string, ea: string) {
  const roles = (await api(`/guilds/${g}/roles`)) as Role[];
  // deno-lint-ignore no-explicit-any
  const channels = (await api(`/guilds/${g}/channels`)) as any[];
  const f1 = roles.find((r) => r.name === RUOLO_F1)?.id ?? "";
  const base = basePerms(g, new Map(roles.map((r) => [r.id, r])), [f1]);
  const buttons = ([["Comunicati", /comunicati-f1$/], ["Calendario", /calendari-f1$/], ["Regolamento", /regolamenti-/], ["Chat piloti", /piloti-f1$/]] as [string, RegExp][])
    .flatMap(([label, re]) => {
      const c = channels.find((x) => x.type === 0 && re.test(x.name) && channelPerms(g, base, "", [f1], x.permission_overwrites ?? []) & VIEW);
      return c ? [{ type: 2, style: 5, label, url: `https://discord.com/channels/${g}/${c.id}` }] : [];
    });
  return {
    content: `🎉 **Fatto, ${md(ea)}! Ora sei ${RUOLO_F1}.**\n${buttons.length ? "Da dove vuoi iniziare?" : "I canali della Formula 1 sono aperti."}`,
    components: buttons.length ? [{ type: 1, components: buttons }] : [], allowed_mentions: { parse: [] },
  };
}

// Benvenuto pubblico in #benvenuto (testo approvato da DSP il 23/12/2026)
export type Benvenuti = { since: string | null; list: () => Promise<string[]>; save: (id: string) => Promise<void>; remove: (id: string) => Promise<void> };
export function testoBenvenuto(userId: string, channels: { id: string; name: string; type: number }[]) {
  const link = (re: RegExp) => { const c = channels.find((x) => (x.type === 0 || x.type === 5) && re.test(x.name)); return c ? `<#${c.id}>` : null; };
  const regole = link(/^regole$/), annunci = link(/^annunci$/), chat = link(/^chat-generale/);
  return [
    `👋 **Benvenuto in DSP Esport Community, <@${userId}>!** 🏁`, "",
    "Qui corriamo insieme su **Formula 1**, **iRacing** e **Le Mans Ultimate**.", "",
    "**Per iniziare:**",
    "🏎️ **Hai scelto Formula 1?** Il bot ti ha scritto in una conversazione privata: inserisci il tuo **ID EA** e si aprono i canali del campionato.",
    "🎮 **iRacing o Le Mans Ultimate?** I tuoi canali sono già aperti.", "",
    ...(regole ? [`📋 Leggi le ${regole}`] : []), ...(annunci ? [`📢 Segui gli ${annunci}`] : []),
    ...(chat ? [`💬 Presentati in ${chat}: da dove vieni e su cosa corri?`] : []), "",
    "Hai bisogno di aiuto? Scrivi in chat, lo staff ti risponde. **Ci vediamo in pista!**",
  ].join("\n");
}

// Giro di ogni minuto: chiama i nuovi, un promemoria dopo 24 ore, chiude chi ha finito (dopo un minuto) o è uscito
export async function giro(api: Api, store: Store, g: string, cfg: Cfg, now = Date.now(), benvenuti?: Benvenuti) {
  const out = { benvenuti: 0, chiamati: 0, promemoria: 0, chiusi: 0, gia_piloti: 0, errori: [] as string[] };
  const roles = (await api(`/guilds/${g}/roles`)) as Role[];
  const attesa = roles.find((r) => r.name === RUOLO_ATTESA);
  // deno-lint-ignore no-explicit-any
  const channels = (await api(`/guilds/${g}/channels`)) as any[];
  const ch = channels.find((c) => c.name === CANALE_ID && c.type === 0);
  if (!attesa || !ch) return { ...out, errori: ["mancano il ruolo provvisorio o il canale"] };
  const pilotaF1 = roles.find((r) => r.name === "Pilota F1")?.id;
  const academy = roles.find((r) => r.name === RUOLO_F1)?.id;
  const piloti = roles.filter((r) => GIA_PILOTI.includes(r.name)).map((r) => r.id);
  const members: { user: { id: string; username: string; bot?: boolean }; roles: string[]; joined_at: string; flags?: number }[] = [];
  for (let after = "0";;) {
    const page = await api(`/guilds/${g}/members?limit=1000&after=${after}`);
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  const rows = new Map((await store.list()).map((r) => [r.user_id, r]));
  const iso = new Date(now).toISOString();
  const chiudi = async (r: Ingresso) => {
    if (r.thread_id) await api(`/channels/${r.thread_id}`, { method: "PATCH", body: JSON.stringify({ archived: true, locked: true }) }).catch(() => {});
    await store.save({ user_id: r.user_id, closed_at: iso });
    out.chiusi++;
  };

  for (const m of members) {
    const r = rows.get(m.user.id);
    const stesso = !!r && Date.parse(r.joined_at) === Date.parse(m.joined_at);
    const inAttesa = m.roles.includes(attesa.id);
    try {
      // Un Pilota F1 che risponde di nuovo alla domanda di Discord ("Canali e ruoli") riprende il ruolo provvisorio:
      // non gli serve, si toglie (scelta DSP del 26/12/2026)
      if (inAttesa && pilotaF1 && m.roles.includes(pilotaF1) && !m.user.bot) {
        await api(`/guilds/${g}/members/${m.user.id}/roles/${attesa.id}`, { method: "DELETE" });
        out.gia_piloti++;
        if (r && !r.closed_at) await chiudi(r);
        continue;
      }
      if (r && stesso && r.done_at) {
        if (!r.closed_at && now - Date.parse(r.done_at) >= MIN) {
          if (inAttesa) await api(`/guilds/${g}/members/${m.user.id}/roles/${attesa.id}`, { method: "DELETE" });
          await chiudi(r);
        }
        continue;
      }
      if (!inAttesa || m.user.bot || m.roles.some((x) => piloti.includes(x) && !(r && stesso && x === academy)) || !guidato(cfg, m.user.username)) continue;
      if (r && stesso) {
        if (!r.closed_at && !r.reminded_at && r.thread_id && now - Date.parse(r.called_at) >= 24 * 60 * MIN) {
          await store.save({ user_id: r.user_id, reminded_at: iso });   // prima si segna: mai due promemoria
          await api(`/channels/${r.thread_id}/messages`, { method: "POST", body: JSON.stringify({ content: `Ciao <@${m.user.id}>, ti manca solo l'**ID EA** per vedere i canali della Formula 1. Ci vogliono 10 secondi.`, components: START, allowed_mentions: { users: [m.user.id] } }) });
          out.promemoria++;
        }
        continue;
      }
      if (out.chiamati >= 5) continue;   // gli altri al giro dopo
      await store.save({ user_id: m.user.id, joined_at: m.joined_at, thread_id: null, called_at: iso, reminded_at: null, done_at: null, closed_at: null });
      let thread: string | null = null;
      try {
        thread = String((await api(`/channels/${ch.id}/threads`, { method: "POST", body: JSON.stringify({ name: `Benvenuto ${m.user.username}`.slice(0, 90), type: 12, invitable: false, auto_archive_duration: 10080 }) })).id);
        await api(`/channels/${thread}/thread-members/${m.user.id}`, { method: "PUT" });
        await api(`/channels/${thread}/messages`, { method: "POST", body: JSON.stringify({ content: `👋 Ciao <@${m.user.id}>, benvenuto in DSP! Ti manca **un solo passaggio** per vedere i canali della Formula 1.\n\n${PASSO1}`, components: START, allowed_mentions: { users: [m.user.id] } }) });
        await store.save({ user_id: m.user.id, thread_id: thread });
        out.chiamati++;
      } catch (e) {   // si riprova al giro dopo, senza lasciare conversazioni a metà
        if (thread) await api(`/channels/${thread}`, { method: "DELETE" }).catch(() => {});
        await store.remove(m.user.id);
        throw e;
      }
    } catch (e) { out.errori.push((e as Error).message); }
  }
  // Saluta, una volta sola, chi è entrato da quando il benvenuto è acceso e ha già risposto alla domanda iniziale
  const pub = channels.find((c) => c.name === "benvenuto" && c.type === 0);
  if (benvenuti?.since && pub) {
    const da = Date.parse(benvenuti.since);
    const nuovi = members.filter((m) => !m.user.bot && Date.parse(m.joined_at) >= da && (m.roles.length > 0 || (m.flags ?? 0) & 2));
    const gia = new Set(nuovi.length ? await benvenuti.list() : []);
    for (const m of nuovi.filter((x) => !gia.has(x.user.id)).slice(0, 5)) {
      try {
        await benvenuti.save(m.user.id);   // prima si segna: mai due saluti
        await api(`/channels/${pub.id}/messages`, { method: "POST", body: JSON.stringify({ content: testoBenvenuto(m.user.id, channels), components: SOLO_EN, allowed_mentions: { users: [m.user.id] } }) })
          .catch(async (e) => { await benvenuti.remove(m.user.id); throw e; });
        out.benvenuti++;
      } catch (e) { out.errori.push((e as Error).message); }
    }
  }
  const presenti = new Set(members.map((m) => m.user.id));
  for (const r of rows.values()) if (!r.closed_at && !presenti.has(r.user_id)) await chiudi(r).catch((e) => out.errori.push((e as Error).message));
  return out;
}
