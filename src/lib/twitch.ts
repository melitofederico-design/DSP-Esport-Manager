import { invoke } from "@tauri-apps/api/core";
import { isTauri, supabase } from "./supabase";

// Apre un link nel browser predefinito (nell'app) o in una nuova scheda (nel browser)
export async function openLink(url: string) {
  if (!/^https:\/\//.test(url)) return;
  if (isTauri) await invoke("open_url", { url });
  else window.open(url, "_blank", "noopener");
}

export const channelUrl = (login?: string | null) => (login ? `https://www.twitch.tv/${login}` : "");

// Chiamata alla funzione server "twitch"
export async function twitch<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("twitch", { body: { action, ...payload } });
  if (error) {
    let text = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) text = ((await ctx.json()) as { error?: string }).error ?? text; } catch { /* messaggio generico */ }
    throw new Error(text);
  }
  return data as T;
}

// Titolo della diretta a partire dal modello (stesse regole del server)
export type RaceInfo = { round_number?: number | null; gp?: string | null; circuito?: string | null; categoria?: string | null; nome_categoria?: string | null; campionato?: string | null; starts_on?: string | null };
export const fillTitle = (tpl: string, e: RaceInfo) =>
  tpl.replaceAll("{campionato}", e.campionato ?? "").replaceAll("{categoria}", e.categoria ?? "")
     .replaceAll("{nome_categoria}", e.nome_categoria ?? "").replaceAll("{round}", e.round_number != null ? String(e.round_number) : "")
     .replaceAll("{gp}", e.gp ?? "").replaceAll("{circuito}", e.circuito ?? "")
     .replaceAll("{data}", e.starts_on ? e.starts_on.split("-").reverse().join("/") : "")
     .replace(/\s+/g, " ").trim().slice(0, 140);
