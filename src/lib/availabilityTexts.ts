// Testi predefiniti del messaggio delle indisponibilità su Discord: devono restare uguali a DEFAULT_TEXTS
// in supabase/functions/discord-bot/logic.ts (lo controlla un test).
export const DEFAULT_TEXTS = {
  intro: "Non puoi correre? Segnalo con il pulsante della tua categoria.\n" +
    "🥇 **Chi segna prima l'assenza viene sostituito per primo.**\n🔁 Sostituti e wild card sono abbinati in ordine di arrivo.",
  intro_en: "Can't race? Let us know with your category's button.\n" +
    "🥇 **First to report an absence is first to get a sub.**\n🔁 Subs and wild cards are paired in order of arrival.",
  closed: "Gare della settimana concluse: le indisponibilità sono chiuse.",
  btn_absent: "Non ci sono",
  btn_offer: "Posso sostituire",
  btn_cancel: "Annulla",
};
export const LIMITS = { intro: 1800, intro_en: 1800, closed: 1800, btn: 60 };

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
