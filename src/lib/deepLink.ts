// Apertura di una pagina (e di una sua scheda) da fuori dalla navigazione: per esempio toccando una notifica push.
// La destinazione arriva come "pagina/scheda" (es. "race_control/absences"); App cambia pagina, la pagina sceglie
// la scheda (subito se è già aperta, all'apertura altrimenti).
import { useEffect } from "react";

export type Target = { page: string; tab?: string };
const EVENT = "dsp-open";
let pending: Target | null = null;

export function parseTarget(s: string | null | undefined): Target | null {
  const m = /^([a-z_]+)(?:\/([a-z_]+))?$/.exec(String(s ?? "").trim());
  return m ? { page: m[1], tab: m[2] } : null;
}

export function openTarget(t: Target): void {
  pending = t;
  window.dispatchEvent(new CustomEvent<Target>(EVENT, { detail: t }));
}

/** Scheda richiesta per questa pagina (una volta sola), da usare come valore iniziale. */
export function takeTab(page: string): string | undefined {
  if (pending?.page !== page) return undefined;
  const tab = pending.tab;
  pending = null;
  return tab;
}

/** App: cambia pagina quando arriva una destinazione. */
export function useOpenPage(go: (page: string) => void): void {
  useEffect(() => {
    if (pending) go(pending.page);
    const on = (e: Event) => go((e as CustomEvent<Target>).detail.page);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [go]);
}

/** Pagina già aperta: cambia scheda quando arriva una destinazione per lei. */
export function useOpenTab(page: string, setTab: (tab: string) => void): void {
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<Target>).detail;
      if (t.page === page && t.tab) { pending = null; setTab(t.tab); }
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [page, setTab]);
}
