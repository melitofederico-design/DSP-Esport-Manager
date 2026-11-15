// Abbinamento "tollerante" tra il testo letto dal PNG e i nomi conosciuti.
// Le lettere/cifre che il riconoscimento confonde spesso (0/O, 1/I/l, 3/5/8/S, 2/Z...) contano come uguali.
const MAP: Record<string, string> = { "0": "o", "1": "i", l: "i", "3": "s", "5": "s", "8": "s", "9": "s", "4": "a", "2": "z", "6": "g", "7": "t", "|": "i" };

export function norm(s: string): string {
  return s.toLowerCase().split("").map((c) => MAP[c] ?? c).join("").replace(/[^a-z]/g, "");
}

function lev(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  let s = 1 - lev(x, y) / Math.max(x.length, y.length);
  // nome troncato o con un suffisso in più (es. CARLOORIGLIA95 / CARLOORIGLIA, RICKYRDV / DSP_RickyRDV)
  if (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))) s = Math.max(s, 0.9);
  return s;
}

export type Candidate<T> = { text: string; value: T };

export function bestMatch<T>(text: string, cands: Candidate<T>[]): { value: T | null; score: number; second: number } {
  let best: T | null = null, score = 0, second = 0;
  const seen = new Map<T, number>();
  for (const c of cands) {
    const s = similarity(text, c.text);
    if (s > (seen.get(c.value) ?? -1)) seen.set(c.value, s);
  }
  for (const [v, s] of seen) {
    if (s > score) { second = score; score = s; best = v; } else if (s > second) second = s;
  }
  return { value: best, score, second };
}
