// Notifiche push agli amministratori (Android, Firebase). Richiesta del proprietario del 10/12/2026:
// quando arriva una richiesta da accettare, gli amministratori ricevono una notifica anche ad app chiusa.
// Dopo l'accesso di un amministratore sull'app Android si chiede il permesso delle notifiche e si registra
// il telefono (token Firebase) con dsp.push_register. Le notifiche le manda la funzione server "push".
// La build Android attiva Firebase solo se su GitHub c'è il file google-services.json (VITE_PUSH=1):
// senza, qui non si fa nulla.
import { isAndroid, isTauri, supabase } from "./supabase";
import { openTarget, parseTarget } from "./deepLink";

export const pushEnabled = isTauri && isAndroid && import.meta.env.VITE_PUSH === "1";

/** Chi riceve le notifiche push (oggi solo gli amministratori attivi). */
export function wantsPush(profile: { role: string; active: boolean } | null | undefined): boolean {
  return !!profile?.active && profile.role === "admin";
}

let done = "";
let listening = false;

// Tocco sulla notifica (anche ad app chiusa: il componente la tiene finché non c'è chi ascolta):
// si apre la pagina e la scheda del controllo da fare ("page" della notifica, es. "race_control/absences").
async function listenClicks(api: typeof import("@choochmeque/tauri-plugin-notifications-api")): Promise<void> {
  if (listening) return;
  listening = true;
  await api.onNotificationClicked((n) => {
    const t = parseTarget(n.data?.page);
    if (t) openTarget(t);
  });
}

export type PushResult = "ok" | "denied" | "off" | "error";

/** Registra il telefono dell'amministratore collegato. Non blocca mai l'app: gli errori finiscono solo nel log.
 *  "force" (pulsante nelle impostazioni) riprova anche se in questa sessione è già stato fatto. */
export async function registerPush(userId: string, force = false): Promise<PushResult> {
  if (!pushEnabled) return "off";
  if (done === userId && !force) return "ok";
  done = userId;
  try {
    const api = await import("@choochmeque/tauri-plugin-notifications-api");
    await listenClicks(api);
    let granted = await api.isPermissionGranted();
    if (!granted) granted = (await api.requestPermission()) === "granted";
    if (!granted) { done = ""; return "denied"; }
    const token = await api.registerForPushNotifications();
    if (!token) { done = ""; return "error"; }
    const { error } = await supabase.rpc("push_register", { p_token: token, p_platform: "android" });
    if (error) { done = ""; return "error"; }
    return "ok";
  } catch (e) {
    done = "";
    console.warn("Notifiche push non attive:", e);
    return "error";
  }
}

/** Notifiche che si possono spegnere nelle impostazioni (gli stessi tipi di dsp.push_kinds) */
export const PUSH_KINDS: { key: string; label: string; hint: string }[] = [
  { key: "discord_link", label: "Nuovo pilota su Discord da confermare", hint: "Chi segna un'assenza o si offre come sostituto senza essere ancora collegato. Apre Race Control → Indisponibilità e assenze." },
  { key: "driver_request", label: "Nuova richiesta di registrazione", hint: "Un pilota chiede di essere collegato al suo account. Apre Anagrafica iscritti → Richieste di accesso piloti." },
];
