// Estrae dai sorgenti (src/**/*.tsx, *.ts) i testi dell'interfaccia in italiano.
// Usato dal test src/lib/i18n-coverage.test.ts: ogni testo trovato deve avere la traduzione inglese
// in src/lib/i18n-en.ts, oppure stare in scripts/i18n/keep.json (testi che restano in italiano apposta:
// messaggi pubblicati su Discord, nomi di gare e circuiti, testi interni).
// Uso a mano: node scripts/i18n/extract.cjs  → stampa JSON { texts: [{ text, file, line, template }] }
const ts = require("typescript");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..", "src");
// parole italiane frequenti: un testo senza nessuna di queste (e senza accenti) non è considerato interfaccia
const IT = /\b(il|lo|la|le|gli|un|una|di|del|della|dei|delle|da|dal|in|nel|nella|negli|nelle|nei|agli|dagli|sugli|ultim[oaie]|prim[oaie]|ore|minuti|giorni|fa|adesso|mai|tutto|niente|nulla|uno|due|tre|vedi|serve|servono|deve|può|possono|risposte?|importazion[ei]|versione|scuderi[ae]|vittori[ae]|podi|pole|giri|sosta|soste|iscritt[oi]|iscrizion[ei]|con|per|su|sul|non|che|è|e|o|al|alla|ai|questo|questa|sono|ha|hanno|ancora|tutti|tutte|nessun[oa]?|gara|gare|pilota|piloti|squadra|categoria|stagione|giro|tempo|punti|classifica|risultati|segnalazion[ei]|salva|annulla|elimina|modifica|aggiungi|chiudi|apri|carica|cerca|nuov[oa]|attiv[oa]|scegli|sceglie|indietro|avanti|conferma|errore|caricamento|nome|note|data|ora|giorno|settimana|mese|anno|sì|no|vuoto|mostra|nascondi|pubblica|invia|copia|scarica|stampa|accedi|esci|ricarica|aggiorna|utente|utenti|giudic[ei]|decisione|penalità|assenz[ae]|sostitut[oi]|campionato|calendario|evento|eventi|messaggio|immagine|tabella|totale|pagina|impostazioni|permessi|ruolo|squadre|costruttori|qualifica|qualifiche|patente|reclam[oi]|ricors[oi]|comunicat[oi]|indisponibilità|salute|sistema|controll[oi]|nessuna|dopo|prima|oggi|ieri|domani|quando|dove|come|cosa|perché|solo|anche|ogni|tra|fra|sotto|sopra|qui|già|più|meno)\b/i;
const ACCENT = /[àèéìòù]/i;
// forme tipiche dell'italiano (participi, -zione, -mente, apostrofi come dell'/l'/un')
const MORPH = /\b[a-z]{2,}(zion[ei]|mente|at[oaie]|it[oaie]|ut[oaie])\b|\b(dell|all|nell|dall|sull|l|un|c|po)'/i;
function extract() {
const files = [];
(function scan(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) scan(p);
    else if (/\.(tsx?|)$/.test(f.name) && !/\.test\.ts$|i18n-en\.ts$|\.d\.ts$/.test(f.name)) files.push(p);
  }
})(ROOT);


const out = [];
const add = (text, file, node, template = false) => {
  const core = text.replace(/\s+/g, " ").trim();
  if (!core || !/[A-Za-zÀ-ÿ]{2}/.test(core)) return;
  if (!IT.test(core) && !ACCENT.test(core) && !MORPH.test(core) && !/^[A-ZÀ-Ý][a-zà-ÿ]+( [a-zà-ÿ]+)*[.:!?]?$/.test(core)) return;
  // codice, percorsi, classi CSS, SQL, chiavi
  if (/^[a-z_]+(\.[a-z_]+)+$|^[a-z0-9_-]+$|^\/|^https?:|[{}<>=]|^select |^[a-z]+:[a-z]/.test(core) && !/ /.test(core)) return;
  if (/^(select|insert|update|delete) /i.test(core) || /\b(var\(--|rgba?\(|px\b|grid-|flex)/.test(core)) return;
  const sf = node.getSourceFile();
  const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  out.push({ text: core, file: path.relative(path.join(ROOT, ".."), file), line, template });
};

const SKIP_CALLS = /^(console\.\w+|require|import|from|eq|neq|in|select|order|rpc|channel|on|invoke|from|ilike|like|is|match|filter|setItem|getItem|removeItem|querySelector|querySelectorAll|addEventListener|createElement|setAttribute|getAttribute|startsWith|endsWith|includes|split|replace|test|exec|RegExp|localeCompare|padStart|toLocaleString|Intl\.\w+|new Intl\.\w+)$/;
const SKIP_ATTRS = new Set(["className", "key", "id", "type", "name", "href", "src", "to", "value", "htmlFor", "role", "inputMode", "autoComplete", "accept", "rel", "target", "style", "lang", "pattern", "step", "min", "max", "kind", "icon", "tone", "variant", "size", "width", "height", "colSpan", "rowSpan", "translate", "data-testid", "method", "mode"]);

for (const file of files) {
  const src = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isJsxText(node)) { add(node.getText(), file, node); return; }
    if (ts.isJsxAttribute(node) && SKIP_ATTRS.has(node.name.getText())) return;
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText();
      const last = callee.split(".").pop();
      if (SKIP_CALLS.test(callee) || SKIP_CALLS.test(last)) return;
    }
    if (ts.isBinaryExpression(node) && /^(===|!==|==|!=)$/.test(node.operatorToken.getText())) return;
    if (ts.isCaseClause(node)) { node.statements.forEach(visit); return; }
    if (ts.isPropertyAssignment(node) && /^(className|key|id|type|kind|icon|tone|style|color|status|role|code|value)$/.test(node.name.getText())) return;
    if (ts.isElementAccessExpression(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) return;
      add(node.text, file, node); return;
    }
    if (ts.isTemplateExpression(node)) {
      let s = node.head.text, i = 0;
      for (const sp of node.templateSpans) { s += `{${i++}}` + sp.literal.text; }
      add(s, file, node, true);
      node.templateSpans.forEach((sp) => visit(sp.expression));
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}
return out;
}
// Sembra italiano? (usato anche dal test sul testo già tradotto: non deve restare italiano)
// (parole che in inglese non esistono: "in", "a", "no"… non contano)
const STILL_IT = /(^|[^a-zà-ù])(della|delle|degli|dello|nella|nelle|negli|nello|sono|è|non|anche|ancora|nessun[oa]?|tutt[ieoa]|gara|gare|pilota|piloti|segnalazion[ei]|adesso|ultim[oaie]|stagione|squadra|classifica|il|gli|che|con|del|dei|alla|alle|per|pubblicat[oaie]|controllat[oaie]|convalidar[e]?|aggiornament[oi])(?=$|[^a-zà-ù])|[a-z]+(zion[ei]|mente)\b|\b(dell|all|nell|l|un)'|[àèìòù]/i;
const looksItalian = (t) => STILL_IT.test(t);
module.exports = { extract, looksItalian };
if (require.main === module) process.stdout.write(JSON.stringify({ texts: extract() }, null, 1));
