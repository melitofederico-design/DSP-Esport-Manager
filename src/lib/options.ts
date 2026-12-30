import { useLatest } from "./latest";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import type { Row } from "../components/CrudPage";

// Carica una tabella di riferimento (per i menu a tendina e per mostrare i nomi nelle liste).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useRows(table: string, order: string, scope?: (q: any) => any, dep?: unknown, enabled = true) {
  const [rows, setRows] = useState<Row[]>([]);
  const begin = useLatest();
  const reload = useCallback(async () => {
    const current = begin();
    if (!enabled) { setRows([]); return; }
    let q = supabase.from(table).select("*");
    if (scope) q = scope(q);
    const { data } = await q.order(order);
    if (!current()) return;
    setRows((data ?? []) as Row[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, order, dep, enabled]);
  useEffect(() => { void reload(); }, [reload]);
  return { rows, reload };
}

export const nameOf = (rows: Row[], id: unknown, key = "name"): string =>
  id ? String(rows.find((r) => r.id === id)?.[key] ?? "?") : "—";

export const STATUS = [
  { value: "draft", label: "Bozza" },
  { value: "active", label: "Attivo" },
  { value: "archived", label: "Archiviato" },
];
export const labelOf = (opts: { value: string; label: string }[], v: unknown): string =>
  opts.find((o) => o.value === v)?.label ?? (v ? String(v) : "—");
export const itDate = (d: unknown): string => {
  if (!d) return "—";
  const [y, m, g] = String(d).split("-");
  return `${g}/${m}/${y}`;
};
