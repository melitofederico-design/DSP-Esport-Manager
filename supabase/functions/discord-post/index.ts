// Funzione server "discord-post": pubblica un messaggio (testo + immagine) in un canale Discord.
// L'indirizzo del canale (webhook) resta sul server e non arriva mai all'app.
// Può pubblicare solo chi ha il permesso "Esportazioni → Crea".
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_FILE = 8 * 1024 * 1024; // limite Discord per i webhook senza Nitro

// Gli errori di rete contengono l'indirizzo del webhook (che è segreto): si toglie prima di mostrarlo o salvarlo
const hideUrls = (t: string) => t.replace(/https?:\/\/\S+/g, "[indirizzo nascosto]");

// Registro eventi di sistema (pagina "Salute del sistema"): solo esiti tecnici (canale e codice), mai il testo.
async function logEvent(level: "warning" | "error", message: string) {
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
    await db.from("system_events").insert({ source: "discord-post", level, message: message.slice(0, 500) });
  } catch { /* ignora */ }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // 1) Chi chiama e con quali permessi (controllo fatto dal database)
    const caller = createClient(url, anon, {
      db: { schema: "dsp" },
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json(401, { error: "Non autenticato" });
    const { data: allowed } = await caller.rpc("has_permission", { p_module: "exports", p_action: "create" });
    if (allowed !== true) return json(403, { error: "Serve il permesso Esportazioni → Crea per pubblicare su Discord" });

    // 2) Contenuto
    const form = await req.formData();
    const channelId = String(form.get("channel_id") ?? "");
    const title = String(form.get("title") ?? "").slice(0, 200);
    const content = String(form.get("content") ?? "").slice(0, 1900);
    // una o più immagini (massimo 10 per messaggio, come Discord)
    const files = form.getAll("file").filter((f): f is File => f instanceof File).slice(0, 10);
    if (!channelId) return json(400, { error: "Canale mancante" });
    if (files.some((f) => f.size > MAX_FILE)) return json(400, { error: "Immagine troppo grande per Discord" });

    // 3) Indirizzo del canale (solo lato server)
    const admin = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });
    const { data: ch } = await admin.from("discord_channels").select("id, name, webhook_url, active").eq("id", channelId).single();
    if (!ch || !ch.active) return json(404, { error: "Canale non trovato o disattivato" });

    // 4) Invio a Discord (nessuna menzione @everyone / @here / ruoli)
    const out = new FormData();
    out.append("payload_json", JSON.stringify({
      username: "DSP eSport Manager",
      content,
      allowed_mentions: { parse: [] },
      ...(files.length ? { attachments: files.map((f, i) => ({ id: i, filename: f.name || `dsp_${i + 1}.png` })) } : {}),
    }));
    files.forEach((f, i) => out.append(`files[${i}]`, f, f.name || `dsp_${i + 1}.png`));
    const res = await fetch(`${ch.webhook_url}?wait=true`, { method: "POST", body: out });
    const ok = res.ok;
    const error = ok ? null : `Discord ha risposto ${res.status}: ${(await res.text()).slice(0, 300)}`;

    await admin.from("discord_posts").insert({ channel_id: ch.id, title, content, posted_by: user.id, ok, error });
    if (!ok) await logEvent("error", `Pubblicazione nel canale "${ch.name}" non riuscita: Discord ha risposto ${res.status}`);
    return ok ? json(200, { ok: true, channel: ch.name }) : json(502, { error });
  } catch (e) {
    const msg = hideUrls(e instanceof Error ? e.message : String(e));
    await logEvent("error", `Pubblicazione su Discord non riuscita: ${msg}`);
    return json(500, { error: msg });
  }
});
