// Funzione server "discord-bot": assenze e sostituti dal canale Discord (migrazione 0054).
// - Discord la chiama a ogni clic sui pulsanti del messaggio di una gara ("Interactions Endpoint URL"
//   dell'applicazione Discord). Ogni richiesta è firmata da Discord: si controlla la firma con la chiave
//   pubblica (secret DISCORD_PUBLIC_KEY) e si scarta tutto il resto.
// - Ogni 10 minuti e alle 00:01 dal database (x-dsp-cron): pubblica UN messaggio per settimana di gare
//   (F1 e F2 insieme) alle 00:01 del giorno dopo l'ultima gara della settimana prima (migrazione 0055),
//   lo aggiorna e chiude (senza pulsanti) le gare passate.
// - Dall'app (utente collegato): "refresh" (riscrive il messaggio dopo una correzione dello staff)
//   e "post" (pubblica subito il messaggio della settimana della gara).
// Il bot scrive con il token DISCORD_BOT_TOKEN (secret). Nei messaggi solo nickname e team.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { applyEaId, cleanEaId, eaModal, ingressoStep } from "./ingresso.ts";
import { conferma, finale, giro, guidato, nomeConfermato, PASSO1 } from "./guida.ts";
import { annuncio } from "./annuncio.ts";
import { entro } from "./attesa.ts";
import { ingressoCopy, lmuCopy, toEnglish } from "./en.ts";
import { aggiorna, clic, classiDb, type Db as LmuDb, isLmu, lmuStep, roma, weeksOf } from "./lmu.ts";
import { basePerms, channelPerms, names as permNamesOf, planMerge, relevant, type Role } from "./rolesMerge.ts";
import { addDays, buildWeekEnglish, buildWeekMessage, type Texts, mondayOf, type EventInfo, planPosts, type QueueRow, type Race, ROME, safe, similarity, verifyDiscord, type WeekItem } from "./logic.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const API = "https://discord.com/api/v10";
const EPHEMERAL = 64;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// deno-lint-ignore no-explicit-any
type Db = any;

// Pilota più somigliante al nickname scritto (come segnalazioni-sync); null se incerto
async function guessDriver(db: Db, typed: string): Promise<string | null> {
  const { data: drivers } = await db.from("drivers").select("id, nickname").eq("active", true);
  const { data: aliases } = await db.from("driver_aliases").select("alias, driver_id");
  const best = new Map<string, number>();
  for (const c of [...(drivers ?? []).map((d: { id: string; nickname: string }) => ({ t: d.nickname, v: d.id })),
                   ...(aliases ?? []).map((a: { alias: string; driver_id: string }) => ({ t: a.alias, v: a.driver_id }))]) {
    const s = similarity(typed, c.t);
    if (s > (best.get(c.v) ?? -1)) best.set(c.v, s);
  }
  const sorted = [...best.entries()].sort((a, b) => b[1] - a[1]);
  if (!sorted.length || sorted[0][1] < 0.75 || (sorted[1] && sorted[0][1] - sorted[1][1] < 0.08)) return null;
  return sorted[0][0];
}

