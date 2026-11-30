// Funzione server "admin-users": unico punto in cui si usa la chiave segreta (service role).
// Verifica SEMPRE che chi chiama sia un amministratore attivo, poi esegue l'operazione.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Stesso elenco del vincolo permissions_module_check (migrazione 0032). Prima del 30/11/2026 mancavano
// "endurance" (Le Mans Ultimate) e "announcements" (Comunicati): quei permessi venivano scartati in silenzio.
const MODULES = ["championships","categories","drivers","teams","calendar","results","standings",
  "race_control","penalties","appeals","licenses","regulations","exports","audit","endurance","announcements"];

// Account senza email (richiesta DSP 30/11/2026, per i giudici): nome utente + indirizzo che non può esistere
// (dominio ".invalid", riservato). Stessa regola di src/lib/username.ts nell'app: tenerle uguali.
const USERNAME_DOMAIN = "utenti.dsp-esport.invalid";
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ACTIONS = ["view","create","update","delete","approve"];

function cleanPerms(input: unknown): { module: string; action: string }[] {
  if (!Array.isArray(input)) return [];
  return input.filter((p) => p && MODULES.includes(p.module) && ACTIONS.includes(p.action))
              .map((p) => ({ module: p.module, action: p.action }));
}

// Giudici per categoria (23/11/2026): un array di id di categoria validi (stringhe non vuote).
// L'esistenza/appartenenza effettiva viene comunque verificata dal vincolo di chiave esterna
// nella tabella dsp.judge_categories: qui si filtra solo la forma dell'input.
function cleanCategoryIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((x) => typeof x === "string" && x.trim()).map((x) => String(x)))];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // 1) Chi sta chiamando?
    const caller = createClient(url, anon, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json(401, { error: "Non autenticato" });

    // 2) È un amministratore attivo?
    const admin = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });
    const { data: me } = await admin.from("profiles").select("role,active").eq("id", user.id).single();
    if (!me || me.role !== "admin" || !me.active) return json(403, { error: "Solo gli amministratori possono eseguire questa operazione" });

    const body = await req.json();
    const actor = user.id;
    const reason: string | null = typeof body.reason === "string" ? body.reason : null;

    switch (body.action) {
      case "create_user": {
        let email = String(body.email ?? "").trim().toLowerCase();
        if (email && !email.includes("@")) email = `${email}@${USERNAME_DOMAIN}`;   // nome utente
        const password = String(body.password ?? "");
        const role = body.role === "admin" ? "admin" : "guest";
        const isUsername = email.endsWith("@" + USERNAME_DOMAIN);
        const username = isUsername ? email.slice(0, -(USERNAME_DOMAIN.length + 1)) : null;
        const name = String(body.display_name ?? "").trim() || username || "";
        if (!email || password.length < 10) return json(400, { error: "Email o nome utente obbligatori e password di almeno 10 caratteri" });
        if (isUsername ? !USERNAME_RE.test(username!) : !EMAIL_RE.test(email)) {
          return json(400, { error: isUsername ? "Nome utente non valido: da 3 a 30 caratteri tra lettere minuscole, numeri, punto, trattino e trattino basso." : "Email non valida" });
        }

        const { data: created, error: cErr } = await admin.auth.admin.createUser({
          email, password, email_confirm: true, user_metadata: { display_name: name, ...(username ? { username } : {}) },
        });
        if (cErr && /already|registered|exists/i.test(cErr.message)) {
          return json(400, { error: isUsername ? `Il nome utente "${username}" è già usato` : "Esiste già un account con questa email" });
        }
        if (cErr || !created.user) return json(400, { error: cErr?.message ?? "Creazione utente non riuscita" });
        const id = created.user.id;

        const { error: pErr } = await admin.rpc("admin_apply_profile", {
          p_actor: actor, p_target: id, p_role: role, p_active: true,
          p_display_name: name, p_must_change: true, p_reason: reason ?? "Creazione utente",
        });
        if (pErr) {                       // es. limite di 5 admin: annulla la creazione
          await admin.auth.admin.deleteUser(id);
          return json(400, { error: pErr.message });
        }
        if (role === "guest") {
          const { error: permErr } = await admin.rpc("admin_set_permissions", {
            p_actor: actor, p_target: id, p_perms: cleanPerms(body.permissions), p_reason: reason ?? "Creazione utente",
          });
          if (permErr) return json(400, { error: permErr.message });
          const { error: catErr } = await admin.rpc("admin_set_judge_categories", {
            p_actor: actor, p_target: id, p_categories: cleanCategoryIds(body.judge_categories), p_reason: reason ?? "Creazione utente",
          });
          if (catErr) return json(400, { error: catErr.message });
        }
        return json(200, { ok: true, id });
      }

      case "set_permissions": {
        const { error } = await admin.rpc("admin_set_permissions", {
          p_actor: actor, p_target: body.user_id, p_perms: cleanPerms(body.permissions), p_reason: reason,
        });
        if (error) return json(400, { error: error.message });
        return json(200, { ok: true });
      }

      // Giudici per categoria (23/11/2026): limita (o, con lista vuota, rimuove la limitazione
      // da) un account a una o più categorie per Race Control/Penalità. Vedi dsp.category_allowed
      // (migrazione 0027) e il controllo equivalente nella funzione race-control-ai.
      case "set_judge_categories": {
        const { error } = await admin.rpc("admin_set_judge_categories", {
          p_actor: actor, p_target: body.user_id, p_categories: cleanCategoryIds(body.judge_categories), p_reason: reason,
        });
        if (error) return json(400, { error: error.message });
        return json(200, { ok: true });
      }

      case "update_profile": {
        const { error } = await admin.rpc("admin_apply_profile", {
          p_actor: actor, p_target: body.user_id,
          p_role: body.role === "admin" || body.role === "guest" ? body.role : null,
          p_active: typeof body.active === "boolean" ? body.active : null,
          p_display_name: typeof body.display_name === "string" ? body.display_name : null,
          p_must_change: null, p_reason: reason,
        });
        if (error) return json(400, { error: error.message });
        if (typeof body.active === "boolean") {   // un utente disattivato non può nemmeno rientrare
          await admin.auth.admin.updateUserById(body.user_id, { ban_duration: body.active ? "none" : "876000h" });
        }
        return json(200, { ok: true });
      }

      case "reset_password": {
        const password = String(body.password ?? "");
        if (password.length < 10) return json(400, { error: "Password di almeno 10 caratteri" });
        const { error } = await admin.auth.admin.updateUserById(body.user_id, { password });
        if (error) return json(400, { error: error.message });
        await admin.rpc("admin_apply_profile", {
          p_actor: actor, p_target: body.user_id, p_role: null, p_active: null,
          p_display_name: null, p_must_change: true, p_reason: reason ?? "Reset password",
        });
        await admin.rpc("admin_log", { p_actor: actor, p_module: "users", p_operation: "RESET_PASSWORD",
          p_row_id: body.user_id, p_reason: reason });
        return json(200, { ok: true });
      }

      case "delete_user": {
        if (body.user_id === actor) return json(400, { error: "Non puoi eliminare il tuo stesso account" });
        await admin.rpc("admin_log", { p_actor: actor, p_module: "users", p_operation: "DELETE_USER",
          p_row_id: body.user_id, p_reason: reason });
        const { error } = await admin.auth.admin.deleteUser(body.user_id);
        if (error) return json(400, { error: error.message });
        return json(200, { ok: true });
      }

      default:
        return json(400, { error: "Azione sconosciuta" });
    }
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : "Errore interno" });
  }
});
