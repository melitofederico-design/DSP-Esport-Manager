// Funzione server "registrazione": un pilota chiede l'accesso all'app.
// Crea l'account (senza accesso) e la richiesta che lo staff approva in "Anagrafica iscritti".
// Finché lo staff non approva, l'account non vede nulla.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PLATFORMS = ["PC", "PlayStation", "Xbox"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  try {
    const b = await req.json().catch(() => ({}));
    const email = String(b?.email ?? "").trim().toLowerCase();
    const password = String(b?.password ?? "");
    const nickname = String(b?.nickname ?? "").replace(/\s+/g, " ").trim();
    const platform = PLATFORMS.includes(String(b?.platform ?? "")) ? String(b.platform) : null;
    const message = String(b?.message ?? "").trim().slice(0, 500) || null;

    if (!EMAIL.test(email) || email.length > 200) return json(400, { error: "Email non valida." });
    // dominio riservato agli account con nome utente (vedi admin-users): non si usa per registrarsi
    if (email.endsWith("@utenti.dsp-esport.invalid")) return json(400, { error: "Email non valida." });
    if (password.length < 10) return json(400, { error: "La password deve avere almeno 10 caratteri." });
    if (nickname.length < 2 || nickname.length > 40) return json(400, { error: "Scrivi il tuo nickname (da 2 a 40 caratteri)." });

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false }, db: { schema: "dsp" },
    });

    // freno contro le registrazioni a raffica
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count } = await db.from("driver_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) >= 15) return json(429, { error: "Troppe richieste in questo momento: riprova tra qualche minuto." });

    const { data: created, error: cErr } = await db.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { display_name: nickname },
    });
    if (cErr || !created?.user) {
      const m = cErr?.message ?? "";
      if (/already|registered|exists/i.test(m)) return json(409, { error: "Esiste già un account con questa email: accedi, oppure usa \"Password dimenticata?\"." });
      return json(400, { error: "Registrazione non riuscita. Riprova più tardi." });
    }
    const uid = created.user.id;
    const { error: rErr } = await db.from("driver_requests").insert({ profile_id: uid, requested_nickname: nickname, platform, message });
    if (rErr) {
      await db.auth.admin.deleteUser(uid);   // niente account a metà
      return json(500, { error: "Registrazione non riuscita. Riprova più tardi." });
    }
    return json(200, { ok: true });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
