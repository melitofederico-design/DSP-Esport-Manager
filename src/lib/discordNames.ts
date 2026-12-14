// Nome e cognome veri dal nome Discord (es. "Luca Rossi"); null per i nickname (DSP Lucche, GARLA_92…).
export function realName(t: string): string | null {
  const s = t.replace(/\s+/g, " ").trim();
  if (!/^[A-ZÀ-Ý][a-zà-ÿ']+( [A-ZÀ-Ý][a-zà-ÿ']+){1,3}$/.test(s)) return null;
  if (/^(DSP|TST|TMR|OD|HW)\b/i.test(s)) return null;
  return s;
}
