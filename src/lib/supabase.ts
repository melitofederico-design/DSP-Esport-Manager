import { createClient } from "@supabase/supabase-js";
import { invoke } from "@tauri-apps/api/core";
import { retryFetch } from "./retryFetch";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
// Versione Android (stessa app dentro una WebView): non ha Credential Manager né "Salva con nome"
export const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
// Credential Manager di Windows: solo nell'app per computer
export const hasKeyring = isTauri && !isAndroid;

// Nell'app Windows la sessione è salvata in Windows Credential Manager (parte nativa Rust).
// Su Android (e in sviluppo da browser) si usa lo spazio privato dell'app (localStorage), non leggibile dalle altre app.
export const secureStorage = {
  getItem: async (key: string): Promise<string | null> =>
    hasKeyring ? await invoke<string | null>("secret_get", { key }) : window.localStorage.getItem(key),
  setItem: async (key: string, value: string): Promise<void> => {
    if (hasKeyring) await invoke("secret_set", { key, value });
    else window.localStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (hasKeyring) await invoke("secret_delete", { key });
    else window.localStorage.removeItem(key);
  },
};

// Se l'indirizzo è stato copiato con pezzi in più (es. /rest/v1/), tiene solo https://xxxx.supabase.co
function cleanUrl(raw: string | undefined): string {
  if (!raw) return "";
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return raw.trim();
  }
}
const url = cleanUrl(import.meta.env.VITE_SUPABASE_URL);
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

export const configMissing = !url || !key;
export const supabaseUrl = url;
export const supabaseKey = key;

// Solo chiave PUBBLICA. La chiave segreta non è mai nell'app.
export const supabase = createClient<any, "dsp">(url || "http://invalid.local", key || "missing", {
  db: { schema: "dsp" },
  global: { fetch: retryFetch() },
  auth: {
    storage: secureStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
