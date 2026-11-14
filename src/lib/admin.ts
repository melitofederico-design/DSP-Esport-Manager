import { supabase } from "./supabase";

// Tutte le operazioni sugli utenti passano dalla funzione server "admin-users",
// che controlla di nuovo che chi chiama sia un amministratore.
export async function callAdmin<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-users", { body });
  if (error) {
    let msg = error.message;
    try {
      const j = await (error as any).context.json();
      if (j?.error) msg = j.error;
    } catch { /* messaggio generico */ }
    throw new Error(msg);
  }
  return data as T;
}

export function randomPassword(len = 14): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
