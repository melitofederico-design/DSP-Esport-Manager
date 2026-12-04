// Funzione server "twitch" (DSP Live TV).
// - "tick": chiamata dal database ogni 2 minuti (con il codice interno x-dsp-cron):
//   stato della diretta, avviso su Discord, video registrato nel calendario, titolo e gioco automatici.
// - azioni dall'app (utente collegato): refresh, set_title, search_games, set_game, device_start, device_poll, disconnect.
// Le chiavi di Twitch (TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET) sono "secrets" della funzione:
// non arrivano mai all'app.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SCOPES = "channel:manage:broadcast";
const CLIENT_ID = Deno.env.get("TWITCH_CLIENT_ID") ?? "";
const CLIENT_SECRET = Deno.env.get("TWITCH_CLIENT_SECRET") ?? "";

type Db = SupabaseClient;
type Settings = {
  channel_login: string | null; auto_live: boolean; auto_vod: boolean; auto_title: boolean;
  live_message: string; title_template: string; title_minutes_before: number; connected_login: string | null;
};

class Fail extends Error {}

// ---------------------------------------------------------------- token
async function appToken(db: Db): Promise<string> {
  const { data: p } = await db.from("twitch_private").select("app_token, app_token_expires").eq("id", 1).single();
  if (p?.app_token && p.app_token_expires && new Date(p.app_token_expires).getTime() > Date.now() + 60_000) return p.app_token;
  const r = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "client_credentials" }),
  });
  if (!r.ok) throw new Fail(`Twitch non accetta le chiavi dell'applicazione (${r.status}). Controllate TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET.`);
  const t = await r.json();
  await db.from("twitch_private").update({ app_token: t.access_token, app_token_expires: new Date(Date.now() + t.expires_in * 1000).toISOString() }).eq("id", 1);
  return t.access_token;
}

async function userToken(db: Db): Promise<string> {
  const { data: p } = await db.from("twitch_private").select("user_access_token, user_refresh_token, user_token_expires").eq("id", 1).single();
  if (!p?.user_refresh_token) throw new Fail("Nessun account Twitch collegato per cambiare il titolo.");
  if (p.user_access_token && p.user_token_expires && new Date(p.user_token_expires).getTime() > Date.now() + 60_000) return p.user_access_token;
  const r = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: p.user_refresh_token, client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
  });
  if (!r.ok) {
    await db.from("twitch_private").update({ user_access_token: null, user_refresh_token: null, user_token_expires: null }).eq("id", 1);
    await db.from("twitch_settings").update({ connected_login: null, connected_at: null }).eq("id", 1);
    throw new Fail("Il collegamento all'account Twitch è scaduto: un amministratore deve ricollegarlo.");
  }
  const t = await r.json();
  await db.from("twitch_private").update({
    user_access_token: t.access_token, user_refresh_token: t.refresh_token,
    user_token_expires: new Date(Date.now() + t.expires_in * 1000).toISOString(),
  }).eq("id", 1);
  return t.access_token;
}

async function helix(path: string, token: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.twitch.tv/helix/${path}`, {
    ...init,
    headers: { "Client-Id": CLIENT_ID, Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  if (r.status === 204) return null;
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fail(`Twitch ha risposto ${r.status}: ${body?.message ?? ""}`);
  return body;
}

async function broadcasterId(login: string, token: string): Promise<string> {
  const u = await helix(`users?login=${encodeURIComponent(login)}`, token);
  const id = u?.data?.[0]?.id;
  if (!id) throw new Fail(`Canale Twitch "${login}" non trovato.`);
  return id;
}

// ---------------------------------------------------------------- Discord
async function postLive(db: Db, s: Settings, stream: { title: string; game_name: string }) {
  const { data: chans } = await db.from("discord_channels").select("id, webhook_url").eq("active", true).contains("topics", ["live"]);
  const link = `https://www.twitch.tv/${s.channel_login}`;
  const content = s.live_message.replaceAll("{titolo}", stream.title ?? "").replaceAll("{gioco}", stream.game_name ?? "").replaceAll("{link}", link).slice(0, 1900);
  for (const c of chans ?? []) {
    const r = await fetch(`${c.webhook_url}?wait=true`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "DSP Live TV", content, allowed_mentions: { parse: [] } }),
    });
    await db.from("discord_posts").insert({ channel_id: c.id, title: "Diretta Twitch", content, posted_by: null, ok: r.ok, error: r.ok ? null : `Discord ha risposto ${r.status}` });
  }
}

