// Funzione server "aggiornamenti".
// - Dall'app (utente collegato): { action: "latest" } → ultima versione pubblicata + link temporaneo per scaricarla.
// - Da GitHub (header x-release-token = secret RELEASE_TOKEN):
//     { action: "upload", version }          → indirizzo temporaneo per caricare l'installer
//     { action: "publish", version, notes }  → la versione diventa disponibile per tutti
//     { action: "upload_android", version }  → come "upload", per il file APK di Android
//     { action: "publish_android", version } → l'APK entra nella versione (che deve già esistere)
//     { action: "android_key_get" }          → chiave di firma Android (conservata nello spazio privato; serve per firmare ogni APK con la stessa chiave)
//     { action: "android_key_put", keystore_b64, password } → salva la chiave la prima volta (non sovrascrive mai)
//     { action: "cleanup", keep? }           → cancella i file delle versioni vecchie (tiene le ultime "keep" pubblicate, 3 se non indicato)
// - Pubblico: GET ?apk=1 → porta al download dell'ultimo APK Android (link temporaneo generato al momento).
// L'installer sta in uno spazio privato di Supabase (bucket "aggiornamenti").
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-release-token",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const BUCKET = "aggiornamenti";
const VERSION = /^\d+\.\d+\.\d+$/;
const key = (v: string) => v.split(".").map(Number);
const newer = (a: string, b: string) => { const x = key(a), y = key(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

// Registro eventi di sistema (pagina "Salute del sistema"): solo esiti tecnici. Non blocca mai nulla.
// deno-lint-ignore no-explicit-any
async function logEvent(db: any, level: "info" | "warning" | "error", message: string) {
  try { await db.from("system_events").insert({ source: "aggiornamenti", level, message: message.slice(0, 500) }); } catch { /* ignora */ }
}

// confronto del codice senza far capire quanto è "vicino"
function sameToken(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  // link pubblico di download dell'APK (la prima installazione: l'app poi si aggiorna da sola)
  if (req.method === "GET" && new URL(req.url).searchParams.has("apk")) {
    const dbg = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
    const { data: rels } = await dbg.from("app_releases").select("version, android_path").eq("published", true).not("android_path", "is", null);
    const l = ((rels ?? []) as { version: string; android_path: string }[]).filter((r) => VERSION.test(r.version));
    if (!l.length) return json(404, { error: "Nessun APK pubblicato" });
    const top = l.reduce((a, b) => (newer(b.version, a.version) ? b : a));
    const { data } = await dbg.storage.from(BUCKET).createSignedUrl(top.android_path, 60 * 60, { download: `DSP-eSport-Manager_${top.version}.apk` });
    if (!data?.signedUrl) return json(500, { error: "Link non disponibile" });
    return new Response(null, { status: 302, headers: { ...cors, Location: data.signedUrl } });
  }
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "latest");

    // ---------------------------------------------------------- da GitHub
    const token = req.headers.get("x-release-token");
    if (token !== null) {
      const expected = Deno.env.get("RELEASE_TOKEN") ?? "";
      if (!expected) return json(503, { error: "RELEASE_TOKEN non impostato nei secrets della funzione" });
      if (!sameToken(token, expected)) return json(401, { error: "Codice di pubblicazione non valido" });
      // chiave di firma Android: nello spazio privato, mai nei log né nel repository
      const KEY_JKS = "_android-key/dsp.jks", KEY_PASS = "_android-key/pass.txt";
      if (action === "android_key_get") {
        const a = await db.storage.from(BUCKET).download(KEY_JKS);
        const b = await db.storage.from(BUCKET).download(KEY_PASS);
        if (a.error || b.error || !a.data || !b.data) return json(200, { exists: false });
        const bytes = new Uint8Array(await a.data.arrayBuffer());
        let bin = ""; bytes.forEach((c) => { bin += String.fromCharCode(c); });
        return json(200, { exists: true, keystore_b64: btoa(bin), password: (await b.data.text()).trim() });
      }
      if (action === "android_key_put") {
        const exists = await db.storage.from(BUCKET).download(KEY_JKS);
        if (!exists.error) return json(409, { error: "La chiave esiste già: non si sovrascrive" });
        const ks = Uint8Array.from(atob(String(body?.keystore_b64 ?? "")), (c) => c.charCodeAt(0));
        const pw = String(body?.password ?? "");
        if (ks.length < 500 || pw.length < 8) return json(400, { error: "Chiave non valida" });
        const u1 = await db.storage.from(BUCKET).upload(KEY_JKS, ks, { upsert: false, contentType: "application/octet-stream" });
        if (u1.error) return json(500, { error: u1.error.message });
        const u2 = await db.storage.from(BUCKET).upload(KEY_PASS, new TextEncoder().encode(pw), { upsert: false, contentType: "text/plain" });
        if (u2.error) return json(500, { error: u2.error.message });
        return json(200, { ok: true });
      }
      // spazio file: il piano gratuito ha 1 GB e ogni versione pesa ~60 MB. Le app scaricano solo l'ultima versione
      // (gli installer restano comunque nelle Release di GitHub). Si tengono le ultime pubblicate e quelle in preparazione.
      if (action === "cleanup") {
        const keep = Math.min(Math.max(Number(body?.keep ?? 3) || 3, 2), 20);
        const { data: rels, error: rErr } = await db.from("app_releases").select("version, published");
        if (rErr) return json(500, { error: rErr.message });
        const published = ((rels ?? []) as { version: string; published: boolean }[]).filter((r) => r.published && VERSION.test(r.version)).map((r) => r.version);
        if (published.length < keep) return json(200, { ok: true, removed: [] });
        const sorted = published.sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0));
        const kept = new Set(sorted.slice(0, keep));
        const oldest = sorted[keep - 1];
        const { data: dirs, error: lErr } = await db.storage.from(BUCKET).list("", { limit: 1000 });
        if (lErr) return json(500, { error: lErr.message });
        const removed: string[] = [];
        for (const d of (dirs ?? []) as { name: string }[]) {
          // solo cartelle di versione più vecchie di quelle tenute (mai "_android-key", mai versioni nuove in preparazione)
          if (!VERSION.test(d.name) || kept.has(d.name) || !newer(oldest, d.name)) continue;
          const { data: files } = await db.storage.from(BUCKET).list(d.name, { limit: 100 });
          const paths = ((files ?? []) as { name: string }[]).map((f) => `${d.name}/${f.name}`);
          if (!paths.length) continue;
          const { error } = await db.storage.from(BUCKET).remove(paths);
          if (error) { await logEvent(db, "error", `Pulizia delle versioni vecchie non riuscita su ${d.name}: ${error.message}`); return json(500, { error: error.message, removed }); }
          removed.push(d.name);
        }
        await logEvent(db, "info", removed.length ? `Pulizia: tolti i file delle versioni ${removed.join(", ")}; tenute ${[...kept].join(", ")}` : `Pulizia: niente da togliere; tenute ${[...kept].join(", ")}`);
        return json(200, { ok: true, kept: [...kept], removed });
      }

      const version = String(body?.version ?? "");
      if (!VERSION.test(version)) return json(400, { error: "Versione non valida" });
      const path = `${version}/DSP-eSport-Manager_${version}_x64-setup.exe`;

      const apk = `${version}/DSP-eSport-Manager_${version}.apk`;
      if (action === "upload_android") {
        const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(apk, { upsert: true });
        if (error) return json(500, { error: error.message });
        return json(200, { upload_url: data.signedUrl, path: apk });
      }
      if (action === "publish_android") {
        const { data: files } = await db.storage.from(BUCKET).list(version);
        const f = ((files ?? []) as { name: string; metadata: unknown }[]).find((x) => `${version}/${x.name}` === apk);
        if (!f) return json(400, { error: "APK non trovato: caricarlo prima" });
        const { data: rel } = await db.from("app_releases").select("version").eq("version", version).maybeSingle();
        if (!rel) return json(400, { error: "La versione non esiste ancora: pubblicare prima l'installer Windows" });
        const { error } = await db.from("app_releases").update({ android_path: apk, android_size_bytes: (f.metadata as { size?: number } | null)?.size ?? null }).eq("version", version);
        if (error) { await logEvent(db, "error", `Versione ${version}: APK Android non registrato (${error.message})`); return json(500, { error: error.message }); }
        await logEvent(db, "info", `Versione ${version}: APK Android pubblicato`);
        return json(200, { ok: true, version });
      }
      if (action === "upload") {
        const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: true });
        if (error) return json(500, { error: error.message });
        await db.from("app_releases").upsert({ version, storage_path: path, published: false });
        return json(200, { upload_url: data.signedUrl, path });
      }
      if (action === "publish") {
        const { data: files } = await db.storage.from(BUCKET).list(version);
        const f = ((files ?? []) as { name: string; metadata: unknown }[]).find((x) => `${version}/${x.name}` === path);
        if (!f) return json(400, { error: "Installer non trovato: caricarlo prima" });
        const notes = String(body?.notes ?? "").slice(0, 4000) || null;
        const { error } = await db.from("app_releases").upsert({
          version, storage_path: path, notes, size_bytes: (f.metadata as { size?: number } | null)?.size ?? null,
          published: true, published_at: new Date().toISOString(),
        });
        if (error) { await logEvent(db, "error", `Versione ${version}: pubblicazione per Windows non riuscita (${error.message})`); return json(500, { error: error.message }); }
        await logEvent(db, "info", `Versione ${version}: pubblicata per Windows`);
        return json(200, { ok: true, version });
      }
      return json(400, { error: "Azione sconosciuta" });
    }

    // ---------------------------------------------------------- dall'app
    const caller = createClient(url, anon, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json(401, { error: "Non autenticato" });
    const android = String(body?.platform ?? "") === "android";
    const { data: rows } = await caller.from("app_releases").select("version, notes, storage_path, size_bytes, published_at, android_path, android_size_bytes").eq("published", true);
    type Rel = { version: string; notes: string | null; storage_path: string; size_bytes: number | null; published_at: string | null; android_path: string | null; android_size_bytes: number | null };
    // su Android contano solo le versioni che hanno l'APK
    const list = ((rows ?? []) as Rel[]).filter((r) => VERSION.test(r.version) && (!android || !!r.android_path));
    if (!list.length) return json(200, { latest: null });
    const latest = list.reduce((a: Rel, b: Rel) => (newer(b.version, a.version) ? b : a));
    const current = String(body?.current ?? "");
    const available = VERSION.test(current) ? newer(latest.version, current) : true;
    let download: string | null = null;
    if (available) {
      const { data } = await db.storage.from(BUCKET).createSignedUrl(android ? latest.android_path! : latest.storage_path, 60 * 60);
      download = data?.signedUrl ?? null;
    }
    return json(200, { latest: { version: latest.version, notes: latest.notes, size_bytes: android ? latest.android_size_bytes : latest.size_bytes, published_at: latest.published_at }, available, download });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
