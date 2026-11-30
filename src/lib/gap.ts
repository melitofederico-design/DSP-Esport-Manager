// Interpreta la colonna GAP dei PNG DSP: "45:33,511" (vincitore), "+6,348", "+1:05,868",
// "+1 Lap", "DNF", "DNP", "DSQ". Le virgole e i punti dei millesimi sono indifferenti.
// Accetta anche le scritte italiane della schermata del gioco: "+1 giro", "RIT", "SQ", "NP".
export type ParsedGap = { status: "classified" | "dnf" | "dnp" | "dsq"; gapMs: number | null; lapsBehind: number; winner: boolean };

// "6,348", "1:05,868" e, per le gare oltre l'ora, "1:02:33,511" (ore:minuti:secondi)
function toMs(text: string): number | null {
  const m = /^(?:(\d+):(?=\d{1,2}[:.]\d{1,2}[.,]))?(?:(\d+)[:.])?(\d{1,2})[.,](\d{1,3})$/.exec(text.trim());
  if (!m) return null;
  const h = m[1] ? parseInt(m[1], 10) : 0;
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const sec = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, "0"), 10);
  return ((h * 60 + min) * 60 + sec) * 1000 + ms;
}

export function parseGap(raw: string, isFirst: boolean): ParsedGap | null {
  const t = raw.trim().toUpperCase().replace(/\s+/g, " ");
  if (!t) return null;
  if (t === "DNF" || t === "RIT") return { status: "dnf", gapMs: null, lapsBehind: 0, winner: false };
  if (t === "DNP" || t === "DNS" || t === "NP") return { status: "dnp", gapMs: null, lapsBehind: 0, winner: false };
  if (t === "DSQ" || t === "SQ") return { status: "dsq", gapMs: null, lapsBehind: 0, winner: false };
  if (t === "+/-" || t === "-") return isFirst ? { status: "classified", gapMs: 0, lapsBehind: 0, winner: true } : null;
  const lap = /^\+?\s*(\d+)\s*(LAPS?|GIR[OI])$/.exec(t);
  if (lap) return { status: "classified", gapMs: null, lapsBehind: parseInt(lap[1], 10), winner: false };
  if (t.startsWith("+")) {
    const ms = toMs(t.slice(1));
    return ms === null ? null : { status: "classified", gapMs: ms, lapsBehind: 0, winner: false };
  }
  // senza "+": tempo totale del vincitore (o, raramente, un distacco scritto senza segno)
  const ms = toMs(t);
  if (ms === null) return null;
  return isFirst ? { status: "classified", gapMs: 0, lapsBehind: 0, winner: true } : { status: "classified", gapMs: ms, lapsBehind: 0, winner: false };
}
