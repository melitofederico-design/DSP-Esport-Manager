// Date e orari dell'app: sempre quelli di Roma, qualunque sia il fuso del telefono o del computer.
const TZ = "Europe/Rome";

/** Giorno italiano "aaaa-mm-gg" di un istante (oggi, se non indicato). */
export const dayRome = (d: Date = new Date()): string => new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(d);

/** Data italiana "gg/mm/aaaa" di un istante salvato nel database. */
export const dateRome = (iso: string | number | Date): string => new Date(iso).toLocaleDateString("it-IT", { timeZone: TZ });

/** Istante corrispondente a un giorno + ora italiani (più N giorni). */
export function romeInstant(day: string, time: string, plusDays = 0): Date {
  const utc = new Date(`${day}T${time}:00Z`);
  utc.setUTCDate(utc.getUTCDate() + plusDays);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(utc).map((x) => [x.type, x.value]));
  const shift = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - utc.getTime();
  return new Date(utc.getTime() - shift);
}
