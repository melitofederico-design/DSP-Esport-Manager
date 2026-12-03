// Punti da mostrare: con i punti ridotti (50% / 75%) possono avere decimali.
// Interi come prima ("25"), altrimenti all'italiana con al massimo 2 decimali ("18,75").
export function fmtPts(v: unknown): string {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return String(v ?? "");
  const r = Math.round(n * 100) / 100;   // somme in JavaScript: 14.25 + 9.5 non deve diventare 23.749999…
  return Number.isInteger(r) ? String(r) : r.toLocaleString("it-IT", { maximumFractionDigits: 2 });
}

// Fattori ammessi per una sessione
export const POINTS_FACTORS = [
  { value: 1, label: "Punti pieni" },
  { value: 0.75, label: "75% dei punti" },
  { value: 0.5, label: "50% dei punti" },
];