// ---------------------------------------------------------------- titolo
const fill = (tpl: string, e: Record<string, unknown>) =>
  tpl.replaceAll("{campionato}", String(e.campionato ?? "")).replaceAll("{categoria}", String(e.categoria ?? ""))
     .replaceAll("{nome_categoria}", String(e.nome_categoria ?? "")).replaceAll("{round}", String(e.round_number ?? ""))
     .replaceAll("{gp}", String(e.gp ?? "")).replaceAll("{circuito}", String(e.circuito ?? ""))
     .replaceAll("{data}", e.starts_on ? String(e.starts_on).split("-").reverse().join("/") : "")
     .replace(/\s+/g, " ").trim().slice(0, 140);

// Titolo e/o gioco (categoria Twitch) della diretta
async function setChannel(db: Db, info: { title?: string; game_id?: string | null }) {
  const body: Record<string, string> = {};
  if (info.title) body.title = info.title;
  if (info.game_id) body.game_id = info.game_id;
  if (!Object.keys(body).length) return;
  const token = await userToken(db);
  const { data: p } = await db.from("twitch_private").select("broadcaster_id").eq("id", 1).single();
  if (!p?.broadcaster_id) throw new Fail("Canale non ancora riconosciuto: ricollegate l'account Twitch.");
  await helix(`channels?broadcaster_id=${p.broadcaster_id}`, token, { method: "PATCH", body: JSON.stringify(body) });
}

// Gioco dell'app di una gara (evento → stagione → campionato → gioco) con la sua categoria Twitch
async function gameOfEvent(db: Db, eventId: string): Promise<{ id: string; name: string } | null> {
  const { data: ev } = await db.from("events").select("season_id").eq("id", eventId).maybeSingle();
  if (!ev?.season_id) return null;
  const { data: se } = await db.from("seasons").select("championship_id").eq("id", ev.season_id).maybeSingle();
  if (!se?.championship_id) return null;
  const { data: ch } = await db.from("championships").select("game_id").eq("id", se.championship_id).maybeSingle();
  if (!ch?.game_id) return null;
  const { data: g } = await db.from("games").select("twitch_game_id, twitch_game_name").eq("id", ch.game_id).maybeSingle();
  return g?.twitch_game_id ? { id: String(g.twitch_game_id), name: String(g.twitch_game_name ?? "") } : null;
}

