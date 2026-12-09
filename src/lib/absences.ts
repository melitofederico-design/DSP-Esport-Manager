import type { Row } from "../components/CrudPage";
import { emptyLine, type Line } from "./resultImport";

// Controllo presenze dopo la lettura dei PNG (richiesta DSP del 09/12/2026).
// Chi è iscritto alla categoria come pilota ufficiale e non compare nel PNG non ha corso: si aggiunge in fondo
// come DNP. Regolamento 5.1: l'indisponibilità va segnata entro le 20:00 (ora italiana) del giorno di gara;
// se manca o arriva dopo, l'assenza è ingiustificata e la sanzione si registra da sola al salvataggio
// (database: dsp.absence_auto_sanctions, migrazione 0065).

// la sanzione automatica vale per i GP da questa data (prima le indisponibilità si raccoglievano fuori dall'app)
export const AUTO_SANCTION_FROM = "2026-12-14"; // Suzuka (F1 14/12, F2 16/12), scelta DSP

export type AbsenceStatus = "in_time" | "late" | "none";
export type Absent = { driver_id: string; team_id: string; status: AbsenceStatus; declared_at?: string };

// data e ora italiane "aaaa-mm-gg hh:mm" (sv-SE scrive proprio in questo formato)
export function romeTime(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(new Date(iso)).replace("T", " ");
}

export function availabilityStatus(declaredAt: string | undefined, raceDay: string): AbsenceStatus {
  if (!declaredAt) return "none";
  return romeTime(declaredAt) <= `${raceDay} 20:00` ? "in_time" : "late";
}

/** Iscritti ufficiali (attivi) della categoria che mancano nelle righe lette, con lo stato dell'indisponibilità. */
export function findAbsent(lines: Line[], entries: Row[], availability: Row[], raceDay: string): Absent[] {
  const present = new Set(lines.map((l) => l.driver_id).filter(Boolean));
  const seen = new Set<string>();
  const out: Absent[] = [];
  for (const e of entries) {
    const id = String(e.driver_id ?? "");
    if (!id || e.status !== "active" || e.role !== "official" || present.has(id) || seen.has(id)) continue;
    seen.add(id);
    const a = availability.find((x) => x.driver_id === id && x.status === "unavailable");
    const declared = a?.declared_at ? String(a.declared_at) : undefined;
    out.push({ driver_id: id, team_id: String(e.team_id ?? ""), status: availabilityStatus(declared, raceDay), declared_at: declared });
  }
  return out;
}

export const absentLine = (a: Absent): Line => ({ ...emptyLine(), driver_id: a.driver_id, team_id: a.team_id, role: "official", gap_text: "DNP" });

export function absenceTexts(absent: Absent[], name: (id: string) => string, unknownRows = 0, raceDay = AUTO_SANCTION_FROM): string[] {
  if (!absent.length) return ["Controllo presenze: tutti i piloti ufficiali iscritti sono nel PNG."];
  const when = (iso?: string) => (iso ? romeTime(iso).slice(5).replace(/^(\d\d)-(\d\d)/, "$2/$1") : "");
  const ok = absent.filter((a) => a.status === "in_time").map((a) => `${name(a.driver_id)} (indisponibilità del ${when(a.declared_at)})`);
  const late = absent.filter((a) => a.status === "late").map((a) => `${name(a.driver_id)} (segnata il ${when(a.declared_at)}, dopo le 20:00)`);
  const none = absent.filter((a) => a.status === "none").map((a) => name(a.driver_id));
  return [
    `Controllo presenze: ${absent.length === 1 ? "1 pilota ufficiale non è" : `${absent.length} piloti ufficiali non sono`} nel PNG, aggiunt${absent.length === 1 ? "o" : "i"} in fondo come DNP.`,
    ok.length ? `Assenza giustificata: ${ok.join(", ")}.` : "",
    late.length || none.length
      ? `${raceDay >= AUTO_SANCTION_FROM ? "Assenza ingiustificata, la sanzione si registra da sola quando salvi" : "Assenza ingiustificata (gara prima di Suzuka: la sanzione resta da valutare in Race Control → Assenze)"}: ${[...late, ...none.map((n) => `${n} (nessuna indisponibilità)`)].join(", ")}.`
      : "",
    unknownRows ? "Se un pilota da scegliere a mano è uno di questi, sceglilo nella sua riga: la riga DNP si toglie da sola." : "",
  ].filter(Boolean);
}
