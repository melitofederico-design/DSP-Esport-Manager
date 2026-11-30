// Funzione server "auth-bridge": ritorno dall'accesso con Discord/Google e dal link "Password dimenticata?" dell'email.
// 1) Il browser, finito il login, arriva qui (GET /auth-bridge/<nonce>?code=...): il codice (monouso, utilizzabile solo da chi ha
//    iniziato l'accesso, grazie a PKCE) viene messo da parte.
// 2) L'app (POST {nonce}) lo ritira una sola volta. Il nonce è casuale e lungo; in tabella c'è solo il suo hash.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const NONCE = /^[A-Za-z0-9_-]{32,80}$/;
const text = (status: number, body: string) => new Response(body, { status, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8" } });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
    await db.from("oauth_bridge").delete().lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString());

    if (req.method === "GET") {
      const u = new URL(req.url);
      const nonce = u.pathname.split("/").filter(Boolean).pop() ?? "";
      if (!NONCE.test(nonce)) return text(400, "Indirizzo non valido.");
      const { count } = await db.from("oauth_bridge").select("nonce_hash", { count: "exact", head: true });
      if ((count ?? 0) > 500) return text(429, "Troppe richieste: riprova tra qualche minuto.");
      const code = u.searchParams.get("code");
      const err = u.searchParams.get("error_description") ?? u.searchParams.get("error");
      const ko = "Link non valido, scaduto o già usato.\n\nSe l'app DSP eSport Manager ti ha già chiesto la nuova password (o ti ha già fatto entrare), ignora questo messaggio. Altrimenti chiudi questa pagina e riprova dall'app.";
      if (!code && !err) return text(400, ko);
      const hash = await sha256(nonce);
      const { data: ex } = await db.from("oauth_bridge").select("code").eq("nonce_hash", hash).maybeSingle();
      // stesso link aperto due volte (es. l'antivirus della posta lo controlla prima di te): vale il primo passaggio
      if (!ex) await db.from("oauth_bridge").insert({ nonce_hash: hash, code: code ? code.slice(0, 500) : null, error: err ? err.slice(0, 300) : null });
      const ok = code || ex?.code;
      return text(200, ok
        ? "Fatto!\n\nTorna all'app DSP eSport Manager: sta già continuando da sola. Puoi chiudere questa pagina."
        : ko);
    }

    if (req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const nonce = String(b?.nonce ?? "");
      if (!NONCE.test(nonce)) return json(400, { error: "Richiesta non valida" });
      const hash = await sha256(nonce);
      const { data: row } = await db.from("oauth_bridge").select("code,error").eq("nonce_hash", hash).maybeSingle();
      if (!row) return json(200, { pending: true });
      await db.from("oauth_bridge").delete().eq("nonce_hash", hash);   // si ritira una sola volta
      return json(200, row.code ? { code: row.code } : { error: row.error ?? "Accesso non riuscito" });
    }
    return text(405, "Metodo non consentito");
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
