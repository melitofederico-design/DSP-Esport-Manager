import { EN, EN_TEMPLATES } from "./i18n-en";

// Lingua dell'interfaccia: italiano (originale) o inglese.
// I testi dell'app sono scritti in italiano; in inglese vengono tradotti con il dizionario (i18n-en.ts).
// I dati (nomi, note, decisioni, regolamenti) non sono nel dizionario e restano come sono.
export type Lang = "it" | "en";
const KEY = "dsp.lang";

function stored(): Lang {
  try { return window.localStorage.getItem(KEY) === "en" ? "en" : "it"; } catch { return "it"; }
}
let lang: Lang = stored();
export const getLang = (): Lang => lang;

// Cambio lingua: si ricarica la pagina, così tutto riparte nella lingua scelta
export function setLang(l: Lang) {
  if (l === lang) return;
  try { window.localStorage.setItem(KEY, l); } catch { /* solo comodità */ }
  window.location.reload();
}

// ------------------------------------------------------------ traduzione di un testo
const exact = new Map<string, string>(Object.entries(EN));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const templates = EN_TEMPLATES
  .map(([it, en]) => {
    const parts = it.split(/\{(\d+)\}/);
    let re = "^";
    const order: number[] = [];
    parts.forEach((p, i) => { if (i % 2 === 0) re += esc(p); else { re += "([\\s\\S]*?)"; order.push(Number(p)); } });
    return { re: new RegExp(re + "$"), en, order, literal: it.replace(/\{\d+\}/g, "").length };
  })
  .sort((a, b) => b.literal - a.literal);   // prima i modelli più specifici

const hasLetters = /[A-Za-zÀ-ÿ]/;
export function tr(s: string): string {
  return lang === "en" ? toEnglish(s) : s;
}
// C'è una traduzione per questo testo? (usata dal test che controlla che nessun testo resti in italiano)
export function hasTranslation(s: string): boolean {
  const core = s.replace(/\s+/g, " ").trim();
  return exact.has(core) || templates.some((t) => t.re.test(core));
}
export const hasExact = (s: string) => exact.has(s.replace(/\s+/g, " ").trim());
export function toEnglish(s: string, depth = 0): string {
  if (!s || depth > 3) return s;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  const core = m[2].replace(/\s+/g, " ");
  if (!core || !hasLetters.test(core)) return s;
  const hit = exact.get(core);
  if (hit !== undefined) return m[1] + hit + m[3];
  for (const t of templates) {
    const r = t.re.exec(core);
    if (r) {
      const vals: Record<number, string> = {};
      t.order.forEach((n, i) => { vals[n] = toEnglish(r[i + 1], depth + 1); });
      return m[1] + t.en.replace(/\{(\d+)\}/g, (_, n) => vals[Number(n)] ?? "") + m[3];
    }
  }
  // elenchi uniti con " · " (es. "+5 s · -1 patente"): si traduce ogni pezzo
  if (core.includes(" · ")) {
    const parts = core.split(" · ").map((p) => toEnglish(p, depth + 1));
    if (parts.join(" · ") !== core) return m[1] + parts.join(" · ") + m[3];
  }
  return s;
}

// Tabelle esportate (immagini, Excel, CSV): titolo, colonne e celle di testo
export function trTable<T extends { title: string; subtitle?: string; columns: string[]; rows: (string | number | null)[][] }>(t: T): T {
  if (lang !== "en") return t;
  return { ...t, title: tr(t.title), subtitle: t.subtitle ? tr(t.subtitle) : t.subtitle, columns: t.columns.map((c) => tr(c)),
    rows: t.rows.map((r) => r.map((c) => (typeof c === "string" ? tr(c) : c))) };
}

// ------------------------------------------------------------ traduzione dello schermo
// Traduce i testi mostrati (anche quelli che cambiano dopo) e alcuni attributi.
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
const mine = new WeakMap<Node, string>();   // testo scritto dal traduttore (per non ritradurre)

function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName) || e.getAttribute("translate") === "no" || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
}
function doText(n: Text) {
  const v = n.nodeValue ?? "";
  if (mine.get(n) === v || skipped(n.parentElement)) return;
  const t = tr(v);
  if (t !== v) { mine.set(n, t); n.nodeValue = t; }
}
function doAttrs(el: Element) {
  if (skipped(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const done = el.getAttribute(`data-i18n-${a}`);
    if (done === v) continue;
    const t = tr(v);
    if (t !== v) { el.setAttribute(`data-i18n-${a}`, t); el.setAttribute(a, t); }
  }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  doAttrs(root as Element);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text); else doAttrs(n as Element);
  }
}

export function startTranslator() {
  document.documentElement.lang = lang;
  if (lang !== "en") return;
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") doText(m.target as Text);
      else if (m.type === "attributes") doAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // anche le finestre di conferma
  const confirm0 = window.confirm.bind(window);
  const alert0 = window.alert.bind(window);
  window.confirm = (m?: string) => confirm0(m === undefined ? m : tr(m));
  window.alert = (m?: string) => alert0(m === undefined ? m : tr(String(m)));
}
