// Fasce orarie di uno special event ("Ven 04:00", "Sab 10:00"…) in forma compatta per la scheda:
// se tutti i giorni hanno gli stessi orari: "Ven, Sab, Dom · 04:00 10:00 14:00"; altrimenti un gruppo per giorno.
export function slotsSummary(slots: string[] | null | undefined): string {
  const days: string[] = [];
  const times = new Map<string, string[]>();
  for (const s of slots ?? []) {
    const m = /^(\S+)\s+(\d{1,2}:\d{2})$/.exec(String(s).trim());
    if (!m) return (slots ?? []).join(", ");
    if (!times.has(m[1])) { times.set(m[1], []); days.push(m[1]); }
    times.get(m[1])!.push(m[2]);
  }
  if (!days.length) return "";
  const key = (d: string) => (times.get(d) ?? []).join(" ");
  if (days.every((d) => key(d) === key(days[0]))) return `${days.join(", ")} · ${key(days[0])}`;
  return days.map((d) => `${d} ${key(d)}`).join(" · ");
}

/** Quante volte compare ogni voce, dalla più scelta (a parità resta l'ordine di arrivo). */
export function countBy(lists: string[][], max = 6): [string, number][] {
  const m = new Map<string, number>();
  for (const l of lists) for (const x of new Set(l)) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, max);
}
