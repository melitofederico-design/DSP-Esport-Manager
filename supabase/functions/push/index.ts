// Funzione server "push": manda le notifiche push ai telefoni Android degli amministratori (Firebase Cloud Messaging).
// Richiesta del proprietario (10/12/2026): quando arriva una richiesta da accettare (nuovo pilota su Discord,
// nuova registrazione dall'area pilota) gli amministratori ricevono una notifica anche ad app chiusa.
//
// Chi la chiama: solo il database (trigger e controllo ogni 10 minuti, migrazione 0066), con il codice interno
// x-dsp-cron (lo stesso delle altre funzioni). Per questo verify_jwt è false: si autentica da sola.
// Cosa fa: prende le notifiche in coda (dsp.push_outbox), trova i telefoni dei destinatari (dsp.push_devices)
// e le invia con l'API HTTP v1 di Firebase. I telefoni che Firebase non riconosce più vengono tolti.
// Chiave: secret FCM_SERVICE_ACCOUNT (il file JSON dell'account di servizio Firebase). Senza, le notifiche
// restano in coda con l'errore annotato e vengono riprese quando la chiave c'è.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

type Account = { project_id: string; client_email: string; private_key: string };
type Outbox = { id: string; kind: string; title: string; body: string; audience: string; page: string | null; attempts: number };

const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

// Token di accesso Google dall'account di servizio (JWT firmato RS256)
async function accessToken(acc: Account): Promise<string> {
  const pem = acc.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: acc.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const sig = b64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${claim}`)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${sig}` }),
  });
  if (!res.ok) throw new Error(`accesso Google ${res.status}`);
  return String((await res.json()).access_token);
}

Deno.serve(async (req) => {
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
    const cron = req.headers.get("x-dsp-cron");
    const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
    if (!cron || !p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });

    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: queue } = await db.from("push_outbox").select("id, kind, title, body, audience, page, attempts")
      .is("sent_at", null).lt("attempts", 5).gte("created_at", since).order("created_at").limit(20);
    const items = (queue ?? []) as Outbox[];
    if (!items.length) return json(200, { ok: true, sent: 0 });

    const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
    let acc: Account | null = null;
    try { acc = raw ? JSON.parse(raw) as Account : null; } catch { acc = null; }
    if (!acc?.project_id || !acc.client_email || !acc.private_key) {
      for (const it of items) await db.from("push_outbox").update({ attempts: it.attempts + 1, result: "manca la chiave Firebase (secret FCM_SERVICE_ACCOUNT)" }).eq("id", it.id);
      return json(200, { ok: false, error: "FCM_SERVICE_ACCOUNT mancante" });
    }
    const token = await accessToken(acc);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${acc.project_id}/messages:send`;
    let total = 0;

    for (const it of items) {
      // la notifica la prende una chiamata sola (due chiamate insieme non la mandano due volte)
      const { data: claimed } = await db.from("push_outbox").update({ attempts: it.attempts + 1 })
        .eq("id", it.id).eq("attempts", it.attempts).is("sent_at", null).select("id");
      if (!claimed?.length) continue;
      const { data: users } = await db.rpc("push_recipients", { p_audience: it.audience, p_kind: it.kind });  // salta chi l'ha spenta (0067)
      const ids = ((users ?? []) as unknown[]).map((u) => (typeof u === "string" ? u : Object.values(u as object)[0])) as string[];
      const { data: devs } = ids.length ? await db.from("push_devices").select("id, token").in("user_id", ids) : { data: [] };
      let ok = 0, gone = 0;
      const errors: string[] = [];
      for (const d of (devs ?? []) as { id: string; token: string }[]) {
        const res = await fetch(endpoint, {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({ message: {
            token: d.token,
            notification: { title: it.title, body: it.body },
            data: { kind: it.kind, page: it.page ?? "" },
            android: { priority: "high", notification: { sound: "default", default_vibrate_timings: true } },
          } }),
        });
        if (res.ok) { ok++; continue; }
        const t = await res.text();
        // telefono non più valido (app disinstallata, token scaduto): si toglie
        if (res.status === 404 || /UNREGISTERED|registration-token-not-registered/i.test(t)) {
          await db.from("push_devices").delete().eq("id", d.id); gone++;
        } else errors.push(`${res.status}`);
        console.error("push", it.kind, res.status, t.slice(0, 300));
      }
      const n = (devs ?? []).length;
      const result = !n ? "nessun telefono di amministratore registrato"
        : `inviata a ${ok} telefon${ok === 1 ? "o" : "i"}${gone ? `, ${gone} tolti (non più validi)` : ""}${errors.length ? `, errori: ${errors.join(" ")}` : ""}`;
      // riuscita (o nessuno a cui mandarla): chiusa; solo errori: resta in coda per un nuovo tentativo
      const done = ok > 0 || !errors.length;
      await db.from("push_outbox").update({ result, ...(done ? { sent_at: new Date().toISOString() } : {}) }).eq("id", it.id);
      total += ok;
    }
    return json(200, { ok: true, sent: total });
  } catch (e) {
    console.error("push", e);
    return json(500, { ok: false, error: (e as Error).message });
  }
});
