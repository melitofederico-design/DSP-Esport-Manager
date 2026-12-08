// Funzione server "discord-bot": assenze e sostituti dal canale Discord (migrazione 0054).
// - Discord la chiama a ogni clic sui pulsanti del messaggio di una gara ("Interactions Endpoint URL"
//   dell'applicazione Discord). Ogni richiesta è firmata da Discord: si controlla la firma con la chiave
//   pubblica (secret DISCORD_PUBLIC_KEY) e si scarta tutto il resto.
// - Ogni 10 minuti dal database (x-dsp-cron): pubblica il messaggio delle gare in arrivo, lo aggiorna,
//   e lo chiude (senza pulsanti) dopo la gara.
// - Dall'app (utente collegato): "refresh" (riscrive il messaggio di una gara dopo una correzione dello
//   staff) e "post" (pubblica subito il messaggio di una gara).
// Il bot scrive con il token DISCORD_BOT_TOKEN (secret). Nei messaggi solo nickname e team.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildMessage, type EventInfo, type QueueRow, ROME, safe, similarity, verifyDiscord } from "./logic.ts";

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
  const { data: e } = await db.from("events").select("id, title, round_number, starts_on, start_time, category_id, kind").eq("id", id).maybeSingle();
  if (!e || e.kind !== "race") return null;
  const { data: c } = await db.from("categories").select("code").eq("id", e.category_id).maybeSingle();
  return { id: e.id, title: e.title, round_number: e.round_number, starts_on: e.starts_on, start_time: e.start_time, code: c?.code ?? "" };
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

// Riscrive il messaggio pubblicato di una gara (se c'è)
async function refreshPost(db: Db, eventId: string, close = false): Promise<string | null> {
  const { data: post } = await db.from("discord_race_posts").select("*").eq("event_id", eventId).maybeSingle();
  if (!post?.message_id) return null;
  const ev = await eventInfo(db, eventId);
  if (!ev) return null;
  try {
    const closed = close || post.closed;
    await discord(`/channels/${post.channel_id}/messages/${post.message_id}`, { method: "PATCH", body: JSON.stringify(buildMessage(ev, await queueOf(db, eventId), closed)) });
    await db.from("discord_race_posts").update({ refreshed_at: new Date().toISOString(), closed, last_error: null }).eq("event_id", eventId);
    return null;
  } catch (e) {
    const m = (e as Error).message;
    await db.from("discord_race_posts").update({ last_error: m }).eq("event_id", eventId);
    return m;
  }
}

async function postEvent(db: Db, channelId: string, eventId: string): Promise<string> {
  const ev = await eventInfo(db, eventId);
  if (!ev) throw new Error("gara non trovata");
  const msg = await discord(`/channels/${channelId}/messages`, { method: "POST", body: JSON.stringify(buildMessage(ev, await queueOf(db, eventId), false)) });
  await db.from("discord_race_posts").upsert({ event_id: eventId, channel_id: channelId, message_id: msg.id, posted_at: new Date().toISOString(), closed: false, last_error: null });
  return `${ev.code} R${ev.round_number ?? "?"}`;
}

// ---------------------------------------------------------------- controllo periodico
const romeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: ROME }).format(new Date());
const romeHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: ROME, hour: "2-digit", hour12: false }).format(new Date()));
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

async function tick(db: Db) {
  const { data: st } = await db.from("availability_settings").select("*").eq("id", 1).single();
  const out: string[] = [];
  if (!st?.enabled || !st.channel_id) {
    await db.from("availability_settings").update({ last_run_at: new Date().toISOString(), last_result: "spento (attivalo e indica il canale)" }).eq("id", 1);
    return { skipped: true };
  }
  const today = romeToday(), hour = romeHour();
  // gare da pubblicare: dal giorno (gara − anticipo) all'ora scelta, fino al giorno di gara
  const { data: events } = await db.from("events").select("id, starts_on").eq("kind", "race").eq("status", "scheduled")
    .gte("starts_on", today).lte("starts_on", addDays(today, st.days_before));
  const { data: posts } = await db.from("discord_race_posts").select("event_id");
  const posted = new Set((posts ?? []).map((p: { event_id: string }) => p.event_id));
  for (const e of events ?? []) {
    if (posted.has(e.id)) continue;
    const from = addDays(e.starts_on, -st.days_before);
    if (today < from || (today === from && hour < st.post_hour)) continue;
    try { out.push(`pubblicata ${await postEvent(db, st.channel_id, e.id)}`); } catch (err) { out.push(`errore: ${(err as Error).message}`); }
  }
  // messaggi aperti: aggiornati; dopo il giorno di gara chiusi (senza pulsanti)
  const { data: open } = await db.from("discord_race_posts").select("event_id").eq("closed", false);
  for (const p of open ?? []) {
    const { data: e } = await db.from("events").select("starts_on").eq("id", p.event_id).maybeSingle();
    const err = await refreshPost(db, p.event_id, !e || e.starts_on < today);
    if (err) out.push(`aggiornamento non riuscito: ${err}`);
  }
  await db.from("availability_settings").update({ last_run_at: new Date().toISOString(), last_result: out.join(" · ") || "nessuna novità" }).eq("id", 1);
  return { ok: true, out };
}

