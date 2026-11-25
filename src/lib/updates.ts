import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { isAndroid, isTauri, supabase } from "./supabase";

export type UpdateInfo = {
  current: string;
  latest: { version: string; notes: string | null; size_bytes: number | null; published_at: string | null } | null;
  available: boolean;
  download: string | null;
};

// Versione installata (nell'app) – nel browser di sviluppo non c'è
export async function currentVersion(): Promise<string> {
  if (!isTauri) return "sviluppo";
  try { return await getVersion(); } catch { return "?"; }
}

// Chiede al server l'ultima versione pubblicata
export async function checkUpdates(): Promise<UpdateInfo> {
  const current = await currentVersion();
  const { data, error } = await supabase.functions.invoke("aggiornamenti", { body: { action: "latest", current, platform: isAndroid ? "android" : "windows" } });
  if (error) {
    let text = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* generico */ }
    throw new Error(text);
  }
  const d = (data ?? {}) as Partial<UpdateInfo>;
  return { current, latest: d.latest ?? null, available: !!d.available, download: d.download ?? null };
}

// Scarica e apre il nuovo installer; l'app si chiude da sola.
// Android: il link dell'APK si apre nel browser del telefono, che lo scarica e propone l'installazione.
export async function installUpdate(download: string) {
  if (isAndroid) { await invoke("open_url", { url: download }); return; }
  if (!isTauri) { window.open(download, "_blank", "noopener"); return; }
  await invoke("install_update", { url: download });
}
