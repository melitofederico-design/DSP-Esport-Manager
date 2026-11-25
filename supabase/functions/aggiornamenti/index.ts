// Funzione server "aggiornamenti".
// - Dall'app (utente collegato): { action: "latest" } → ultima versione pubblicata + link temporaneo per scaricarla.
// - Da GitHub (header x-release-token = secret RELEASE_TOKEN):
//     { action: "upload", version }          → indirizzo temporaneo per caricare l'installer
//     { action: "publish", version, notes }  → la versione diventa disponibile per tutti
//     { action: "upload_android", version }  → come "upload", per il file APK di Android
//     { action: "publish_android", version } → l'APK entra nella versione (che deve già esistere)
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

// confronto del codice senza far capire quanto è "vicino"
function sameToken(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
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
        if (error) return json(500, { error: error.message });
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
        if (error) return json(500, { error: error.message });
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
