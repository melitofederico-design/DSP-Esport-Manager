// Le Mans Ultimate: date degli special event (ora italiana) e link "aggiungi a Google Calendar".
// Separato dalla pagina Endurance per poterlo verificare con i test automatici (lmuEvents.test.ts).
import type { Row } from "../components/CrudPage";

// Colori delle classi nell'app (solo grafica)
export const classColor = (c?: string | null) => {
  const k = (c ?? "").toLowerCase();
  if (k.includes("hyper")) return "#d81e2a";
  if (k.includes("lmp2")) return "#1f6fe0";
  if (k.includes("lmp3")) return "#7e3ff2";
  if (k.includes("gt3") || k.includes("gte")) return "#f28c28";
  return "#5b6170";
};
// Link "aggiungi a Google Calendar" per una gara online (orario esatto, in UTC)
export const gcalOnline = (r: Row) => {
  const f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const st = new Date(r.starts_at as string), en = new Date(st.getTime() + (Number(r.duration_min) || 60) * 60000);
  const text = encodeURIComponent(`${r.name} (${r.tier}) – Le Mans Ultimate`);
  const details = encodeURIComponent(`Gara online ufficiale Le Mans Ultimate, livello ${r.tier}.${r.track ? ` Circuito: ${r.track}.` : ""} Fonte: RaceControl.gg`);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${f(st)}/${f(en)}&details=${details}&location=${encodeURIComponent((r.track as string) ?? "")}`;
};
export const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
// Oggi in ora italiana (AAAA-MM-GG) e fine dell'evento: la domenica della sua settimana, o il giorno della gara
export const todayRome = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());
export const endOf = (e: Row) => {
  if (e.race_day) return e.race_day as string;
  const d = new Date(`${e.week_start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((7 - (d.getUTCDay() || 7)) % 7));
  return d.toISOString().slice(0, 10);
};
// In corso / prossimo / passato (il database chiude da solo gli eventi finiti)
export const phaseOf = (e: Row, today: string): "live" | "next" | "past" =>
  e.status !== "scheduled" || endOf(e) < today ? "past" : e.week_start <= today ? "live" : "next";

// Link "aggiungi questo evento" a Google Calendar (evento singolo, non un abbonamento):
// a differenza del feed di tutto il calendario, qui il pilota sceglie solo gli special event che gli interessano.
export const addDays = (dateStr: string, days: number) => {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export function gcalEventUrl(e: Row) {
  const start = (e.race_day || e.week_start) as string;
  const end = addDays(endOf(e), 1); // Google vuole la fine esclusiva (il giorno dopo)
  const text = encodeURIComponent(`${e.name}${e.track ? " – " + e.track : ""} (Le Mans Ultimate)`);
  const detailsParts = ["Le Mans Ultimate – special event DSP eSport Community."];
  if (e.duration_hours) detailsParts.push(`Durata: ${Number(e.duration_hours)} ore.`);
  if ((e.classes ?? []).length) detailsParts.push(`Classi: ${(e.classes as string[]).join(", ")}.`);
  if (e.official_url) detailsParts.push(`Pagina ufficiale: ${e.official_url}`);
  const details = encodeURIComponent(detailsParts.join(" "));
  const location = encodeURIComponent((e.track as string) ?? "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${start.replace(/-/g, "")}/${end.replace(/-/g, "")}&details=${details}&location=${location}`;
}
