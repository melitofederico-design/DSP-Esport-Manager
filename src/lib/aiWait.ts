import { useEffect, useState } from "react";

// Attesa delle risposte dell'IA di Race Control (chat e suggerimento).
// La funzione server risponde sempre entro ~110 s (poi Supabase la chiuderebbe a 150 s):
// l'app aspetta al massimo AI_TIMEOUT_MS e intanto mostra da quanti secondi sta aspettando.
export const AI_TIMEOUT_MS = 130_000;
export const AI_SLOW_TEXT =
  "Il servizio IA è lento in questo momento: se non risponde, la richiesta passa da sola alla riserva. Puoi continuare a lavorare, la risposta arriva qui.";
export const AI_TIMEOUT_TEXT =
  "L'IA non ha risposto in tempo (servizi IA sovraccarichi). Riprova tra qualche minuto: la decisione puoi comunque registrarla a mano.";

// Errore di tempo scaduto restituito da supabase.functions.invoke (FunctionsFetchError con dentro un AbortError)
type InvokeError = { name?: string; message?: string; context?: { name?: string; json?: () => Promise<unknown> } } | null | undefined;
export const isTimeout = (e: unknown) => {
  const x = e as InvokeError;
  return x?.context?.name === "AbortError" || /abort|timeout|timed out/i.test(`${x?.name ?? ""} ${x?.message ?? ""}`);
};

// Testo dell'errore da mostrare. Se la funzione ha risposto con un errore (es. 502 "servizio IA non disponibile"),
// supabase-js restituisce solo "non-2xx status code": il messaggio utile è nel corpo della risposta.
export async function invokeErrorText(error: unknown, data: { error?: string } | null | undefined, fallback: string): Promise<string> {
  if (isTimeout(error)) return AI_TIMEOUT_TEXT;
  if (data?.error) return data.error;
  const x = error as InvokeError;
  try {
    const body = (await x?.context?.json?.()) as { error?: string } | undefined;
    if (body?.error) return body.error;
  } catch { /* corpo non leggibile */ }
  return x?.message || fallback;
}

// Secondi trascorsi mentre "active" è vero (si azzera quando si riparte)
export function useElapsed(active: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!active) return;
    setS(0);
    const t0 = Date.now();
    const id = window.setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return s;
}
