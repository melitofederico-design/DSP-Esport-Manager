import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

// Chiamate alle funzioni dell'area pilota (dsp.pilota_*): restituiscono solo i dati del pilota o dati pubblici.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

export async function call<T = J>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// Carica una funzione e la ricarica quando cambiano gli argomenti (o con reload())
export function useCall<T = J>(fn: string, args: Record<string, unknown> | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(args);
  useEffect(() => {
    if (args === null) { setData(null); return; }
    let alive = true;
    call<T>(fn, args).then((d) => { if (alive) { setData(d); setError(""); } }).catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn, key, tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}

export const fmtDateTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "short", timeStyle: "short" }) : "");
export const linesToUrls = (s: string) => s.split(/\s+/).map((x) => x.trim()).filter(Boolean);