async function eventInfo(db: Db, id: string): Promise<EventInfo | null> {
  const { data: e } = await db.from("events").select("id, title, round_number, starts_on, start_time, category_id, kind, has_sprint, circuit_id").eq("id", id).maybeSingle();
  if (!e || e.kind !== "race") return null;
  const [{ data: c }, { data: ci }] = await Promise.all([
    db.from("categories").select("code").eq("id", e.category_id).maybeSingle(),
    e.circuit_id ? db.from("circuits").select("name").eq("id", e.circuit_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return { id: e.id, title: e.title, round_number: e.round_number, starts_on: e.starts_on, start_time: e.start_time, code: c?.code ?? "", circuit: ci?.name ?? null, sprint: !!e.has_sprint };
}

async function queueOf(db: Db, eventId: string): Promise<QueueRow[]> {
  const { data, error } = await db.rpc("absence_queue_of", { p_event: eventId });
  if (error) throw new Error(error.message);
  return (data ?? []) as QueueRow[];
}

async function discord(path: string, init: RequestInit = {}) {
  const token = Deno.env.get("DISCORD_BOT_TOKEN");
  if (!token) throw new Error("manca il secret DISCORD_BOT_TOKEN");
  const r = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Discord ${r.status}${body?.message ? `: ${body.message}` : ""}`);
  return body;
}

const romeNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: ROME, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
};

// Contenuto del messaggio settimanale con le gare indicate (chiusa = gara già passata)
async function weekItems(db: Db, eventIds: string[]): Promise<WeekItem[]> {
  const today = romeNow().slice(0, 10);
  const all = await Promise.all(eventIds.map(async (id): Promise<WeekItem | null> => {
    const [ev, queue] = await Promise.all([eventInfo(db, id), queueOf(db, id)]);
    return ev ? { ev, queue, closed: ev.starts_on < today } : null;
  }));
  return all.filter((x): x is WeekItem => !!x);
}

// Testi personalizzati del messaggio (Comunicazione → Indisponibilità)
async function texts(db: Db): Promise<Texts> {
  const { data } = await db.from("availability_settings").select("msg_intro, msg_intro_en, msg_closed, btn_absent, btn_offer, btn_cancel").eq("id", 1).maybeSingle();
  return { intro: data?.msg_intro, intro_en: data?.msg_intro_en, closed: data?.msg_closed, btn_absent: data?.btn_absent, btn_offer: data?.btn_offer, btn_cancel: data?.btn_cancel };
}

// Ruoli da menzionare per categoria: nelle impostazioni c'è il nome del ruolo (es. "categoria F1"),
// qui si trova il suo id tra i ruoli del server del canale. Un ruolo non trovato si salta (niente menzione).
async function roleIds(db: Db, channelId: string): Promise<{ ids: Record<string, string>; missing: string[] }> {
  const { data } = await db.from("availability_settings").select("mention_roles").eq("id", 1).maybeSingle();
  const want = (data?.mention_roles ?? {}) as Record<string, string>;
  const out: Record<string, string> = {}, missing: string[] = [];
  const entries = Object.entries(want).filter(([, v]) => String(v ?? "").trim());
  if (!entries.length) return { ids: out, missing };
  try {
    const ch = await discord(`/channels/${channelId}`);
    const roles = (await discord(`/guilds/${ch.guild_id}/roles`)) as { id: string; name: string }[];
    const norm = (s: string) => s.trim().replace(/^@/, "").toLowerCase();
    for (const [code, v] of entries) {
      const val = String(v).trim();
      const hit = /^[0-9]{17,20}$/.test(val) ? val : roles.find((r) => norm(r.name) === norm(val))?.id;
      if (hit) out[code] = hit; else missing.push(`${code}: ruolo "${val}" non trovato`);
    }
  } catch (e) {
    missing.push(`ruoli non letti (${(e as Error).message})`);
  }
  return { ids: out, missing };
}

// Riscrive il messaggio (settimanale) in cui si trova la gara, se è stato pubblicato
async function refreshPost(db: Db, eventId: string): Promise<string | null> {
  const { data: post } = await db.from("discord_race_posts").select("*").eq("event_id", eventId).maybeSingle();
  if (!post?.message_id) return null;
  const { data: rows } = await db.from("discord_race_posts").select("event_id").eq("message_id", post.message_id);
  const ids = (rows ?? []).map((r: { event_id: string }) => r.event_id);
  try {
    const items = await weekItems(db, ids);
    if (!items.length) return null;
    await discord(`/channels/${post.channel_id}/messages/${post.message_id}`, { method: "PATCH", body: JSON.stringify(buildWeekMessage(items, await texts(db), (await roleIds(db, post.channel_id)).ids)) });
    for (const i of items) {
      await db.from("discord_race_posts").update({ refreshed_at: new Date().toISOString(), closed: i.closed, last_error: null }).eq("event_id", i.ev.id);
    }
    return null;
  } catch (e) {
    const m = (e as Error).message;
    await db.from("discord_race_posts").update({ last_error: m }).eq("message_id", post.message_id);
    return m;
  }
}

// Pubblica un messaggio con le gare indicate (la stessa settimana)
async function postWeek(db: Db, channelId: string, eventIds: string[]): Promise<string> {
  const items = await weekItems(db, eventIds);
  if (!items.length) throw new Error("gara non trovata");
  const roles = await roleIds(db, channelId);
  const msg = await discord(`/channels/${channelId}/messages`, { method: "POST", body: JSON.stringify(buildWeekMessage(items, await texts(db), roles.ids)) });
  const now = new Date().toISOString();
  await db.from("discord_race_posts").upsert(items.map((i) => ({ event_id: i.ev.id, channel_id: channelId, message_id: msg.id, posted_at: now, closed: i.closed, last_error: null })));
  return items.map((i) => `${i.ev.code} R${i.ev.round_number ?? "?"}`).join(" + ") + (roles.missing.length ? ` (menzioni: ${roles.missing.join("; ")})` : "");
}

// Gare (non annullate) dal mese prima a tre settimane dopo: servono per sapere quando pubblicare
async function racesAround(db: Db, today: string): Promise<Race[]> {
  const { data } = await db.from("events").select("id, starts_on, status").eq("kind", "race").neq("status", "cancelled")
    .gte("starts_on", addDays(today, -35)).lte("starts_on", addDays(today, 21));
  return (data ?? []) as Race[];
}

// ---------------------------------------------------------------- controllo periodico
async function tick(db: Db) {
  const { data: st } = await db.from("availability_settings").select("*").eq("id", 1).single();
  const out: string[] = [];
  if (!st?.enabled || !st.channel_id) {
    await db.from("availability_settings").update({ last_run_at: new Date().toISOString(), last_result: "spento (attivalo e indica il canale)" }).eq("id", 1);
    return { skipped: true };
  }
  const now = romeNow(), today = now.slice(0, 10);
  const { data: posts } = await db.from("discord_race_posts").select("event_id");
  const posted = new Set<string>((posts ?? []).map((p: { event_id: string }) => p.event_id));
  for (const ids of planPosts(await racesAround(db, today), posted, now, st.days_before)) {
    try { out.push(`pubblicata ${await postWeek(db, st.channel_id, ids)}`); } catch (err) { out.push(`errore: ${(err as Error).message}`); }
  }
  // messaggi aperti: aggiornati (le gare passate si chiudono, senza pulsanti); uno per messaggio
  const { data: open } = await db.from("discord_race_posts").select("event_id, message_id").eq("closed", false).not("message_id", "is", null);
  const seen = new Set<string>();
  for (const p of open ?? []) {
    if (seen.has(p.message_id)) continue;
    seen.add(p.message_id);
    const err = await refreshPost(db, p.event_id);
    if (err) out.push(`aggiornamento non riuscito: ${err}`);
  }
  await db.from("availability_settings").update({ last_run_at: new Date().toISOString(), last_result: out.join(" · ") || "nessuna novità" }).eq("id", 1);
  return { ok: true, out };
}

// ---------------------------------------------------------------- abbinamento membri del server ↔ anagrafica
// Solo dal database (x-dsp-cron, azione "server_structure"): fotografia in sola lettura del server (categorie,
// canali, ruoli e permessi), per valutarne l'organizzazione. Niente messaggi e niente nomi di persone: dei membri
// si contano solo quanti hanno ciascun ruolo; dei permessi per singolo utente si dice solo quanti sono.
const PERMS: [string, bigint][] = [
  ["Amministratore", 1n << 3n], ["Gestire server", 1n << 5n], ["Gestire canali", 1n << 4n], ["Gestire ruoli", 1n << 28n],
  ["Espellere", 1n << 1n], ["Bannare", 1n << 2n], ["Timeout", 1n << 40n], ["Gestire messaggi", 1n << 13n],
  ["Vedere canale", 1n << 10n], ["Inviare messaggi", 1n << 11n], ["Leggere cronologia", 1n << 16n],
  ["Menzionare tutti", 1n << 17n], ["Incorporare link", 1n << 14n], ["Allegare file", 1n << 15n],
  ["Thread pubblici", 1n << 35n], ["Collegarsi (voce)", 1n << 20n], ["Parlare", 1n << 21n], ["Trasmettere", 1n << 9n],
  ["Gestire eventi", 1n << 33n], ["Gestire webhook", 1n << 29n], ["Log controllo", 1n << 7n],
];
const permNames = (bits: string | undefined) => {
  const b = BigInt(bits ?? "0");
  if (b & (1n << 3n)) return ["Amministratore"];
  return PERMS.filter(([, v]) => (b & v) === v).map(([n]) => n);
};
const CH_TYPE: Record<number, string> = { 0: "testo", 2: "vocale", 4: "categoria", 5: "annunci", 13: "palco", 15: "forum", 16: "media" };

async function serverStructure(db: Db) {
  const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
  if (!st?.channel_id) throw new Error("manca il canale delle indisponibilità");
  const ch = await discord(`/channels/${st.channel_id}`);
  const g = ch.guild_id as string;
  const guild = await discord(`/guilds/${g}?with_counts=true`);
  const roles = (await discord(`/guilds/${g}/roles`)) as { id: string; name: string; position: number; permissions: string; hoist: boolean; mentionable: boolean; managed: boolean; color: number }[];
  const roleName = new Map(roles.map((r) => [r.id, r.id === g ? "@everyone" : r.name]));
  // deno-lint-ignore no-explicit-any
  const members: any[] = [];
  for (let after = "0"; ;) {
    const page = await discord(`/guilds/${g}/members?limit=1000&after=${after}`);
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  const count = new Map<string, number>();
  let bots = 0, noRole = 0;
  for (const m of members) {
    if (m.user?.bot) bots++;
    if (!m.roles?.length) noRole++;
    for (const r of m.roles ?? []) count.set(r, (count.get(r) ?? 0) + 1);
  }
  // deno-lint-ignore no-explicit-any
  const channels = (await discord(`/guilds/${g}/channels`)) as any[];
  const me = await discord(`/users/@me`);
  // deno-lint-ignore no-explicit-any
  const ow = (c: any) => {
    // deno-lint-ignore no-explicit-any
    const list = (c.permission_overwrites ?? []) as any[];
    return {
      ruoli: list.filter((o) => o.type === 0).map((o) => ({ ruolo: roleName.get(o.id) ?? "?", consente: permNames(o.allow), nega: permNames(o.deny) })),
      utenti_singoli: list.filter((o) => o.type === 1 && o.id !== me.id).length,
      bot_dsp: list.some((o) => o.type === 1 && o.id === me.id),
    };
  };
  const cats = channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
  const shape = (c: { [k: string]: unknown }) => ({
    nome: c.name, tipo: CH_TYPE[c.type as number] ?? String(c.type),
    argomento: c.topic ? String(c.topic).slice(0, 120) : undefined,
    lento: c.rate_limit_per_user || undefined, nsfw: c.nsfw || undefined, permessi: ow(c),
  });
  return {
    server: { nome: guild.name, membri: guild.approximate_member_count, online: guild.approximate_presence_count, membri_letti: members.length, bot: bots, senza_ruoli: noRole,
      verifica: guild.verification_level, filtro_contenuti: guild.explicit_content_filter, notifiche_predefinite: guild.default_message_notifications === 0 ? "tutti i messaggi" : "solo menzioni",
      community: (guild.features ?? []).includes("COMMUNITY"), boost: guild.premium_tier, mfa_moderatori: guild.mfa_level === 1 },
    ruoli: roles.sort((a, b) => b.position - a.position).map((r) => ({ nome: roleName.get(r.id), membri: r.id === g ? members.length : count.get(r.id) ?? 0,
      separato: r.hoist || undefined, menzionabile: r.mentionable || undefined, di_un_bot: r.managed || undefined, colore: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : undefined, permessi: permNames(r.permissions) })),
    senza_categoria: channels.filter((c) => c.type !== 4 && !c.parent_id).sort((a, b) => a.position - b.position).map(shape),
    categorie: cats.map((k) => ({ ...shape(k), canali: channels.filter((c) => c.parent_id === k.id).sort((a, b) => a.position - b.position).map(shape) })),
  };
}

// Solo dal database (x-dsp-cron, azione "roles_merge_plan"): PROVA A SECCO, sola lettura (richiesta DSP del 19/12/2026).
// Calcola come unire i ruoli indicati (es. "Pilota F1 PC/Xbox/PS") in uno nuovo senza che i membri notino differenze:
// permessi del server e dei canali del nuovo ruolo, e le eventuali differenze inevitabili. Non cambia niente.
async function rolesMergePlan(db: Db, oldNames: string[]) {
  const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
  if (!st?.channel_id) throw new Error("manca il canale delle indisponibilità");
  const ch = await discord(`/channels/${st.channel_id}`);
  const g = ch.guild_id as string;
  const roles = (await discord(`/guilds/${g}/roles`)) as { id: string; name: string; permissions: string; position: number }[];
  const norm = (s: string) => s.trim().toLowerCase();
  const old = oldNames.map((n) => roles.find((r) => norm(r.name) === norm(n)));
  if (old.some((r) => !r)) throw new Error(`ruoli non trovati: ${oldNames.filter((_, i) => !old[i]).join(", ")}`);
  // deno-lint-ignore no-explicit-any
  const members: any[] = [];
  for (let after = "0"; ;) {
    const page = await discord(`/guilds/${g}/members?limit=1000&after=${after}`);
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  const channels = await discord(`/guilds/${g}/channels`);
  const ids = old.map((r) => r!.id);
  const plan = planMerge(g, roles, channels, members.map((m) => ({ id: String(m.user.id), roles: m.roles ?? [] })), ids);
  const me = await discord(`/users/@me`);
  const mine = members.find((m) => m.user.id === me.id);
  const myTop = Math.max(0, ...roles.filter((r) => mine?.roles?.includes(r.id)).map((r) => r.position));
  const myPerms = roles.filter((r) => r.id === g || mine?.roles?.includes(r.id)).reduce((a, r) => a | BigInt(r.permissions), 0n);
  return {
    vecchi_ruoli: old.map((r) => ({ nome: r!.name, posizione: r!.position, membri: members.filter((m) => m.roles?.includes(r!.id)).length })),
    membri_interessati: plan.affected, con_piu_ruoli: plan.multi,
    permessi_server_nuovo_ruolo: permNamesOf(BigInt(plan.rolePerms)),
    canali_con_vecchie_impostazioni: plan.oldOverwriteChannels,
    impostazioni_nuovo_ruolo: plan.overwrites.map((o) => ({ canale: o.name, consente: permNamesOf(BigInt(o.allow)), nega: permNamesOf(BigInt(o.deny)) })),
    differenze_server: plan.serverDiffs,
    differenze_canali: plan.diffs.map((d) => ({ canale: d.name, membri: d.members, guadagnano: d.gained, perdono: d.lost })),
    bot: { posizione_ruolo: myTop, sopra_ai_vecchi: old.every((r) => r!.position < myTop),
      amministratore: (myPerms & 8n) !== 0n, gestire_ruoli: (myPerms & (1n << 28n)) !== 0n, gestire_canali: (myPerms & (1n << 4n)) !== 0n },
  };
}

// ---------------------------------------------------------------- unione dei ruoli: esecuzione a passi
// Solo dal database (x-dsp-cron, azione "roles_merge", con "step"). Ogni passo si può ripetere e riprende da dove era
// rimasto (i membri si fanno a gruppi, entro ~100 secondi per chiamata). Ordine: start → channels → members → verify →
// cleanup_members → cleanup_channels. "rollback" rimette tutto come nella fotografia di partenza e toglie il nuovo ruolo.
// I vecchi ruoli NON vengono cancellati (si fa a mano quando si è sicuri). Ogni modifica ha un motivo nel registro di Discord.
const REASON = { "X-Audit-Log-Reason": encodeURIComponent("DSP: unione ruoli Pilota F1 (richiesta staff)") };
async function dcall(path: string, init: RequestInit = {}) {
  const token = Deno.env.get("DISCORD_BOT_TOKEN");
  if (!token) throw new Error("manca il secret DISCORD_BOT_TOKEN");
  for (let i = 0; i < 6; i++) {
    const r = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json", ...REASON } });
    if (r.status === 429) { const b = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.ceil((b?.retry_after ?? 1) * 1000) + 100)); continue; }
    const body = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Discord ${r.status}${body?.message ? `: ${body.message}` : ""} (${init.method ?? "GET"} ${path.split("/").slice(0, 3).join("/")})`);
    return body;
  }
  throw new Error("Discord: troppe richieste, riprova tra poco");
}
async function guildState(g: string) {
  const roles = (await discord(`/guilds/${g}/roles`)) as (Role & { color: number; hoist: boolean; mentionable: boolean })[];
  // deno-lint-ignore no-explicit-any
  const members: any[] = [];
  for (let after = "0"; ;) {
    const page = await discord(`/guilds/${g}/members?limit=1000&after=${after}`);
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  // deno-lint-ignore no-explicit-any
  const channels = (await discord(`/guilds/${g}/channels`)) as any[];
  return { roles, members: members.map((m) => ({ id: String(m.user.id), roles: (m.roles ?? []) as string[] })), channels };
}

async function rolesMerge(db: Db, step: string, oldNames: string[], newName: string) {
  const started = Date.now();
  const inTime = () => Date.now() - started < 100_000;
  const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
  const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
  const { data: open } = await db.from("discord_role_merges").select("*").not("step", "in", "(finito,annullato)").order("created_at", { ascending: false }).limit(1).maybeSingle();
  const save = async (id: string, fields: Record<string, unknown>, line: string) => {
    const { data: cur } = await db.from("discord_role_merges").select("log").eq("id", id).single();
    await db.from("discord_role_merges").update({ ...fields, updated_at: new Date().toISOString(), log: [...(cur?.log ?? []), `${new Date().toISOString()} ${line}`] }).eq("id", id);
  };
  if (step === "status") return open ?? { nessuna_unione_in_corso: true };

  if (step === "start") {
    if (open) return { gia_in_corso: open.id, passo: open.step };
    if (!newName.trim() || oldNames.length < 2) throw new Error("servono il nome del nuovo ruolo e almeno due ruoli da unire");
    const { roles, members, channels } = await guildState(g);
    const norm = (x: string) => x.trim().toLowerCase();
    const old = oldNames.map((n) => roles.find((r) => norm(r.name) === norm(n)));
    if (old.some((r) => !r)) throw new Error(`ruoli non trovati: ${oldNames.filter((_, i) => !old[i]).join(", ")}`);
    if (roles.some((r) => norm(r.name) === norm(newName))) throw new Error(`esiste già un ruolo "${newName}"`);
    const oldIds = old.map((r) => r!.id);
    const plan = planMerge(g, roles, channels, members, oldIds);
    if (plan.diffs.some((d) => d.lost.length)) throw new Error("la prova a secco segnala permessi persi: mi fermo");
    const snapshot = {
      members: Object.fromEntries(members.filter((m) => m.roles.some((r) => oldIds.includes(r))).map((m) => [m.id, m.roles.filter((r) => oldIds.includes(r))])),
      overwrites: channels.flatMap((c) => (c.permission_overwrites ?? []).filter((o: { type: number; id: string }) => o.type === 0 && oldIds.includes(o.id))
        .map((o: { id: string; allow: string; deny: string }) => ({ channel: c.id, role: o.id, allow: o.allow, deny: o.deny }))),
      plan: plan.overwrites,
    };
    const main = old.slice().sort((a, b) => members.filter((m) => m.roles.includes(b!.id)).length - members.filter((m) => m.roles.includes(a!.id)).length)[0]!;
    const created = await dcall(`/guilds/${g}/roles`, { method: "POST", body: JSON.stringify({
      name: newName, permissions: plan.rolePerms, color: main.color, hoist: old.some((r) => r!.hoist), mentionable: old.some((r) => r!.mentionable) }) });
    const top = Math.max(...old.map((r) => r!.position));
    await dcall(`/guilds/${g}/roles`, { method: "PATCH", body: JSON.stringify([{ id: created.id, position: top + 1 }]) });
    const { data: row } = await db.from("discord_role_merges").insert({ new_name: newName, old_names: oldNames, guild_id: g, new_role_id: created.id,
      old_role_ids: oldIds, snapshot, step: "ruolo creato", log: [`${new Date().toISOString()} creato il ruolo ${newName}`] }).select("id").single();
    return { creato: created.id, unione: row?.id, membri: Object.keys(snapshot.members).length, canali: plan.overwrites.length };
  }

  if (!open) throw new Error("nessuna unione in corso: prima il passo start");
  const newId = String(open.new_role_id), oldIds = open.old_role_ids as string[];
  const snap = open.snapshot as { members: Record<string, string[]>; overwrites: { channel: string; role: string; allow: string; deny: string }[]; plan: { channel: string; allow: string; deny: string }[] };

  if (step === "channels") {
    for (const o of snap.plan) await dcall(`/channels/${o.channel}/permissions/${newId}`, { method: "PUT", body: JSON.stringify({ type: 0, allow: o.allow, deny: o.deny }) });
    await save(open.id, { step: "canali pronti" }, `impostazioni del nuovo ruolo in ${snap.plan.length} canali`);
    return { canali: snap.plan.length };
  }
  // i vecchi ruoli si tolgono solo dopo la verifica, le loro impostazioni dei canali solo dopo i membri
  if (step === "cleanup_members" && !/^(verificato|vecchi ruoli tolti)/.test(open.step)) throw new Error(`prima la verifica (passo attuale: ${open.step})`);
  if (step === "cleanup_channels" && open.step !== "membri ripuliti") throw new Error(`prima vanno tolti i vecchi ruoli ai membri (passo attuale: ${open.step})`);
  if (step === "members" || step === "cleanup_members" || step === "rollback") {
    const { members } = await guildState(g);
    const now = new Map(members.map((m) => [m.id, m.roles]));
    let done = 0, left = 0, gone = 0;
    for (const [uid, had] of Object.entries(snap.members)) {
      const roles = now.get(uid);
      if (!roles) { gone++; continue; }                       // uscito dal server nel frattempo
      const todo = step === "members" ? (roles.includes(newId) ? [] : [["PUT", newId]])
        : step === "cleanup_members" ? (roles.includes(newId) ? oldIds.filter((r) => roles.includes(r)).map((r) => ["DELETE", r]) : [])
        : had.filter((r) => !roles.includes(r)).map((r) => ["PUT", r]);
      if (!todo.length) continue;
      if (!inTime()) { left++; continue; }
      for (const [method, r] of todo) await dcall(`/guilds/${g}/members/${uid}/roles/${r}`, { method });
      done++;
    }
    if (step === "rollback" && !left) {
      for (const o of snap.overwrites) await dcall(`/channels/${o.channel}/permissions/${o.role}`, { method: "PUT", body: JSON.stringify({ type: 0, allow: o.allow, deny: o.deny }) });
      await dcall(`/guilds/${g}/roles/${newId}`, { method: "DELETE" }).catch(() => null);
      await save(open.id, { step: "annullato" }, `ripristinati ${done} membri e ${snap.overwrites.length} impostazioni; tolto il nuovo ruolo`);
      return { annullato: true, membri: done, usciti: gone };
    }
    const label = step === "members" ? "nuovo ruolo dato" : step === "cleanup_members" ? "vecchi ruoli tolti" : "ripristino";
    await save(open.id, { step: left ? `${label}: in corso` : step === "members" ? "membri pronti" : step === "cleanup_members" ? "membri ripuliti" : open.step }, `${label} a ${done} membri, ne restano ${left}`);
    return { fatti: done, restano: left, usciti: gone };
  }
  if (step === "verify") {
    // permessi di oggi (vecchi + nuovo ruolo) contro quelli che resteranno togliendo i vecchi: nessuno deve perdere niente
    const { roles, members, channels } = await guildState(g);
    const rmap = new Map(roles.map((r) => [r.id, r]));
    const aff = members.filter((m) => m.roles.some((r) => oldIds.includes(r)));
    const lost: Record<string, number> = {};
    let noNew = 0;
    for (const m of aff) {
      if (!m.roles.includes(newId)) { noNew++; continue; }
      const after = m.roles.filter((r) => !oldIds.includes(r));
      const b0 = basePerms(g, rmap, m.roles), b1 = basePerms(g, rmap, after);
      for (const c of channels) {
        const ow = c.permission_overwrites ?? [];
        const ow1 = ow.filter((o: { type: number; id: string }) => !(o.type === 0 && oldIds.includes(o.id)));
        const l = channelPerms(g, b0, m.id, m.roles, ow) & ~channelPerms(g, b1, m.id, after, ow1) & relevant(c.type);
        if (l) lost[c.name] = (lost[c.name] ?? 0) + 1;
      }
    }
    const ok = !noNew && !Object.keys(lost).length;
    await save(open.id, ok ? { step: "verificato" } : {}, ok ? "verifica: nessuno perde permessi" : `verifica NON superata: ${noNew} senza nuovo ruolo, canali ${JSON.stringify(lost)}`);
    return { ok, senza_nuovo_ruolo: noNew, canali_con_perdite: lost };
  }
  if (step === "cleanup_channels") {
    for (const o of snap.overwrites) await dcall(`/channels/${o.channel}/permissions/${o.role}`, { method: "DELETE" }).catch((e) => { if (!String(e).includes("404")) throw e; });
    await save(open.id, { step: "finito" }, `tolte ${snap.overwrites.length} impostazioni dei vecchi ruoli dai canali; i vecchi ruoli restano (vuoti) finché lo staff non li cancella`);
    return { tolte: snap.overwrites.length };
  }
  throw new Error(`passo sconosciuto: ${step}`);
}

// Solo dal database (x-dsp-cron, azione "roles_overlap"): chi ha insieme il ruolo da tenere e quello da togliere
// (es. "Pilota F1" e "Pilota Academy F1", richiesta DSP del 19/12/2026). Senza "apply" è sola lettura: conta i membri e,
// canale per canale, cosa perderebbero togliendo il secondo ruolo. Con "apply" toglie il ruolo solo se nessuno perde niente.
async function rolesOverlap(db: Db, keepName: string, dropName: string, apply: boolean) {
  const started = Date.now();
  const inTime = () => Date.now() - started < 100_000;
  const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
  const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
  const { roles, members, channels } = await guildState(g);
  const norm = (x: string) => x.trim().toLowerCase();
  const keep = roles.find((r) => norm(r.name) === norm(keepName)), drop = roles.find((r) => norm(r.name) === norm(dropName));
  if (!keep || !drop) throw new Error("ruoli non trovati");
  const rmap = new Map(roles.map((r) => [r.id, r]));
  const both = members.filter((m) => m.roles.includes(keep.id) && m.roles.includes(drop.id));
  const lost: Record<string, number> = {};
  for (const m of both) {
    const after = m.roles.filter((r) => r !== drop.id);
    const b0 = basePerms(g, rmap, m.roles), b1 = basePerms(g, rmap, after);
    for (const c of channels) {
      const ow = c.permission_overwrites ?? [];
      const l = channelPerms(g, b0, m.id, m.roles, ow) & ~channelPerms(g, b1, m.id, after, ow) & relevant(c.type);
      if (l) { const k = `${c.name} (${permNamesOf(l).join(", ")})`; lost[k] = (lost[k] ?? 0) + 1; }
    }
  }
  const nDrop = members.filter((m) => m.roles.includes(drop.id)).length, nKeep = members.filter((m) => m.roles.includes(keep.id)).length;
  // chi sono (solo se pochi): nome sul server e pilota DSP collegato, per lo staff
  const elenco: { discord: string; pilota_dsp: string | null }[] = [];
  if (both.length <= 30) {
    for (const m of both) {
      const mm = await discord(`/guilds/${g}/members/${m.id}`);
      const { data: d } = await db.from("drivers").select("nickname").eq("discord_user_id", m.id).maybeSingle();
      elenco.push({ discord: String(mm.nick ?? mm.user?.global_name ?? mm.user?.username ?? "?"), pilota_dsp: d?.nickname ?? null });
    }
  }
  const out = { con_entrambi: both.length, elenco, solo_da_togliere: nDrop - both.length, solo_da_tenere: nKeep - both.length, perdite: lost };
  if (!apply) return out;
  if (Object.keys(lost).length) throw new Error("ci sono perdite: non tolgo niente");
  let done = 0, left = 0;
  for (const m of both) {
    if (!inTime()) { left++; continue; }
    await dcall(`/guilds/${g}/members/${m.id}/roles/${drop.id}`, { method: "DELETE" });
    done++;
  }
  return { ...out, tolti: done, restano: left };
}

// Solo dal database (x-dsp-cron, azione "members_match"): propone, per ogni pilota senza Discord, il membro del
// server più somigliante. Scrive solo le proposte (discord_member_matches): l'anagrafica la cambia un amministratore.
// min: somiglianza minima (0.8 di norma; più bassa per una ricerca più larga, sempre solo proposte).
// Conta anche il nome e cognome dell'anagrafica e il nome contenuto per intero (es. "NASRO" in "nasro_77").
const squash = (t: string) => t.toLowerCase().replace(/^dsp[\s_-]*/, "").replace(/[^a-z0-9]/g, "");

async function membersMatch(db: Db, min = 0.8) {
  const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
  if (!st?.channel_id) throw new Error("manca il canale delle indisponibilità");
  const ch = await discord(`/channels/${st.channel_id}`);
  // deno-lint-ignore no-explicit-any
  const members: any[] = [];
  for (let after = "0"; ;) {
    const page = await discord(`/guilds/${ch.guild_id}/members?limit=1000&after=${after}`);
    members.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].user.id;
  }
  const { data: drivers } = await db.from("drivers").select("id, nickname, registered_nickname, full_name, discord_user_id");
  const { data: aliases } = await db.from("driver_aliases").select("driver_id, alias");
  const linked = new Set((drivers ?? []).map((d: { discord_user_id: string | null }) => d.discord_user_id).filter(Boolean));
  const people = members.filter((m) => !m.user?.bot && !linked.has(m.user.id)).map((m) => ({
    id: String(m.user.id), username: String(m.user.username ?? ""), display: String(m.nick ?? m.user.global_name ?? m.user.username ?? ""),
    names: [m.nick, m.user.global_name, m.user.username].filter((x) => x && String(x).trim().length >= 2).map(String),
  }));
  type P = { driver_id: string; discord_user_id: string; discord_username: string; discord_display: string; score: number; matched_on: string };
  const best: P[] = [];
  for (const d of (drivers ?? []).filter((x: { discord_user_id: string | null }) => !x.discord_user_id)) {
    const mine = [d.nickname, d.registered_nickname, d.full_name, ...(aliases ?? []).filter((a: { driver_id: string }) => a.driver_id === d.id).map((a: { alias: string }) => a.alias)]
      .filter((x) => x && String(x).trim().length >= 2).map(String);
    const scored = people.map((p) => {
      let s = 0, on = "";
      for (const a of mine) for (const b of p.names) {
        let v = similarity(a, b);
        const na = squash(a), nb = squash(b);
        if (na.length >= 4 && nb.length >= 4 && (nb.includes(na) || na.includes(nb))) v = Math.max(v, 0.85);
        if (v > s) { s = v; on = `${a} ↔ ${b}`; }
      }
      return { p, s, on };
    }).sort((a, b) => b.s - a.s);
    const [b1, b2] = scored;
    if (!b1 || b1.s < min || (b2 && b1.s - b2.s < 0.08)) continue;
    best.push({ driver_id: d.id, discord_user_id: b1.p.id, discord_username: b1.p.username, discord_display: b1.p.display, score: Math.round(b1.s * 1000) / 1000, matched_on: b1.on });
  }
  // lo stesso membro proposto per più piloti: resta solo il più somigliante (a pari merito nessuno)
  const byMember = new Map<string, P[]>();
  for (const p of best) byMember.set(p.discord_user_id, [...(byMember.get(p.discord_user_id) ?? []), p]);
  const keep = [...byMember.values()].flatMap((l) => {
    const s = [...l].sort((a, b) => b.score - a.score);
    return s.length > 1 && s[0].score - s[1].score < 0.05 ? [] : [s[0]];
  });
  await db.from("discord_member_matches").delete().eq("status", "proposed");
  const { data: done } = await db.from("discord_member_matches").select("driver_id").neq("status", "proposed");
  const decided = new Set((done ?? []).map((r: { driver_id: string }) => r.driver_id));
  const rows = keep.filter((p) => !decided.has(p.driver_id));
  if (rows.length) {
    const { error } = await db.from("discord_member_matches").insert(rows);
    if (error) throw new Error(error.message);
  }
  return { members: members.length, without_discord: (drivers ?? []).filter((x: { discord_user_id: string | null }) => !x.discord_user_id).length, proposals: rows.length };
}

// ---------------------------------------------------------------- clic dei piloti
const reply = (content: string, components: unknown[] = []) =>
  json(200, { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] }, ...(components.length ? { components } : {}) } });

