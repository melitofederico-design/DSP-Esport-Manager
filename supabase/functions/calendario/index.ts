// Funzione server "calendario": calendario DSP in formato iCal (.ics) da aggiungere
// a Google Calendar, iPhone o Outlook. Indirizzo:
//   .../functions/v1/calendario?k=CODICE&c=f1|f2|lmu|tutto
// Contiene solo dati pubblici (date, circuiti, link). Il codice lo può cambiare un amministratore.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type Ev = {
  uid: string; summary: string; description: string | null; location: string | null; all_day: boolean;
  starts_at: string | null; ends_at: string | null; day_from: string; day_to: string;
  status: string; url: string | null; updated_at: string;
};

const NAMES: Record<string, string> = { tutto: "DSP eSport – tutto", lmu: "DSP eSport – Le Mans Ultimate" };

// Testo iCal: virgole, punti e virgola, a capo
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// Righe lunghe spezzate a 75 byte (regola iCal)
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const next = cur + ch;
    if (new TextEncoder().encode(next).length > (out.length ? 74 : 75)) { out.push(cur); cur = ch; } else cur = next;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const day = (d: string) => d.replace(/-/g, "");

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const key = u.searchParams.get("k") ?? "";
  const scope = (u.searchParams.get("c") ?? "tutto").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "tutto";
  if (!key) return new Response("Calendario non disponibile", { status: 404 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false }, db: { schema: "dsp" },
  });
  const { data, error } = await db.rpc("calendar_feed_events", { p_key: key, p_scope: scope });
  if (error) return new Response("Calendario non disponibile", { status: 404 });

  const now = utc(new Date().toISOString());
  const name = NAMES[scope] ?? `DSP eSport – ${scope.toUpperCase()}`;
  const lines: string[] = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DSP eSport Community//DSP eSport Manager//IT",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`, "X-WR-TIMEZONE:Europe/Rome",
    "X-WR-CALDESC:Calendario ufficiale DSP eSport Community (si aggiorna da solo)",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of (data ?? []) as Ev[]) {
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${now}`, `LAST-MODIFIED:${utc(e.updated_at)}`);
    if (e.all_day || !e.starts_at) {
      lines.push(`DTSTART;VALUE=DATE:${day(e.day_from)}`, `DTEND;VALUE=DATE:${day(e.day_to)}`, "TRANSP:TRANSPARENT");
    } else {
      lines.push(`DTSTART:${utc(e.starts_at)}`, `DTEND:${utc(e.ends_at ?? e.starts_at)}`);
    }
    lines.push(`SUMMARY:${esc(e.summary)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push(`STATUS:${e.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");

  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="dsp-${scope}.ics"`,
      "Cache-Control": "public, max-age=900",
    },
  });
});
