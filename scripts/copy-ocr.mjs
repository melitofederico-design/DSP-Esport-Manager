// Copia nella cartella public i file del riconoscimento testo (Tesseract) presi da node_modules,
// così l'app li usa in locale, senza scaricare nulla da internet.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const out = join("public", "ocr");
mkdirSync(out, { recursive: true });

const worker = join("node_modules", "tesseract.js", "dist", "worker.min.js");
if (!existsSync(worker)) throw new Error("tesseract.js non installato: esegui npm install");
copyFileSync(worker, join(out, "worker.min.js"));

const core = join("node_modules", "tesseract.js-core");
let n = 0;
for (const f of readdirSync(core)) {
  if (/^tesseract-core.*\.(wasm\.js|wasm|js)$/.test(f)) { copyFileSync(join(core, f), join(out, f)); n++; }
}
if (n === 0) throw new Error("File di tesseract.js-core non trovati");
console.log(`OCR: copiati worker e ${n} file del motore in public/ocr`);
