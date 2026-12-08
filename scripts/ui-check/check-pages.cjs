// Controllo automatico delle pagine (staff e area piloti), come telefono e come computer.
// Apre l'app con un Supabase FINTO (dati di mock-data.cjs: niente database vero, niente segreti),
// visita ogni voce del menu, fa uno screenshot e cerca i problemi.
//
// Bloccanti (il controllo diventa rosso):
//   - errori JavaScript nella pagina, o la pagina mostra "Questa pagina ha avuto un problema";
//   - pagina più larga dello schermo, o elementi che escono a destra fuori da tabelle/zone che scorrono;
//   - pagina rimasta vuota.
// Solo segnalati (avvisi): bersagli piccoli per il dito, testo minuscolo, testo tagliato.
// Poi ripassa le pagine (come computer) con l'app in inglese e segnala i testi rimasti in italiano.
//
// Uso: node scripts/ui-check/check-pages.cjs <cartella-uscita> [indirizzo]   (default http://localhost:1420/)
// L'app va avviata con VITE_SUPABASE_URL=https://example.supabase.co (vedi workflow "Controllo pagine").
const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");
const { makeData } = require("./mock-data.cjs");

const [, , OUT = "ui-check-out", BASE = "http://localhost:1420/"] = process.argv;
fs.mkdirSync(OUT, { recursive: true });

// sessione finta già "connessa": il client Supabase la legge dal localStorage
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const EXP = Math.floor(Date.now() / 1000) + 3600;
const JWT = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", role: "authenticated", exp: EXP, aud: "authenticated" })}.x`;
const USER = { id: "u1", aud: "authenticated", role: "authenticated", email: "admin@test.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01" };
const SESSION = JSON.stringify({ access_token: JWT, refresh_token: "r", expires_at: EXP, expires_in: 3600, token_type: "bearer", user: USER });

