// Funzione server "discord-onboarding" (20/12/2026): SOLA LETTURA. Dice come è impostata l'accoglienza dei nuovi
// utenti del server Discord (Onboarding, schermata di benvenuto, verifica, canale regole). Non modifica niente.
// Si autentica da sola con il codice interno del database (x-dsp-cron), come le altre funzioni chiamate dal database.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const API = "https://discord.com/api/v10";
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function discord(path: string) {
  const token = Deno.env.get("DISCORD_BOT_TOKEN");
  if (!token) throw new Error("manca il secret DISCORD_BOT_TOKEN");
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bot ${token}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Discord ${r.status}${body?.message ? `: ${body.message}` : ""}`);
  return body;
}
// deno-lint-ignore no-explicit-any
const safe = async (path: string): Promise<any> => { try { return await discord(path); } catch (e) { return { errore: (e as Error).message }; } };

Deno.serve(async (req) => {
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "dsp" } });
    const cron = req.headers.get("x-dsp-cron") ?? "";
    const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).maybeSingle();
    if (!cron || !p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
    const { data: st } = await db.from("availability_settings").select("channel_id").eq("id", 1).single();
    if (!st?.channel_id) return json(200, { error: "manca il canale delle indisponibilità" });
    const g = (await discord(`/channels/${st.channel_id}`)).guild_id as string;
    const guild = await discord(`/guilds/${g}`);
    const chans = (await discord(`/guilds/${g}/channels`)) as { id: string; name: string }[];
    const roles = (await discord(`/guilds/${g}/roles`)) as { id: string; name: string }[];
    const cn = new Map(chans.map((c) => [c.id, c.name]));
    const rn = new Map(roles.map((r) => [r.id, r.name]));
    const ob = await safe(`/guilds/${g}/onboarding`);
    const welcome = await safe(`/guilds/${g}/welcome-screen`);
    // deno-lint-ignore no-explicit-any
    const prompts = (ob.prompts ?? []).map((q: any) => ({
      titolo: q.title, tipo: q.type === 1 ? "menu a tendina" : "scelta multipla", singola: q.single_select, obbligatoria: q.required, nel_onboarding: q.in_onboarding,
      // deno-lint-ignore no-explicit-any
      opzioni: (q.options ?? []).map((o: any) => ({
        titolo: o.title, descrizione: o.description || undefined,
        ruoli: (o.role_ids ?? []).map((r: string) => rn.get(r) ?? r),
        canali: (o.channel_ids ?? []).map((c: string) => cn.get(c) ?? c),
      })),
    }));
    return json(200, {
      server: {
        nome: guild.name, funzioni: guild.features, verifica: guild.verification_level, filtro_contenuti: guild.explicit_content_filter,
        notifiche_predefinite: guild.default_message_notifications,
        canale_regole: cn.get(guild.rules_channel_id) ?? null, canale_avvisi: cn.get(guild.public_updates_channel_id) ?? null,
        canale_benvenuto: cn.get(guild.system_channel_id) ?? null, flags_benvenuto: guild.system_channel_flags,
      },
      onboarding: ob.errore ? ob : {
        attivo: ob.enabled, modalita: ob.mode === 1 ? "avanzata" : "predefinita",
        canali_predefiniti: (ob.default_channel_ids ?? []).map((c: string) => cn.get(c) ?? c), domande: prompts,
      },
      schermata_benvenuto: welcome.errore ? welcome : {
        attiva: welcome.enabled, descrizione: welcome.description,
        // deno-lint-ignore no-explicit-any
        canali: (welcome.welcome_channels ?? []).map((w: any) => ({ canale: cn.get(w.channel_id) ?? w.channel_id, descrizione: w.description })),
      },
    });
  } catch (e) {
    return json(200, { error: e instanceof Error ? e.message : String(e) });
  }
});
