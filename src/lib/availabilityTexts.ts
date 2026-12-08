// Testi predefiniti del messaggio delle indisponibilità su Discord: devono restare uguali a DEFAULT_TEXTS
// in supabase/functions/discord-bot/logic.ts (lo controlla un test).
export const DEFAULT_TEXTS = {
  intro: "**Indisponibilità della settimana** · assenza entro le 20:00 del giorno di gara.\n" +
    "**Chi segna prima l'assenza viene sostituito per primo**; sostituti e wild card sono abbinati in ordine di arrivo. Usa i pulsanti della tua categoria.",
  closed: "**Indisponibilità della settimana** · chiuse",
  btn_absent: "Non ci sono",
  btn_offer: "Posso sostituire",
  btn_cancel: "Annulla la mia scelta",
};
export const LIMITS = { intro: 1800, closed: 1800, btn: 60 };

// Grassetto e corsivo come li mostra Discord (**testo**, _testo_), per l'anteprima
export type Piece = { t: string; b?: boolean; i?: boolean };
export function discordPieces(line: string): Piece[] {
  const out: Piece[] = [];
  const re = /\*\*(.+?)\*\*|_(.+?)_/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ t: line.slice(last, m.index) });
    out.push(m[1] !== undefined ? { t: m[1], b: true } : { t: m[2], i: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ t: line.slice(last) });
  return out;
}
