// Regolamenti da mandare all'IA (13/12/2026). Il piano gratuito di Groq accetta al massimo circa 7.000 token in
// entrata al minuto: con tutti i regolamenti interi più la Tabella penalità la richiesta li superava (errore 413).
// All'IA vanno quindi solo i capitoli utili a giudicare un episodio; i regolamenti interi restano nell'app.
// - Regolamento Generale: capitoli 2 (norme fuori pista) e 3 (norme in pista).
// - Regolamento Campionati: capitoli 4 (abbandono), 5 (sostituzioni), 7 (giudici), 8 (altre norme), 9 (patente).
// - Tabella penalità: per ogni voce titolo, articolo, penalità e note (senza descrizione ed esempi, che ripetono
//   il regolamento); introduzione e tabella danni intere.
// - Regolamenti con altre chiavi: interi.
export type Reg = { key: string; title: string; content: string };

const KEEP: Record<string, number[]> = { generale: [2, 3], campionati: [4, 5, 7, 8, 9] };

// Tiene solo i capitoli indicati (righe "N) TITOLO" e il testo che le segue); restano anche il testo prima del
// 1° capitolo e la "NOTA GENERALE" finale
export function keepChapters(content: string, chapters: number[]): string {
  const out: string[] = [];
  let keep = true;
  for (const line of content.split("\n")) {
    const m = /^(\d+)\)\s/.exec(line);
    if (m) keep = chapters.includes(Number(m[1]));
    if (/^NOTA GENERALE/i.test(line)) keep = true;   // la nota finale del regolamento vale sempre
    if (keep || !line.trim()) out.push(line);        // le righe vuote restano (poi si compattano)
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Voce della tabella: "4.6 Titolo (Generale F125 – 3.1). Descrizione. Penalità: X. Nota: Y. Esempio: Z."
// -> "4.6 Titolo (Generale F125 – 3.1). Penalità: X. Nota: Y."
export function compactPenaltyLine(line: string): string {
  const m = /^(\d+\.\d+ [^(]*\([^)]*\))\.\s(.*)$/.exec(line);
  if (!m) return line;
  const rest = m[2];
  const p = rest.indexOf("Penalità:");
  if (p < 0) return line;                      // voce senza "Penalità:" (es. 4.17): intera
  const tail = rest.slice(p).replace(/\s*Esempio:.*$/, "").trim();
  return `${m[1]}. ${tail}`;
}

export function regulationsForAi(regs: Reg[]): string {
  return [...regs].sort((a, b) => a.key.localeCompare(b.key)).map((r) => {
    let text = r.content;
    if (KEEP[r.key]) text = keepChapters(text, KEEP[r.key]);
    else if (r.key === "penalita") text = text.split("\n").map(compactPenaltyLine).join("\n");
    return `### ${r.title}${KEEP[r.key] ? ` (capitoli ${KEEP[r.key].join(", ")})` : ""}\n${text}`;
  }).join("\n\n---\n\n");
}