// ---------------------------------------------------------------- controllo periodico
async function tick(db: Db) {
  const { data: s } = await db.from("twitch_settings").select("*").eq("id", 1).single<Settings>();
  if (!s?.channel_login) return { skipped: "canale non impostato" };
  if (!CLIENT_ID || !CLIENT_SECRET) {
    await db.from("twitch_status").update({ checked_at: new Date().toISOString(), last_error: "Mancano le chiavi Twitch nei secrets della funzione." }).eq("id", 1);
    return { skipped: "chiavi mancanti" };
  }
  const errors: string[] = [];
  const token = await appToken(db);
  const { data: before } = await db.from("twitch_status").select("*").eq("id", 1).single();
  const st = await helix(`streams?user_login=${encodeURIComponent(s.channel_login)}`, token);
  const live = st?.data?.[0] ?? null;

  await db.from("twitch_status").update({
    is_live: !!live, title: live?.title ?? before?.title ?? null, game: live?.game_name ?? null,
    viewers: live?.viewer_count ?? null, started_at: live?.started_at ?? null, stream_id: live?.id ?? before?.stream_id ?? null,
    checked_at: new Date().toISOString(),
  }).eq("id", 1);

  // 1) avviso su Discord, una sola volta per diretta
  if (live && s.auto_live) {
    const { data: claimed } = await db.from("twitch_status").update({ last_notified_stream_id: live.id })
      .eq("id", 1).or(`last_notified_stream_id.is.null,last_notified_stream_id.neq.${live.id}`).select("id");
    if (claimed?.length) await postLive(db, s, live).catch((e) => errors.push(`Discord: ${e.message}`));
  }

  // 2) a diretta finita: video registrato nel calendario
  const lastStream = live?.id ?? before?.stream_id;
  if (!live && s.auto_vod && lastStream && before?.last_vod_stream_id !== lastStream) {
    try {
      const uid = await broadcasterId(s.channel_login, token);
      const v = await helix(`videos?user_id=${uid}&type=archive&first=5`, token);
      const video = (v?.data ?? []).find((x: { stream_id: string }) => x.stream_id === lastStream);
      if (video) {
        await db.rpc("twitch_attach_vod", { p_started: video.created_at, p_url: video.url });
        await db.from("twitch_status").update({ last_vod_stream_id: lastStream }).eq("id", 1);
      } else if (before?.started_at && Date.now() - new Date(before.started_at).getTime() > 12 * 3600_000) {
        // dopo 12 ore smette di cercare
        await db.from("twitch_status").update({ last_vod_stream_id: lastStream }).eq("id", 1);
        errors.push("Video della diretta non trovato: su Twitch dev'essere attivo \"Salva le trasmissioni passate\".");
      }
    } catch (e) { errors.push(`Video: ${(e as Error).message}`); }
  }

  // 3) titolo automatico prima della gara
  if (s.auto_title && s.connected_login) {
    try {
      const { data: c } = await db.rpc("twitch_title_candidate");
      const ev = (c ?? [])[0];
      if (ev) {
        // insieme al titolo anche il gioco della diretta, se il gioco dell'app ha la sua categoria Twitch
        const game = await gameOfEvent(db, ev.event_id).catch(() => null);
        await setChannel(db, { title: fill(s.title_template, ev), game_id: game?.id });
        await db.from("events").update({ twitch_title_set_at: new Date().toISOString() }).eq("id", ev.event_id);
      }
    } catch (e) { errors.push(`Titolo: ${(e as Error).message}`); }
  }

  await db.from("twitch_status").update({ last_error: errors.length ? errors.join(" · ") : null }).eq("id", 1);
  return { live: !!live, errors };
}

