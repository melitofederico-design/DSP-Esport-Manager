import type { Row } from "../components/CrudPage";

// Gare (e Sprint, se il weekend la prevede) tra cui scegliere per applicare una penalità.
// Prima si potevano scegliere solo le gare con un risultato già caricato (sessione esistente);
// ora ci sono tutte le gare del calendario. Per quelle senza sessione l'id è "new:<evento>:<tipo>":
// la sessione viene creata (vuota) al salvataggio con ensure_session, e la penalità si applica
// da sola appena il risultato viene caricato.
export const NEW_PREFIX = "new:";

export type SessionOption = { id: string; label: string };
type Kind = "race" | "sprint";

export function sessionIdFor(sessions: Row[], eventId: string, kind: Kind): string {
  const ex = sessions.find((s) => s.event_id === eventId && s.kind === kind);
  return ex ? (ex.id as string) : `${NEW_PREFIX}${eventId}:${kind}`;
}

export function buildSessionOptions(events: Row[], sessions: Row[]): SessionOption[] {
  const sorted = [...events].sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  const out: SessionOption[] = [];
  for (const e of sorted) {
    const kinds: Kind[] = [];
    if (e.has_sprint || sessions.some((s) => s.event_id === e.id && s.kind === "sprint")) kinds.push("sprint");
    kinds.push("race");
    for (const k of kinds) {
      out.push({
        id: sessionIdFor(sessions, e.id as string, k),
        label: `R${e.round_number ?? "?"} · ${e.title ?? ""} · ${k === "sprint" ? "Sprint" : "Gara"}`,
      });
    }
  }
  return out;
}

// Dall'id scelto nel menu: se è una gara senza sessione, restituisce evento e tipo da creare.
export function parseNewSession(id: string): { eventId: string; kind: Kind } | null {
  if (!id.startsWith(NEW_PREFIX)) return null;
  const [eventId, kind] = id.slice(NEW_PREFIX.length).split(":");
  if (!eventId || (kind !== "race" && kind !== "sprint")) return null;
  return { eventId, kind };
}
