import { getLang } from "../lib/i18n";
import { Badge, type Tone } from "./ui";

// Pezzi condivisi del calendario (staff e area pilota): stato dell'evento, data con il giorno, prossimo evento.
// Ogni stato ha colore + simbolo + testo (mai solo colore).

const STATUS: Record<string, { label: string; tone: Tone; icon: string }> = {
  scheduled: { label: "In programma", tone: "info", icon: "○" },
  completed: { label: "Disputato", tone: "success", icon: "✓" },
  postponed: { label: "Rinviato", tone: "warning", icon: "↻" },
  cancelled: { label: "Annullato", tone: "danger", icon: "✕" },
};

export function EventStatus({ status }: { status: string }) {
  const s = STATUS[status];
  if (!s) return <Badge>{status}</Badge>;
  return <Badge tone={s.tone}><span aria-hidden="true">{s.icon}</span>{s.label}</Badge>;
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());

/** "sab 12 dic 2026" (o "Sat 12 Dec 2026" in inglese); con la fine se l'evento dura più giorni. */
export function dayDate(start: unknown, end?: unknown): string {
  if (!start) return "—";
  const loc = getLang() === "en" ? "en-GB" : "it-IT";
  const f = (d: unknown, year: boolean) =>
    new Date(`${String(d)}T12:00:00`).toLocaleDateString(loc, { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
  return end && end !== start ? `${f(start, false)} – ${f(end, true)}` : f(start, true);
}

/** Giorni da oggi (ora italiana) alla data: 0 = oggi, negativo = passato. */
export function daysFromToday(d: unknown): number {
  if (!d) return NaN;
  return Math.round((Date.parse(`${String(d)}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 86400000);
}

/** Testo breve per quanto manca: "oggi", "domani", "tra 5 giorni". */
export function whenText(d: unknown): string {
  const n = daysFromToday(d);
  if (isNaN(n) || n < 0) return "";
  return n === 0 ? "oggi" : n === 1 ? "domani" : `tra ${n} giorni`;
}

/** Id del prossimo evento in programma (da oggi in poi), per evidenziarlo. */
export function nextEventId(rows: { id?: unknown; status?: unknown; starts_on?: unknown; ends_on?: unknown }[]): string | undefined {
  const t = today();
  return rows
    .filter((e) => e.status === "scheduled" && String(e.ends_on || e.starts_on) >= t)
    .sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)))[0]?.id as string | undefined;
}

/** L'evento è già passato (finito prima di oggi)? */
export const isPast = (e: { starts_on?: unknown; ends_on?: unknown }) => !!e.starts_on && String(e.ends_on || e.starts_on) < today();