// ---------------------------------------------------------------- server
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");

    // Chiamata automatica dal database
    const cron = req.headers.get("x-dsp-cron");
    if (cron) {
      const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
      if (!p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
      return json(200, await tick(db));
    }

    // Chiamate dall'app: utente collegato e permessi verificati dal database
    const caller = createClient(url, anon, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json(401, { error: "Non autenticato" });
    const can = async (module: string, act: string) => (await caller.rpc("has_permission", { p_module: module, p_action: act })).data === true;
    const isAdmin = (await caller.rpc("is_admin")).data === true;
    if (!CLIENT_ID || !CLIENT_SECRET) return json(400, { error: "Mancano le chiavi Twitch: vanno inserite nei secrets della funzione su Supabase." });

    if (action === "refresh") {
      if (!(await can("calendar", "view"))) return json(403, { error: "Permesso mancante" });
      return json(200, await tick(db));
    }
    if (action === "set_title") {
      if (!(await can("calendar", "update"))) return json(403, { error: "Serve il permesso Calendario → Modifica" });
      const title = String(body?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      if (!title) return json(400, { error: "Titolo vuoto" });
      const game = body?.event_id ? await gameOfEvent(db, String(body.event_id)).catch(() => null) : null;
      await setChannel(db, { title, game_id: game?.id });
      if (body?.event_id) await db.from("events").update({ twitch_title_set_at: new Date().toISOString() }).eq("id", body.event_id);
      return json(200, { ok: true, title, game: game?.name ?? null });
    }
    // Ricerca delle categorie (giochi) di Twitch per nome
    if (action === "search_games") {
      if (!(await can("calendar", "view"))) return json(403, { error: "Permesso mancante" });
      const q = String(body?.query ?? "").trim().slice(0, 60);
      if (q.length < 2) return json(200, { games: [] });
      const r = await helix(`search/categories?query=${encodeURIComponent(q)}&first=10`, await appToken(db));
      return json(200, { games: (r?.data ?? []).map((g: { id: string; name: string }) => ({ id: g.id, name: g.name })) });
    }
    // Cambia subito il gioco della diretta
    if (action === "set_game") {
      if (!(await can("calendar", "update"))) return json(403, { error: "Serve il permesso Calendario → Modifica" });
      const id = String(body?.game_id ?? "").trim();
      if (!/^\d{1,20}$/.test(id)) return json(400, { error: "Gioco non valido" });
      await setChannel(db, { game_id: id });
      return json(200, { ok: true });
    }
    if (!isAdmin) return json(403, { error: "Solo gli amministratori" });

    if (action === "device_start") {
      const r = await fetch("https://id.twitch.tv/oauth2/device", { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, scopes: SCOPES }) });
      const t = await r.json();
      if (!r.ok) return json(502, { error: `Twitch ha risposto ${r.status}: ${t?.message ?? ""}` });
      await db.from("twitch_private").update({ device_code: t.device_code, device_expires: new Date(Date.now() + t.expires_in * 1000).toISOString() }).eq("id", 1);
      return json(200, { user_code: t.user_code, verification_uri: t.verification_uri, interval: t.interval ?? 5, expires_in: t.expires_in });
    }
    if (action === "device_poll") {
      const { data: p } = await db.from("twitch_private").select("device_code, device_expires").eq("id", 1).single();
      if (!p?.device_code || new Date(p.device_expires).getTime() < Date.now()) return json(200, { status: "expired" });
      const r = await fetch("https://id.twitch.tv/oauth2/token", {
        method: "POST",
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, scopes: SCOPES, device_code: p.device_code, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }),
      });
      const t = await r.json();
      if (!r.ok) {
        const m = String(t?.message ?? "");
        if (/pending/i.test(m)) return json(200, { status: "pending" });
        if (/slow_down/i.test(m)) return json(200, { status: "pending" });
        return json(200, { status: "error", error: m || `Twitch ha risposto ${r.status}` });
      }
      // Chi ha autorizzato? Deve essere l'account del canale (Twitch lo richiede per cambiare il titolo)
      const me = await helix("users", t.access_token);
      const who = me?.data?.[0];
      const { data: s } = await db.from("twitch_settings").select("channel_login").eq("id", 1).single();
      if (s?.channel_login && who?.login?.toLowerCase() !== s.channel_login.toLowerCase())
        return json(200, { status: "error", error: `Hai autorizzato l'account "${who?.login}", ma il canale è "${s.channel_login}": serve l'account del canale.` });
      await db.from("twitch_private").update({
        broadcaster_id: who?.id, user_access_token: t.access_token, user_refresh_token: t.refresh_token,
        user_token_expires: new Date(Date.now() + t.expires_in * 1000).toISOString(), device_code: null, device_expires: null,
      }).eq("id", 1);
      await db.from("twitch_settings").update({ connected_login: who?.login ?? null, connected_at: new Date().toISOString(), ...(s?.channel_login ? {} : { channel_login: who?.login }) }).eq("id", 1);
      return json(200, { status: "ok", login: who?.login });
    }
    if (action === "disconnect") {
      const { data: p } = await db.from("twitch_private").select("user_access_token").eq("id", 1).single();
      if (p?.user_access_token) await fetch("https://id.twitch.tv/oauth2/revoke", { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, token: p.user_access_token }) }).catch(() => undefined);
      await db.from("twitch_private").update({ user_access_token: null, user_refresh_token: null, user_token_expires: null }).eq("id", 1);
      await db.from("twitch_settings").update({ connected_login: null, connected_at: null }).eq("id", 1);
      return json(200, { ok: true });
    }
    return json(400, { error: "Azione sconosciuta" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json(e instanceof Fail ? 400 : 500, { error: msg });
  }
});
