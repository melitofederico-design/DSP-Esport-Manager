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
