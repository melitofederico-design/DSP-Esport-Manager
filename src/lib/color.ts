// Sceglie testo scuro o chiaro in base al colore di sfondo (contrasto WCAG), così il nome
// del pilota resta leggibile su qualunque colore di vettura.
function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function textOn(background: string | null | undefined): string | undefined {
  if (!background || !/^#?[0-9a-f]{6}$/i.test(background.trim())) return undefined;
  const l = luminance(background);
  const withDark = (l + 0.05) / (luminance("#111317") + 0.05);
  const withLight = 1.05 / (l + 0.05);
  return withDark >= withLight ? "#111317" : "#ffffff";
}
