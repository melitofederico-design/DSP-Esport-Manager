// Funzione server "iscrizioni-sync" (richiesta DSP del 19/12/2026): legge le risposte del modulo d'iscrizione
// (foglio Google, scaricato come CSV) e le passa a dsp.signups_import (migrazione 0079), che aggiorna l'anagrafica,
// aggiunge i piloti nuovi e l'elenco dello staff. Ogni risposta si importa una volta sola.
// Chi la chiama: il database ogni 15 minuti (x-dsp-cron) o un amministratore dall'app ("Importa adesso").
// L'id del foglio sta in dsp.signup_settings, non nel codice (il repository è pubblico).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseCsv, toRows } from "./csv.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
  // deno-lint-ignore no-explicit-any
  const db: any = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
  try {
    const cron = req.headers.get("x-dsp-cron");
    let manual = false;
    if (cron) {
      const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
      if (!p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
    } else {
      const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
      const { data: { user } } = await caller.auth.getUser();
      if (!user) return json(401, { error: "Non autenticato" });
      const { data: admin } = await caller.rpc("is_admin");
      if (admin !== true) return json(403, { error: "Solo gli amministratori" });
      manual = true;
    }
    const { data: st } = await db.from("signup_settings").select("*").eq("id", 1).single();
    if (!st?.enabled && !manual) return json(200, { skipped: "spento" });
    if (!st?.sheet_id) return json(400, { error: "Manca il foglio delle iscrizioni nelle impostazioni" });
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(st.sheet_id)}/export?format=csv`);
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("csv")) {
      const msg = `foglio non leggibile (${r.status}): deve essere condiviso "chiunque abbia il link può visualizzare"`;
      await db.from("signup_settings").update({ last_run_at: new Date().toISOString(), last_result: msg }).eq("id", 1);
      return json(200, { error: msg });
    }
    const rows = toRows(parseCsv(await r.text()));
    const { data, error } = await db.rpc("signups_import", { p_season: st.season_id, p_rows: rows });
    const result = error ? `errore: ${error.message}` : `${rows.length} risposte: ${data.nuovi} piloti nuovi, ${data.aggiornati} aggiornati, ${data.da_verificare} da verificare, ${data.staff} staff, ${data.gia_importate} già importate`;
    await db.from("signup_settings").update({ last_run_at: new Date().toISOString(), last_result: result }).eq("id", 1);
    return json(200, error ? { error: error.message } : { ok: true, ...data });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
