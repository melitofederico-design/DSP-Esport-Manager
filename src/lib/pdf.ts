// PDF semplice fatto di immagini, una pagina per immagine (JPEG). Serve dove non c'è la stampa:
// la WebView dell'app Android non apre la finestra "Stampa / Salva come PDF".
// Le pagine sono larghe come un A4 e alte quanto serve all'immagine (niente tagli a metà tabella).

export type PdfPage = { jpeg: Uint8Array; width: number; height: number };   // dimensioni in pixel

const A4_WIDTH = 595.28;   // punti

export function imagesToPdf(pages: PdfPage[]): Uint8Array {
  if (pages.length === 0) throw new Error("Nessuna pagina da mettere nel PDF");
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];       // posizione di ogni oggetto (per la tabella xref)
  let length = 0;
  const push = (b: Uint8Array) => { chunks.push(b); length += b.length; };
  const text = (s: string) => push(enc.encode(s));
  const obj = (n: number, body: () => void) => { offsets[n] = length; text(`${n} 0 obj\n`); body(); text("\nendobj\n"); };

  // oggetti: 1 catalogo, 2 elenco pagine, poi per ogni pagina: pagina, immagine, contenuto
  const pageObj = (i: number) => 3 + i * 3;
  text("%PDF-1.4\n%âãÏÓ\n");
  obj(1, () => text("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => text(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(" ")}] >>`));
  pages.forEach((p, i) => {
    const w = A4_WIDTH, h = Math.round((A4_WIDTH * p.height / p.width) * 100) / 100;
    const n = pageObj(i);
    obj(n, () => text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`));
    obj(n + 1, () => {
      text(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      text("\nendstream");
    });
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(n + 2, () => text(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const count = 3 + pages.length * 3;
  const xref = length;
  text(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) text(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  text(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
