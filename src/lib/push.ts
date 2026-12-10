// Notifiche push agli amministratori (Android, Firebase). Richiesta del proprietario del 10/12/2026:
// quando arriva una richiesta da accettare, gli amministratori ricevono una notifica anche ad app chiusa.
// Dopo l'accesso di un amministratore sull'app Android si chiede il permesso delle notifiche e si registra
// il telefono (token Firebase) con dsp.push_register. Le notifiche le manda la funzione server "push".
// La build Android attiva Firebase solo se su GitHub c'è il file google-services.json (VITE_PUSH=1):
// senza, qui non si fa nulla.
import { isAndroid, isTauri, supabase } from "./supabase";

export const pushEnabled = isTauri && isAndroid && import.meta.env.VITE_PUSH === "1";

/** Chi riceve le notifiche push (oggi solo gli amministratori attivi). */
export function wantsPush(profile: { role: string; active: boolean } | null | undefined): boolean {
  return !!profile?.active && profile.role === "admin";
}

let done = "";

/** Registra il telefono dell'amministratore collegato. Non blocca mai l'app: gli errori finiscono solo nel log. */
export async function registerPush(userId: string): Promise<void> {
  if (!pushEnabled || done === userId) return;
  done = userId;
  try {
    const api = await import("@choochmeque/tauri-plugin-notifications-api");
    let granted = await api.isPermissionGranted();
    if (!granted) granted = (await api.requestPermission()) === "granted";
    if (!granted) return;
    const token = await api.registerForPushNotifications();
    if (token) await supabase.rpc("push_register", { p_token: token, p_platform: "android" });
  } catch (e) {
    done = "";
    console.warn("Notifiche push non attive:", e);
  }
}