// Risponde al posto di Supabase, con i dati finti
async function mockSupabase(page, { DB, RPC }) {
  await page.route("https://example.supabase.co/**", async (r) => {
    const u = new URL(r.request().url());
    const method = r.request().method();
    const accept = r.request().headers()["accept"] || "";
    if (u.pathname.startsWith("/auth/")) return r.fulfill({ json: USER });
    if (u.pathname.startsWith("/functions/")) return r.fulfill({ json: [] });
    if (u.pathname.startsWith("/realtime/")) return r.abort();
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      let body = null;
      try { body = r.request().postDataJSON(); } catch { /* nessun corpo */ }
      return r.fulfill({ json: RPC[fn] ? RPC[fn](body) : /^pilota_/.test(fn) ? null : [] });
    }
    if (method !== "GET") return r.fulfill({ json: [] });
    let rows = DB[u.pathname.split("/").pop()] ?? [];
    for (const [k, v] of u.searchParams) {
      if (v.startsWith("eq.")) rows = rows.filter((x) => String(x[k]) === v.slice(3));
      if (v.startsWith("in.(")) { const set = v.slice(4, -1).split(",").map((s) => s.replace(/"/g, "")); rows = rows.filter((x) => set.includes(String(x[k]))); }
    }
    if (accept.includes("vnd.pgrst.object")) {
      return rows.length ? r.fulfill({ json: rows[0] }) : r.fulfill({ status: 406, json: { code: "PGRST116", message: "0 rows", details: "", hint: "" } });
    }
    return r.fulfill({ json: rows });
  });
}

// Controlli sulla pagina aperta (eseguiti dentro il browser)
function inspect(page, phone) {
  return page.evaluate((phone) => {
    const vw = document.documentElement.clientWidth;
    const out = { overflowPage: 0, wide: [], smallTargets: [], tinyText: [], clipped: [], crashed: false, empty: false };
    out.overflowPage = Math.max(0, document.scrollingElement.scrollWidth - vw);
    const desc = (el) => {
      const t = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
      const cls = el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
      return `${el.tagName.toLowerCase()}${cls}${t ? ` «${t}»` : ""}`;
    };
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const inScroller = (el) => {
      for (let a = el.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll)/.test(s.overflowX) && a.scrollWidth > a.clientWidth) return true; }
      return false;
    };
    const main = document.querySelector("main.content") || document.body;
    out.crashed = !!main.querySelector(".page-error");
    out.empty = main.innerText.trim().length < 15;
    for (const el of main.querySelectorAll("*")) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && !inScroller(el) && out.wide.length < 6 && !el.closest(".modal")) out.wide.push(`${desc(el)} (esce di ${Math.round(r.right - vw)}px)`);
      if (phone && el.matches("button, a, select, input:not([type=hidden]), [role=tab]") && (r.height < 36 || r.width < 36) && out.smallTargets.length < 8) {
        // una casella dentro un'etichetta grande si tocca dall'etichetta: va bene
        const label = el.closest("label");
        const lr = label && label.getBoundingClientRect();
        if (!(lr && lr.height >= 36)) out.smallTargets.push(`${desc(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
        const s = getComputedStyle(el);
        const size = parseFloat(s.fontSize);
        if (size < (phone ? 11 : 10) && out.tinyText.length < 5) out.tinyText.push(`${desc(el)} ${size}px`);
        if (s.overflow === "hidden" && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== "ellipsis" && out.clipped.length < 5) out.clipped.push(desc(el));
      }
    }
    return out;
  }, phone);
}

// Testi rimasti in italiano con l'app in inglese (esclusi i dati e ciò che è segnato translate="no")
function italianLeft(page) {
  return page.evaluate(() => {
    const IT = /(^|[^a-zà-ù])(il|della|delle|degli|dei|nella|nel|alla|alle|sono|è|non|anche|ancora|nessun[oa]?|tutt[ie]|gara|gare|pilota|piloti|segnalazion[ei]|giudic[ei]|squadra|stagione|classifica|risultati|salva|annulla|elimina|modifica|aggiungi|chiudi|scegli|carica|mostra|pubblica|invia|indisponibilità|assenz[ae]|sostitut[oi]|penalità|patente|impostazioni|caricamento|prossim[ae]|ultim[oa])(?=$|[^a-zà-ù])/i;
    const out = new Set();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = (n.nodeValue || "").replace(/\s+/g, " ").trim();
      const el = n.parentElement;
      if (!t || !el || el.closest("[translate=no], script, style, textarea, code, pre")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (IT.test(t)) out.add(t.slice(0, 90));
    }
    return [...out].slice(0, 12);
  });
}

async function checkArea(browser, who, report, lang = "it") {
  const data = makeData(who);
  // la lingua salvata nel profilo vince su quella del dispositivo: deve essere la stessa, se no l'app si ricarica
  for (const p of data.DB.profiles ?? []) p.language = lang;
  const all = [["telefono", { ...devices["Pixel 7"] }], ["computer", { viewport: { width: 1366, height: 860 } }]];
  for (const [device, opts] of lang === "en" ? all.slice(1) : all) {
    const phone = device === "telefono";
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    await mockSupabase(page, data);
    await page.addInitScript(([s, lang]) => { localStorage.setItem("sb-example-auth-token", s); localStorage.setItem("dsp.lang", lang); }, [SESSION, lang]);
    await page.goto(BASE, { waitUntil: "networkidle" });
    const sel = ".sidebar button.nav-item:not(.nav-group-head), .sidebar a.nav-item";
    const labels = await page.$$eval(sel, (els) => els.map((e) => e.textContent.trim()).filter(Boolean));
    if (labels.length === 0) {
      report.push({ who, device, lang, italian: [], page: "(menu)", title: "", file: "", errors: [...errors, "Menu vuoto: l'app non si è aperta"], overflowPage: 0, wide: [], smallTargets: [], tinyText: [], clipped: [], crashed: false, empty: true });
      await page.screenshot({ path: path.join(OUT, `${who}-${device}-avvio.png`), fullPage: true });
      await ctx.close();
      continue;
    }
    const pages = ["(home)", ...labels.filter((l, i) => labels.indexOf(l) === i)];
    for (const [i, label] of pages.entries()) {
      const e0 = errors.length;
      if (label !== "(home)") {
        await page.evaluate(([label, sel]) => { [...document.querySelectorAll(sel)].find((x) => x.textContent.trim() === label)?.click(); }, [label, sel]);
      }
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(700);
      await page.evaluate(() => window.scrollTo(0, 0));
      const title = await page.locator("main h2").first().innerText({ timeout: 500 }).catch(() => "");
      const res = await inspect(page, phone);
      const italian = lang === "en" ? await italianLeft(page) : [];
      const file = `${lang === "en" ? "en-" : ""}${who}-${device}-${String(i).padStart(2, "0")}-${label.replace(/[^a-z0-9]+/gi, "_").slice(0, 30)}.png`;
      await page.screenshot({ path: path.join(OUT, file), fullPage: true });
      report.push({ who, device, lang, italian, page: label, title, file, errors: errors.slice(e0), ...res });
    }
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  const report = [];
  try {
    for (const who of ["staff", "pilota"]) await checkArea(browser, who, report);
    for (const who of ["staff", "pilota"]) await checkArea(browser, who, report, "en");
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));

  const blocking = (r) => [
    ...r.errors.map((x) => `errore JavaScript: ${x}`),
    r.crashed ? "la pagina mostra «Questa pagina ha avuto un problema»" : "",
    r.empty ? "pagina vuota" : "",
    r.overflowPage ? `pagina più larga dello schermo di ${r.overflowPage}px` : "",
    ...r.wide.map((x) => `esce dallo schermo: ${x}`),
  ].filter(Boolean);
  const warnings = (r) => [...r.smallTargets.map((x) => `piccolo da toccare: ${x}`), ...r.tinyText.map((x) => `testo minuscolo: ${x}`), ...r.clipped.map((x) => `testo tagliato: ${x}`), ...r.italian.map((x) => `in italiano: «${x}»`)];

  const lines = ["## Controllo pagine", "", `Pagine controllate: ${report.length} (staff e area piloti, telefono e computer, poi computer in inglese).`, ""];
  let failed = 0;
  for (const r of report) {
    const b = blocking(r), w = warnings(r);
    if (b.length) failed++;
    const head = `${b.length ? "❌" : w.length ? "⚠️" : "✅"} ${r.who} · ${r.device}${r.lang === "en" ? " · inglese" : ""} · ${r.page}${r.title ? ` → ${r.title}` : ""}`;
    console.log(head);
    for (const x of b) console.log(`   ✗ ${x}`);
    for (const x of w) console.log(`   · ${x}`);
    if (b.length || w.length) { lines.push(`**${head}**`); for (const x of b) lines.push(`- ✗ ${x}`); for (const x of w) lines.push(`- ${x}`); lines.push(""); }
  }
  lines.push(failed ? `**${failed} pagine con problemi bloccanti.** Gli screenshot sono negli "Artifacts" di questa esecuzione.` : "Nessun problema bloccante.");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  console.log(failed ? `\n${failed} pagine con problemi bloccanti.` : "\nNessun problema bloccante.");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