// Scuderia sconosciuta (scelta DSP del 14/12/2026): il pilota la indica da un elenco (solo lui la vede).
// customId: "dsp:team:req:<richiesta>" (pilota nuovo) o "dsp:team:ent:<gara>" (iscrizione senza scuderia).
async function teamPicker(db: Db, customId: string) {
  const { data: teams } = await db.from("teams").select("id, name").order("name");
  if (!teams?.length) return [];
  return [{ type: 1, components: [{ type: 3, custom_id: customId, placeholder: "Per quale scuderia corri?",
    options: (teams as { id: string; name: string }[]).slice(0, 25).map((t) => ({ label: t.name.slice(0, 100), value: t.id })) }] }];
}
// Piattaforma sconosciuta (scelta DSP del 14/12/2026): come la scuderia, la indica il pilota.
const PLATFORMS = ["PC", "PlayStation", "Xbox"];
const platformPicker = (customId: string) => [{ type: 1, components: [{ type: 3, custom_id: customId, placeholder: "Da quale piattaforma giochi?",
  options: PLATFORMS.map((p) => ({ label: p, value: p })) }] }];

// Cosa manca ancora da indicare: per una richiesta (pilota nuovo) o per un pilota collegato in una gara
async function missingPickers(db: Db, kind: "req" | "ent", id: string, uid: string): Promise<{ components: unknown[]; ask: string[] }> {
  const components: unknown[] = [], ask: string[] = [];
  if (kind === "req") {
    const { data: rq } = await db.from("discord_link_requests").select("pending_action, typed_team_id, typed_platform").eq("id", id).eq("status", "pending").maybeSingle();
    if (!rq) return { components, ask };
    if (rq.pending_action === "absent" && !rq.typed_team_id) { components.push(...await teamPicker(db, `dsp:team:req:${id}`)); ask.push("la scuderia"); }
    if (!rq.typed_platform) { components.push(...platformPicker(`dsp:plat:req:${id}`)); ask.push("la piattaforma"); }
    return { components, ask };
  }
  const { data: drv } = await db.from("drivers").select("id, platform").eq("discord_user_id", uid).maybeSingle();
  if (!drv) return { components, ask };
  const q = await queueOf(db, id).catch(() => [] as QueueRow[]);
  const me = q.find((x) => x.driver_id === drv.id);
  if (me?.kind === "absent" && !me.team_name) { components.push(...await teamPicker(db, `dsp:team:ent:${id}`)); ask.push("la scuderia"); }
  if (!drv.platform) { components.push(...platformPicker(`dsp:plat:ent:${id}`)); ask.push("la piattaforma"); }
  return { components, ask };
}
const askText = (ask: string[]) => ask.length
  ? `\n\n**Indica ${ask.join(" e ")}** qui sotto: ${ask.includes("la scuderia") ? "serve allo staff per trovarti il sostituto" : "serve allo staff per l'anagrafica"}.`
  : "";