// ---------------------------------------------------------------- clic dei piloti
const reply = (content: string) => json(200, { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });
const later = (p: Promise<unknown>) => {
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p); else void p;
};

// deno-lint-ignore no-explicit-any
async function onInteraction(db: Db, it: any): Promise<Response> {
  if (it.type === 1) return json(200, { type: 1 });   // PING di verifica di Discord
  const user = it.member?.user ?? it.user;
  const uid = String(user?.id ?? "");
  if (!/^[0-9]{17,20}$/.test(uid)) return reply("Utente Discord non riconosciuto.");
  const name = String(it.member?.nick ?? user?.global_name ?? user?.username ?? "").slice(0, 60);

  // Modulo "Chi sei?" (prima volta)
  if (it.type === 5) {
    const m = /^dsp:who:(abs|off):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
    if (!m || !UUID.test(m[2])) return reply("Richiesta non valida.");
    const typed = String(it.data?.components?.[0]?.components?.[0]?.value ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (typed.length < 2) return reply("Scrivi il tuo nickname.");
    const { data: pending } = await db.from("discord_link_requests").select("id").eq("discord_user_id", uid).eq("status", "pending").maybeSingle();
    if (pending) return reply("Hai già una richiesta in attesa: lo staff la conferma a breve.");
    const guess = await guessDriver(db, typed);
    const { error } = await db.from("discord_link_requests").insert({
      discord_user_id: uid, discord_name: name || null, typed_nickname: typed, suggested_driver: guess,
      pending_event: m[2], pending_action: m[1] === "abs" ? "absent" : "offer",
    });
    if (error) return reply("Non è stato possibile registrare la richiesta, riprova tra poco.");
    return reply(`Grazie! È la prima volta: lo staff deve confermare che sei **${safe(typed)}**. ` +
      `La tua scelta (${m[1] === "abs" ? "assenza" : "disponibilità a sostituire"}) resta registrata con l'ora di adesso e comparirà in elenco appena confermata.`);
  }

  if (it.type !== 3) return reply("Azione non supportata.");
  const m = /^dsp:(abs|off|out):([0-9a-f-]{36})$/.exec(String(it.data?.custom_id ?? ""));
  if (!m || !UUID.test(m[2])) return reply("Pulsante non valido.");
  const [, act, eventId] = m;

  const { data: drv } = await db.from("drivers").select("id, nickname").eq("discord_user_id", uid).maybeSingle();
  if (!drv) {
    if (act === "out") return reply("Non risulti collegato a nessun pilota DSP: non c'è nulla da annullare.");
    const { data: pending } = await db.from("discord_link_requests").select("id").eq("discord_user_id", uid).eq("status", "pending").maybeSingle();
    if (pending) return reply("Hai già una richiesta in attesa: lo staff la conferma a breve, la tua prima scelta resta valida.");
    return json(200, {
      type: 9,
      data: {
        custom_id: `dsp:who:${act}:${eventId}`, title: "Chi sei? (solo la prima volta)",
        components: [{ type: 1, components: [{ type: 4, custom_id: "nick", label: "Il tuo nickname nel campionato DSP", style: 1, min_length: 2, max_length: 40, required: true }] }],
      },
    });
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
      return json(200, { ok: true, posted: await postEvent(db, st.channel_id, eventId) });
    }
    return json(400, { error: "Azione sconosciuta" });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
