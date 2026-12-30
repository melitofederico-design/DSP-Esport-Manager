import { useCallback, useRef } from "react";

// Cambiando in fretta stagione, categoria o gara può arrivare prima la risposta nuova e dopo quella vecchia:
// const current = begin(); … dopo ogni attesa: if (!current()) return;
export function useLatest() {
  const n = useRef(0);
  return useCallback(() => { const k = ++n.current; return () => k === n.current; }, []);
}