// ---------------------------------------------------------------- Le Mans Ultimate (lmu.ts, migrazione 0082)
const LMU_COLS = "id, name, track, duration_hours, week_start, classes, slots, status";
function lmuDb(db: Db): LmuDb {
  const ok = (r: { data?: unknown; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as Db; };
  const event = async (id: string) => ok(await db.from("lmu_events").select(LMU_COLS).eq("id", id).maybeSingle());
  return {
    event,
    cfg: async () => ok(await db.from("lmu_discord_settings").select("*").eq("id", 1).single()),
    setCfg: async (r) => { ok(await db.from("lmu_discord_settings").update(r).eq("id", 1)); },
    weeks: async () => {
      const r = await fetch("https://lmuhelper.com/", { headers: { "User-Agent": "DSP-eSport-Manager" } });
      if (!r.ok) throw new Error(`LMU Helper ha risposto ${r.status}`);
      return weeksOf(await r.text());
    },
    ensureEvent: async (weekStart, s) => {
      const hours = s.raceMinutes ? Math.round(s.raceMinutes / 6) / 10 : null;
      const find = async () => (ok(await db.from("lmu_events").select(LMU_COLS).eq("week_start", weekStart)) as Db[])
        .find((e) => e.name.toLowerCase() === s.name.toLowerCase() || (hours !== null && Number(e.duration_hours) === hours)) ?? null;
      let ev = await find();
      if (!ev) {   // non ancora sulla pagina ufficiale: si aggiunge; l'importazione ufficiale poi lo riconosce (stessa settimana e durata)
        ok(await db.rpc("lmu_import", { p_events: [{ name: s.name, track: s.trackName ?? null, duration_hours: hours, week_start: weekStart, classes: classiDb(s) }], p_url: "https://lmuhelper.com/" }));
        ev = await find();
      }
      if (ev && !ev.slots.length && s.schedule) {
        const wd = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", weekday: "short" }), base = Date.parse(`${weekStart}T00:00:00Z`), times: number[] = [];
        for (let i = 0; i < 7; i++) {
          const day = base + i * 864e5;
          if (!s.schedule.days.includes(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(day).getUTCDay()])) continue;
          for (const t of s.schedule.timesUtc) { const [h, m] = t.split(":").map(Number); times.push(day + (h * 60 + m) * 6e4); }
        }
        const slots = [...new Set(times.sort((a, b) => a - b).map((t) => { const d = wd.format(new Date(t)).replace(".", ""); return `${d[0].toUpperCase()}${d.slice(1)} ${roma(t).time}`; }))];
        if (slots.length) { ok(await db.from("lmu_events").update({ slots }).eq("id", ev.id)); ev = await event(ev.id); }
      }
      return ev;
    },
    answers: async (id) => ok(await db.rpc("lmu_discord_list", { p_event: id })) ?? [],
    posts: async () => ok(await db.from("lmu_discord_posts").select("*").order("created_at", { ascending: false }).limit(200)) ?? [],
    addPost: async (p) => { ok(await db.from("lmu_discord_posts").insert(p)); },
    closePost: async (id) => { ok(await db.from("lmu_discord_posts").update({ closed: true }).eq("id", id)); },
    removePost: async (id) => { ok(await db.from("lmu_discord_posts").delete().eq("id", id)); },
  };
}

