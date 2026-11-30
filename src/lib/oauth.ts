import { createClient } from "@supabase/supabase-js";
import { supabase, supabaseUrl, supabaseKey } from "./supabase";
import { openLink } from "./twitch";

// Accesso con Discord / Google (solo piloti).
// Il login avviene nel browser; il ritorno passa dalla funzione server "auth-bridge", che tiene da parte il codice monouso
// finché l'app lo ritira. Funziona uguale su Windows, Android e browser, senza collegamenti speciali al sistema.
export type OAuthProvider = "discord" | "google";

const rnd = () => {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const pkceClient = () =>
  // client a parte (PKCE, solo in memoria): non tocca il modo in cui funziona il login con email e password
  createClient(supabaseUrl, supabaseKey, { auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const bridgeUrl = (nonce: string) => `${supabaseUrl}/functions/v1/auth-bridge/${nonce}`;

// Aspetta che il browser passi da "auth-bridge" e ritira il codice monouso.
async function waitBridgeCode(nonce: string, signal: AbortSignal, ms: number): Promise<string> {
  const end = Date.now() + ms;
  for (;;) {
    if (signal.aborted) throw new Error("Operazione annullata.");
    if (Date.now() > end) throw new Error("Tempo scaduto: riprova.");
    await sleep(1500);
    try {
      const r = await fetch(`${supabaseUrl}/functions/v1/auth-bridge`, {
        method: "POST", headers: { "Content-Type": "application/json", apikey: supabaseKey }, body: JSON.stringify({ nonce }), signal,
      });
      const j = (await r.json()) as { code?: string; error?: string; pending?: boolean };
      if (j.error) throw new Error(j.error);
      if (j.code) return j.code;
    } catch (e) {
      if (signal.aborted) throw new Error("Operazione annullata.");
      if (e instanceof Error && e.message && !/fetch|network|load failed/i.test(e.message)) throw e;   // errori di rete momentanei: si riprova
    }
  }
}

export async function signInWithProvider(provider: OAuthProvider, signal: AbortSignal): Promise<void> {
  const nonce = rnd();
  const oauth = pkceClient();
  const { data, error } = await oauth.auth.signInWithOAuth({
    provider,
    options: { redirectTo: bridgeUrl(nonce), skipBrowserRedirect: true },
  });
  if (error || !data?.url) throw new Error(error?.message ?? "Impossibile iniziare l'accesso.");
  await openLink(data.url);

  const code = await waitBridgeCode(nonce, signal, 5 * 60_000);
  const { data: s, error: xErr } = await oauth.auth.exchangeCodeForSession(code);
  if (xErr || !s?.session) throw new Error(xErr?.message ?? "Accesso non riuscito.");
  const { error: sErr } = await supabase.auth.setSession({ access_token: s.session.access_token, refresh_token: s.session.refresh_token });
  if (sErr) throw new Error(sErr.message);
}

// Password dimenticata. Supabase manda un'email con un link (il testo dell'email non si può cambiare senza un servizio email proprio):
// il link passa da "auth-bridge" come per Discord/Google, l'app (rimasta aperta) ritira il codice e poi chiede la nuova password.
// Il codice da solo non serve a nulla: vale solo insieme alla chiave che resta nella memoria di quest'app (PKCE).
export type Recovery = { finish: (password: string) => Promise<void> };

export async function startPasswordRecovery(email: string, onSent: () => void, signal: AbortSignal): Promise<Recovery> {
  const nonce = rnd();
  const rc = pkceClient();
  const { error } = await rc.auth.resetPasswordForEmail(email, { redirectTo: bridgeUrl(nonce) });
  if (error) throw new Error(error.message);
  onSent();
  const code = await waitBridgeCode(nonce, signal, 30 * 60_000);
  const { data: s, error: xErr } = await rc.auth.exchangeCodeForSession(code);
  if (xErr || !s?.session) throw new Error(xErr?.message ?? "Link non valido o scaduto: richiedine uno nuovo.");
  return {
    async finish(password: string) {
      const { error: uErr } = await rc.auth.updateUser({ password });
      if (uErr) throw new Error(uErr.message);
      const cur = (await rc.auth.getSession()).data.session ?? s.session;
      const { error: sErr } = await supabase.auth.setSession({ access_token: cur.access_token, refresh_token: cur.refresh_token });
      if (sErr) throw new Error(sErr.message);
    },
  };
}

// Come ha fatto l'accesso la sessione attuale? ("oauth" = Discord/Google). Legge il token senza verificarlo: serve solo a mostrare/bloccare l'interfaccia.
export function isOAuthSession(accessToken?: string | null): boolean {
  try {
    const part = accessToken?.split(".")[1];
    if (!part) return false;
    const payload = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as { amr?: { method?: string }[] };
    return (payload.amr ?? []).some((a) => a.method === "oauth");
  } catch { return false; }
}