const later = (p: Promise<unknown>) => {
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p); else void p;
};

// deno-lint-ignore no-explicit-any
async function onInteraction(db: Db, it: any): Promise<Response> {
  // Lingua (scelta DSP del 23/12/2026): inglese dai pulsanti della copia inglese (":en") e per chi usa Discord in un'altra lingua
  const cid = String(it.data?.custom_id ?? "");
  if (it.type === 3 && cid === "lmu:en") return json(200, { type: 4, data: { ...lmuCopy(it.message), flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
  if (it.type === 3 && cid === "dsp:ingen") return json(200, { type: 4, data: { ...ingressoCopy(it.message), flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
  // i pulsanti che leggono il database possono tardare: entro 1,2 secondi si risponde comunque (attesa.ts)
  if (/^(dsp:(en|abs|off|out|who|plat|team)|lmu)(:|$)/.test(cid)) {
    const privato = it.type === 3 && !!(Number(it.message?.flags ?? 0) & EPHEMERAL);
    return json(200, await entro(tradotta(db, it, cid).then((r) => r.json()), {
      ms: 1200, later, inglese: inEnglish(it, cid), aggiorna: privato && /^(dsp:(plat|team)|lmu):/.test(cid),
      completa: (data) => discord(`/webhooks/${it.application_id}/${it.token}/messages/@original`, { method: "PATCH", body: JSON.stringify(data) }),
    }));
  }
  // modulo "Chi sei?" aperto dal pulsante mandato quando la prima risposta ha tardato: nessuna lettura, quindi immediato
  const form = /^dsp:form:((?:abs|off):[0-9a-f-]{36})(:en)?$/.exec(cid);
  if (it.type === 3 && form) return json(200, form[2] || inEnglish(it, cid) ? { type: 9, data: toEnglish(whoModal(form[1]).data) } : whoModal(form[1]));
  return await answer(db, it);
}

// deno-lint-ignore no-explicit-any
const inEnglish = (it: any, cid: string) => cid.endsWith(":en") || (!!it.locale && !String(it.locale).startsWith("it"));
const whoModal = (what: string) => ({
  type: 9,
  data: {
    custom_id: `dsp:who:${what}`, title: "Chi sei? (solo la prima volta)",
    components: [{ type: 1, components: [{ type: 4, custom_id: "nick", label: "Il tuo nickname nel campionato DSP", style: 1, min_length: 2, max_length: 40, required: true }] }],
  },
});

// deno-lint-ignore no-explicit-any
async function tradotta(db: Db, it: any, cid: string): Promise<Response> {
  if (it.type === 3 && cid === "dsp:en") {
    const { data: rows } = await db.from("discord_race_posts").select("event_id").eq("message_id", String(it.message?.id ?? ""));
    // messaggio non registrato (prova): le gare si leggono dai suoi pulsanti
    const ids: string[] = rows?.length ? rows.map((r: { event_id: string }) => r.event_id)
      // deno-lint-ignore no-explicit-any
      : (it.message?.components ?? []).map((r: any) => /^dsp:abs:([0-9a-f-]{36})$/.exec(String(r.components?.[0]?.custom_id ?? ""))?.[1]).filter(Boolean);
    const [items, tx] = await Promise.all([weekItems(db, ids), texts(db)]);
    if (!items.length) return reply("Race not found.");
    return json(200, { type: 4, data: { ...buildWeekEnglish(items, tx), flags: EPHEMERAL } });
  }
  const english = inEnglish(it, cid);
  if (cid.endsWith(":en")) it.data.custom_id = cid.slice(0, -3);
  const res = await answer(db, it);
  if (!english) return res;
  const out = await res.json();
  return json(200, { ...out, ...(out.data ? { data: toEnglish(out.data) } : {}) });
}

// deno-lint-ignore no-explicit-any
async function answer(db: Db, it: any): Promise<Response> {
  if (it.type === 1) return json(200, { type: 1 });   // PING di verifica di Discord
  const user = it.member?.user ?? it.user;
  const uid = String(user?.id ?? "");
  if (!/^[0-9]{17,20}$/.test(uid)) return reply("Utente Discord non riconosciuto.");
  const name = String(it.member?.nick ?? user?.global_name ?? user?.username ?? "").slice(0, 60);

  // Ingresso dei nuovi piloti: pulsante → modulo con l'ID EA → soprannome e ruolo (ingresso.ts)
  const cidIn = String(it.data?.custom_id ?? ""), ingresso = /^dsp:ea(id|ok)?(:|$)/.test(cidIn);
  const cid = ingresso ? cidIn.replace(/:en$/, "") : cidIn;   // l'ID EA non può contenere ":"
  // deno-lint-ignore no-explicit-any
  const lingua = (data: any) => (ingresso && inEnglish(it, cidIn) ? toEnglish(data) : data);
  if (cid === "dsp:ea" && it.type === 3) return json(200, { ...eaModal, data: lingua(eaModal.data) });
  const eaOk = it.type === 3 && cid.startsWith("dsp:eaok:");
  if (it.guild_id && (eaOk || (cid === "dsp:eaid" && it.type === 5))) {
    const eaId = eaOk ? nomeConfermato(cid) : cleanEaId(it.data?.components?.[0]?.components?.[0]?.value);
    if (!eaId) return json(200, { type: 4, data: lingua({ content: "Nome non valido: da 2 a 32 caratteri, senza @, # o due punti. Premi di nuovo il pulsante.", flags: EPHEMERAL, allowed_mentions: { parse: [] } }) });
    const { data: cfg } = await db.from("discord_ingresso_settings").select("mode, test_username").eq("id", 1).maybeSingle();
    const guida = eaOk || guidato(cfg, String(user?.username ?? ""));
    // Ingresso guidato: prima si chiede conferma. Dopo "Correggi" si aggiorna lo stesso messaggio privato.
    if (guida && !eaOk) {
      const privato = !!(Number(it.message?.flags ?? 0) & EPHEMERAL);
      return json(200, { type: privato ? 7 : 4, data: { ...lingua(conferma(eaId)), flags: EPHEMERAL } });
    }
    // Discord aspetta 3 secondi: si risponde subito e si completa dopo
    later((async () => {
      const g = String(it.guild_id);
      const r: Awaited<ReturnType<typeof applyEaId>> = await applyEaId(discord, g, uid, (it.member?.roles ?? []).map(String), eaId)
        .catch(() => ({ text: "Qualcosa non ha funzionato, riprova tra poco o avvisa lo staff." }));
      const semplice = { content: r.text as string, components: [], allowed_mentions: { parse: [] } };
      const data = guida && r.ok ? await finale(discord, g, eaId).catch(() => semplice) : semplice;
      await discord(`/webhooks/${it.application_id}/${it.token}/messages/@original`, { method: "PATCH", body: JSON.stringify(lingua(data)) }).catch((e) => console.error("ingresso: risposta", (e as Error).message));
      if (!r.after) return;
      if (guida) {   // il giro di ogni minuto toglie il ruolo provvisorio e chiude la conversazione
        const { error } = await db.from("discord_ingressi").upsert({ user_id: uid, joined_at: it.member?.joined_at, done_at: new Date().toISOString() });
        if (!error) return;
        console.error("ingresso: registro", error.message);
      }
      await new Promise((ok) => setTimeout(ok, 10_000));   // tempo per leggere: poi il canale sparisce
      await r.after().catch((e) => console.error("ingresso: ruolo provvisorio", (e as Error).message));
    })());
    return eaOk ? json(200, { type: 7, data: lingua({ content: "Un attimo…", components: [] }) }) : json(200, { type: 5, data: { flags: EPHEMERAL } });
  }

  // Presenze LMU: risposta → classi → orari, tutto in un messaggio che vede solo il pilota
  if (it.type === 3 && isLmu(cid)) {
    const L = lmuDb(db);
    const r = await clic({
      event: L.event,
      answer: async (ev, st, classes, slots) => {
        const { data, error } = await db.rpc("lmu_discord_answer", { p_event: ev, p_user: uid, p_name: name, p_status: st, p_classes: classes, p_slots: slots });
        if (error) { console.error("lmu: risposta", error.message); return { error: "Non sono riuscito a salvare, riprova tra poco." }; }
        return data;
      },
    }, cid, (it.data?.values ?? []).map(String), !!(Number(it.message?.flags ?? 0) & EPHEMERAL));
    if (r.saved) {
      const ev = r.saved;
      later((async () => {
        await aggiorna(discord, L, ev, roma(Date.now()).date);
        // utente Discord non collegato: richiesta allo staff (una sola in attesa per persona)
        const { data: drv } = await db.from("drivers").select("id").eq("discord_user_id", uid).maybeSingle();
        const { data: pend } = drv ? { data: drv } : await db.from("discord_link_requests").select("id").eq("discord_user_id", uid).eq("status", "pending").maybeSingle();
        if (!pend) await db.from("discord_link_requests").insert({ discord_user_id: uid, discord_name: name || null, typed_nickname: name || null, suggested_driver: await guessDriver(db, name), pending_action: "lmu" });
      })().catch((e) => console.error("lmu: aggiornamento", (e as Error).message)));
    }
    return json(200, { type: r.type, data: r.data });
  }

  // Modulo "Chi sei?" (prima volta)
  if (it.type === 5) {
    const m = /^dsp:who:(abs|off):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
    if (!m || !UUID.test(m[2])) return reply("Richiesta non valida.");
    const typed = String(it.data?.components?.[0]?.components?.[0]?.value ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (typed.length < 2) return reply("Scrivi il tuo nickname.");
    const { data: pending } = await db.from("discord_link_requests").select("id").eq("discord_user_id", uid).eq("status", "pending").or("pending_action.is.null,pending_action.neq.lmu").maybeSingle();
    if (pending) return reply("Hai già una richiesta in attesa: lo staff la conferma a breve.");
    await db.from("discord_link_requests").delete().eq("discord_user_id", uid).eq("status", "pending").eq("pending_action", "lmu");   // le presenze LMU restano salvate a parte
    const guess = await guessDriver(db, typed);
    const { data: req, error } = await db.from("discord_link_requests").insert({
      discord_user_id: uid, discord_name: name || null, typed_nickname: typed, suggested_driver: guess,
      pending_event: m[2], pending_action: m[1] === "abs" ? "absent" : "offer",
    }).select("id").single();
    if (error || !req) return reply("Non è stato possibile registrare la richiesta, riprova tra poco.");
    const text = `Grazie! È la prima volta: lo staff deve confermare che sei **${safe(typed)}**. ` +
      `La tua scelta (${m[1] === "abs" ? "assenza" : "disponibilità a sostituire"}) resta registrata con l'ora di adesso e comparirà in elenco appena confermata.`;
    // pilota che il sistema non conosce: scuderia (solo per l'assenza: chi sostituisce corre per quella dell'assente) e piattaforma
    const miss = await missingPickers(db, "req", req.id, uid);
    return reply(text + askText(miss.ask), miss.components);
  }

  if (it.type !== 3) return reply("Azione non supportata.");
  const pm = /^dsp:plat:(req|ent):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
  if (pm) {
    const plat = String(it.data?.values?.[0] ?? "");
    if (!UUID.test(pm[2]) || !PLATFORMS.includes(plat)) return reply("Scelta non valida.");
    let err: string | null = null;
    if (pm[1] === "req") {
      const { data: rq } = await db.from("discord_link_requests").update({ typed_platform: plat, updated_at: new Date().toISOString() })
        .eq("id", pm[2]).eq("discord_user_id", uid).eq("status", "pending").select("id").maybeSingle();
      if (!rq) err = "La richiesta non è più in attesa: per la piattaforma scrivi allo staff.";
    } else {
      const { data: drv } = await db.from("drivers").select("id").eq("discord_user_id", uid).maybeSingle();
      if (!drv) err = "Non risulti collegato a nessun pilota DSP.";
      else ({ data: err } = await db.rpc("discord_driver_set_platform", { p_driver: drv.id, p_platform: plat }));
    }
    const miss = err ? { components: [], ask: [] as string[] } : await missingPickers(db, pm[1] as "req" | "ent", pm[2], uid);
    return json(200, { type: 7, data: { content: err ?? `Piattaforma indicata: **${plat}**.${miss.ask.length ? askText(miss.ask) : " Grazie!"}`, components: miss.components, allowed_mentions: { parse: [] } } });
  }
  const tm = /^dsp:team:(req|ent):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
  if (tm) {
    const team = String(it.data?.values?.[0] ?? "");
    if (!UUID.test(tm[2]) || !UUID.test(team)) return reply("Scelta non valida.");
    const { data: t } = await db.from("teams").select("name").eq("id", team).maybeSingle();
    if (!t) return reply("Scuderia non trovata.");
    let err: string | null = null;
    if (tm[1] === "req") {
      // solo chi ha fatto la richiesta, e finché lo staff non l'ha decisa
      const { data: rq } = await db.from("discord_link_requests").update({ typed_team_id: team, updated_at: new Date().toISOString() })
        .eq("id", tm[2]).eq("discord_user_id", uid).eq("status", "pending").select("id").maybeSingle();
      if (!rq) err = "La richiesta non è più in attesa: per la scuderia scrivi allo staff.";
    } else {
      const { data: drv } = await db.from("drivers").select("id").eq("discord_user_id", uid).maybeSingle();
      if (!drv) err = "Non risulti collegato a nessun pilota DSP.";
      else ({ data: err } = await db.rpc("discord_entry_set_team", { p_event: tm[2], p_driver: drv.id, p_team: team }));
      if (!err) later(refreshPost(db, tm[2]));
    }
    // il messaggio con l'elenco viene sostituito dalla conferma (solo il pilota lo vede); resta ciò che manca ancora
    const miss = err ? { components: [], ask: [] as string[] } : await missingPickers(db, tm[1] as "req" | "ent", tm[2], uid);
    return json(200, { type: 7, data: { content: err ?? `Scuderia indicata: **${safe(t.name)}**.${miss.ask.length ? askText(miss.ask) : " Grazie!"}`, components: miss.components, allowed_mentions: { parse: [] } } });
  }
  const m = /^dsp:(abs|off|out):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
  if (!m || !UUID.test(m[2])) return reply("Pulsante non valido.");
  const [, act, eventId] = m;

  const { data: drv } = await db.from("drivers").select("id, nickname").eq("discord_user_id", uid).maybeSingle();
  if (!drv) {
    if (act === "out") return reply("Non risulti collegato a nessun pilota DSP: non c'è nulla da annullare.");
    const { data: pending } = await db.from("discord_link_requests").select("id").eq("discord_user_id", uid).eq("status", "pending").or("pending_action.is.null,pending_action.neq.lmu").maybeSingle();
    if (pending) return reply("Hai già una richiesta in attesa: lo staff la conferma a breve, la tua prima scelta resta valida.");
    return json(200, whoModal(`${act}:${eventId}`));
  }

  let err: string | null = null, done = "";
  if (act === "abs") {
    ({ data: err } = await db.rpc("queue_mark_absent", { p_event: eventId, p_driver: drv.id, p_at: null, p_source: "discord" }));
    done = "Assenza registrata.";
  } else if (act === "off") {
    ({ data: err } = await db.rpc("queue_offer", { p_event: eventId, p_driver: drv.id, p_at: null, p_source: "discord" }));
    done = "Sei in elenco per sostituire.";
  } else {
    const { data: a } = await db.from("availability").select("id").eq("event_id", eventId).eq("driver_id", drv.id).maybeSingle();
    ({ data: err } = a
      ? await db.rpc("queue_cancel_absent", { p_event: eventId, p_driver: drv.id })
      : await db.rpc("queue_cancel_offer", { p_event: eventId, p_driver: drv.id }));
    done = a ? "Assenza annullata: sei uscito dalla fila." : "Non sei più in elenco per sostituire.";
  }
  if (err) return reply(String(err));
  const q = await queueOf(db, eventId).catch(() => [] as QueueRow[]);
  const me = q.find((x) => x.driver_id === drv.id);
  const where = me ? ` Sei ${me.pos}° ${me.kind === "absent" ? "tra gli assenti" : "tra chi può sostituire"}` +
    `${me.paired_nickname ? (me.kind === "absent" ? `, sostituito da ${safe(me.paired_nickname)}` : `, al posto di ${safe(me.paired_nickname)}`) : ""}.` : "";
  later(refreshPost(db, eventId));
  if (act !== "out") {
    const miss = await missingPickers(db, "ent", eventId, uid);
    if (miss.components.length) return reply(`${done}${where}${askText(miss.ask)}`, miss.components);
  }
  return reply(`${done}${where}`);
}

// ---------------------------------------------------------------- server
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
  try {
    // 1) Clic da Discord (firmato)
    const sig = req.headers.get("x-signature-ed25519");
    if (sig) {
      const ts = req.headers.get("x-signature-timestamp") ?? "";
      const raw = await req.text();
      if (!(await verifyDiscord(Deno.env.get("DISCORD_PUBLIC_KEY") ?? "", sig, ts, raw))) return new Response("firma non valida", { status: 401 });
      return await onInteraction(db, JSON.parse(raw));
    }
    // 2) Controllo periodico dal database
    const cron = req.headers.get("x-dsp-cron");
    if (cron) {
      const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
      if (!p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
      const cb = await req.json().catch(() => ({}));
      if (cb?.action === "server_structure") {
        try { return json(200, await serverStructure(db)); } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "ingresso_giro") {
        try {
          const { data: cfg } = await db.from("discord_ingresso_settings").select("mode, test_username, welcome_since").eq("id", 1).single();
          if (!cfg || cfg.mode === "spento") return json(200, { spento: true });
          const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
          const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
          const esito = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
          return json(200, await giro(discord, {
            // le righe chiuse servono per non richiamare chi ha già finito
            list: async () => { const r = await db.from("discord_ingressi").select("*").limit(5000); esito(r); return r.data ?? []; },
            save: async (r) => esito(r.joined_at ? await db.from("discord_ingressi").upsert(r) : await db.from("discord_ingressi").update(r).eq("user_id", r.user_id)),
            remove: async (id) => esito(await db.from("discord_ingressi").delete().eq("user_id", id)),
          }, g, cfg, Date.now(), {
            since: cfg.welcome_since,
            // solo i saluti dopo l'accensione, dal più recente
            list: async () => { const r = await db.from("discord_benvenuti").select("user_id").order("sent_at", { ascending: false }).limit(1000); esito(r); return (r.data ?? []).map((x) => x.user_id as string); },
            save: async (id) => esito(await db.from("discord_benvenuti").insert({ user_id: id })),
            remove: async (id) => esito(await db.from("discord_benvenuti").delete().eq("user_id", id)),
          }));
        } catch (e) { console.error("ingresso_giro", (e as Error).message); return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "ingresso") {
        try {
          const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
          const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
          return json(200, await ingressoStep(discord, g, String(cb.step ?? "stato"), PASSO1));
        } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "annuncio") {   // annuncio con immagine (annuncio.ts): si pubblica solo con apply, dopo l'ok del proprietario
        try {
          const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
          const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
          return json(200, await annuncio(discord, async (id, body) => {
            const r = await fetch(`${API}/channels/${id}/messages`, { method: "POST", headers: { Authorization: `Bot ${Deno.env.get("DISCORD_BOT_TOKEN")}` }, body });
            const out = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(`Discord ${r.status}${out?.message ? `: ${out.message}` : ""}`);
            return out;
          }, async (path) => {
            const r = await fetch(`https://raw.githubusercontent.com/melitofederico-design/DSP-Esport-Manager/main/docs/discord/${path}`);
            if (!r.ok) throw new Error(`immagine non trovata (${r.status})`);
            return new Blob([await r.arrayBuffer()], { type: "image/png" });
          }, g, cb));
        } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "assenze_prova") {   // la prossima settimana in un canale che vedono solo gli amministratori: senza tag, non registrata
        try {
          const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
          const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id), want = String(cb.channel ?? "");
          // deno-lint-ignore no-explicit-any
          const chs = ((await discord(`/guilds/${g}/channels`)) as any[]).filter((c) => c.type === 0 && c.name.endsWith(want)), ow = chs[0]?.permission_overwrites ?? [];
          const V = 1n << 10n;
          // deno-lint-ignore no-explicit-any
          if (!want || chs.length !== 1 || !ow.some((o: any) => o.id === g && BigInt(o.deny) & V) || ow.some((o: any) => o.type === 0 && BigInt(o.allow) & V)) return json(200, { error: "canale non trovato o visibile ad altri" });
          if (cb.remove) { await discord(`/channels/${chs[0].id}/messages/${String(cb.remove)}`, { method: "DELETE" }).catch((e) => { if (!/JSON|Unexpected/.test((e as Error).message)) throw e; }); return json(200, { tolto: true }); }
          const today = romeNow().slice(0, 10);
          const { data: next } = await db.from("events").select("starts_on").eq("kind", "race").eq("status", "scheduled").gte("starts_on", today).order("starts_on").limit(1).maybeSingle();
          if (!next) return json(200, { error: "nessuna gara in programma" });
          const w = mondayOf(next.starts_on);
          const { data: evs } = await db.from("events").select("id").eq("kind", "race").eq("status", "scheduled").gte("starts_on", w).lte("starts_on", addDays(w, 6));
          const msg = await discord(`/channels/${chs[0].id}/messages`, { method: "POST", body: JSON.stringify(buildWeekMessage(await weekItems(db, (evs ?? []).map((e: { id: string }) => e.id)), await texts(db))) });
          return json(200, { prova: msg.id, settimana: w, gare: evs?.length ?? 0 });
        } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "lmu") {
        try {
          const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
          const g = String((await discord(`/channels/${st?.channel_id}`)).guild_id);
          return json(200, await lmuStep(discord, lmuDb(db), g, String(cb.step ?? "stato"), Date.now()));
        } catch (e) { console.error("lmu", (e as Error).message); return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "roles_merge_plan") {
        const list = Array.isArray(cb.roles) ? cb.roles.map(String).slice(0, 10) : [];
        try { return json(200, await rolesMergePlan(db, list)); } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "roles_merge") {
        const list = Array.isArray(cb.roles) ? cb.roles.map(String).slice(0, 10) : [];
        try { return json(200, await rolesMerge(db, String(cb.step ?? "status"), list, String(cb.new_name ?? "").slice(0, 100))); } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "roles_overlap") {
        try { return json(200, await rolesOverlap(db, String(cb.keep ?? ""), String(cb.drop ?? ""), cb.apply === true)); } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      if (cb?.action === "members_match") {
        try { return json(200, await membersMatch(db, Number(cb.min) > 0 ? Math.max(0.5, Number(cb.min)) : 0.8)); } catch (e) { return json(200, { error: (e as Error).message }); }
      }
      return json(200, await tick(db));
    }
    // 3) Dall'app
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json(401, { error: "Non autenticato" });
    const can = async (a: string) => (await caller.rpc("has_permission", { p_module: "race_control", p_action: a })).data === true;
    const body = await req.json().catch(() => ({}));
    const eventId = String(body?.event_id ?? "");
    if (!UUID.test(eventId)) return json(400, { error: "Gara non valida" });
    if (body?.action === "refresh") {
      if (!(await can("view"))) return json(403, { error: "Permesso mancante" });
      const err = await refreshPost(db, eventId);
      return json(200, { ok: !err, error: err });
    }
    if (body?.action === "post") {
      if (!(await can("update"))) return json(403, { error: "Serve il permesso Race Control → Modifica" });
      const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
      if (!st?.channel_id) return json(400, { error: "Indica prima il canale Discord nelle impostazioni" });
      const { data: post } = await db.from("discord_race_posts").select("message_id").eq("event_id", eventId).maybeSingle();
      if (post?.message_id) {
        const err = await refreshPost(db, eventId);
        return json(200, { ok: !err, error: err, already: true });
      }
      // pubblica insieme le gare della stessa settimana non ancora pubblicate
      const { data: ev } = await db.from("events").select("starts_on").eq("id", eventId).maybeSingle();
      if (!ev) return json(404, { error: "Gara non trovata" });
      const { data: postedRows } = await db.from("discord_race_posts").select("event_id");
      const done = new Set<string>((postedRows ?? []).map((p: { event_id: string }) => p.event_id));
      const today = romeNow().slice(0, 10), w = mondayOf(ev.starts_on);
      const week = (await racesAround(db, ev.starts_on))
        .filter((r) => r.status === "scheduled" && r.starts_on >= today && mondayOf(r.starts_on) === w && !done.has(r.id)).map((r) => r.id);
      if (!week.includes(eventId)) week.push(eventId);
      return json(200, { ok: true, posted: await postWeek(db, st.channel_id, week) });
    }
    return json(400, { error: "Azione sconosciuta" });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
