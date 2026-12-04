// Funzione server "segnalazioni-sync": legge le risposte del modulo Google
// (quello già in uso per le segnalazioni) e le trasforma automaticamente in
// segnalazioni/difese vere in Race Control, pronte per i giudici (con l'AI)
// esattamente come oggi. Il modulo non cambia per i piloti.
// - chiamata ogni 10 minuti dal database (codice interno x-dsp-cron)
// - oppure dall'app con "Controlla adesso" (permesso Race Control → Crea)
// Ogni categoria ha il proprio foglio (dsp.categories.report_sheet_id/gid);
// categorie senza foglio configurato vengono saltate. Le risposte già lette
// non vengono reimportate (stessa impronta "import_key" usata dall'importazione
// manuale via CSV, cosicché le due si accordano sulle stesse righe).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// ---------------------------------------------------------------------------
// 1) Abbinamento "tollerante" nome pilota (porting di src/lib/match.ts)
// ---------------------------------------------------------------------------
const MAP: Record<string, string> = { "0": "o", "1": "i", l: "i", "3": "s", "5": "s", "8": "s", "9": "s", "4": "a", "2": "z", "6": "g", "7": "t", "|": "i" };
function norm(s: string): string {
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
function similarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  let s = 1 - lev(x, y) / Math.max(x.length, y.length);
  if (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))) s = Math.max(s, 0.9);
  return s;
}
type Candidate = { text: string; value: string };
function bestMatch(text: string, cands: Candidate[]): { value: string | null; score: number; second: number } {
  let best: string | null = null, score = 0, second = 0;
  const seen = new Map<string, number>();
  for (const c of cands) {
    const s = similarity(text, c.text);
    if (s > (seen.get(c.value) ?? -1)) seen.set(c.value, s);
  }
  for (const [v, s] of seen) {
    if (s > score) { second = score; score = s; best = v; } else if (s > second) second = s;
  }
  return { value: best, score, second };
}

// ---------------------------------------------------------------------------
// 2) Impronta di una riga (porting di src/lib/csv.ts, stesso algoritmo:
//    così una risposta già importata a mano via CSV non viene duplicata)
// ---------------------------------------------------------------------------
function rowKey(cells: string[]): string {
  const s = cells.map((c) => c.trim()).join("␟");
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = (h1 * 33) ^ c; h2 = (h2 * 33) ^ c;
  }
  return `csv-${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}-${s.length}`;
}

// ---------------------------------------------------------------------------
// 3) Account di servizio Google: scambio del JSON per un token di accesso
// ---------------------------------------------------------------------------
type ServiceAccount = { client_email: string; private_key: string; token_uri?: string };

async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const b64 = pem.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return await crypto.subtle.importKey("pkcs8", raw, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}
function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const key = await importPrivateKey(sa.private_key);
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const signingInput = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/spreadsheets.readonly", aud: tokenUri, exp: now + 3600, iat: now,
  }))}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  const res = await fetch(tokenUri, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=${encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${signingInput}.${b64url(sig)}`,
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`Google OAuth: ${data.error_description || data.error || res.status}`);
  return data.access_token as string;
}

// ---------------------------------------------------------------------------
// 4) Lettura del foglio (Google Sheets API v4)
// ---------------------------------------------------------------------------
async function sheetTitle(token: string, spreadsheetId: string, gid: string): Promise<string> {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(`Google Sheets: ${data.error?.message || res.status}`);
  const sheet = (data.sheets ?? []).find((s: { properties?: { sheetId?: number } }) => String(s.properties?.sheetId) === String(gid));
  if (!sheet) throw new Error(`foglio con gid ${gid} non trovato`);
  return sheet.properties.title as string;
}
async function sheetValues(token: string, spreadsheetId: string, title: string): Promise<string[][]> {
  const range = encodeURIComponent(`${title}!A1:Z20000`);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(`Google Sheets: ${data.error?.message || res.status}`);
  return (data.values ?? []) as string[][];
}

// ---------------------------------------------------------------------------
// 5) Colonne del modulo (intestazioni confermate su F1 e F2, 23/11/2026)
// ---------------------------------------------------------------------------
const COLS: Record<string, RegExp> = {
  timestamp: /informazioni cronologiche/i,
  externalId: /id generato/i,
  tipo: /tipo di invio/i,
  idSegnalazione: /id segnalazione/i,
  round: /^round/i,
  involved: /piloti coinvolti/i,
  wildcard: /sostituto|wild ?card/i,
  sessione: /^sessione/i,
  infrazione: /tipo di infrazione/i,
  giro: /^giro/i,
  curva: /^curva/i,
  descrizione: /descrizione/i,
  materiale: /materiale/i,
};
function colMap(header: string[]): Partial<Record<string, number>> {
  const m: Partial<Record<string, number>> = {};
  const used = new Set<number>();
  for (const [key, re] of Object.entries(COLS)) {
    const i = header.findIndex((h, k) => !used.has(k) && re.test(h));
    if (i >= 0) { m[key] = i; used.add(i); }
  }
  return m;
}
function cell(row: string[], m: Partial<Record<string, number>>, key: string): string {
  const i = m[key];
  return i === undefined ? "" : (row[i] ?? "").trim();
}
function parseDate(t: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,T]*(\d{1,2})?:?(\d{2})?:?(\d{2})?/.exec(t);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)).toISOString();
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d.toISOString();
}
function sessionKindOf(s: string): string {
  if (/sprint/i.test(s)) return "sprint";
  if (/qualif/i.test(s)) return "qualifying";
  if (/gara|race/i.test(s)) return "race";
  return s ? "other" : "race";
}

// ID scritto a mano dal pilota nella risposta: "RP003", "rp 3", "RP-03" → "RP-0003"
function normRef(s: string): string {
  const m = /^rp\W*0*(\d{1,4})$/i.exec(s.trim());
  return m ? `RP-${m[1].padStart(4, "0")}` : s.trim();
}

type NewReport = Record<string, unknown> & { import_key: string };
type NewDefense = Record<string, unknown> & { import_key: string; _idSegnalazione: string; _idSegnalazioneRaw: string };

// ---------------------------------------------------------------------------
// 6) Ciclo principale
// ---------------------------------------------------------------------------
async function sync(db: ReturnType<typeof createClient>) {
  const report: string[] = [];
  const { data: st } = await db.from("segnalazioni_settings").select("*").eq("id", 1).single();
  if (!st?.auto_import) {
    await db.from("segnalazioni_settings").update({ last_import_at: new Date().toISOString(), last_import_result: "importazione automatica spenta" }).eq("id", 1);
    return { ok: true, report: ["importazione automatica spenta"] };
  }

  const saRaw = Deno.env.get("GOOGLE_SHEETS_SERVICE_ACCOUNT");
  if (!saRaw) { report.push("secret GOOGLE_SHEETS_SERVICE_ACCOUNT non impostato"); await finish(db, report); return { ok: false, report }; }
  let sa: ServiceAccount;
  try { sa = JSON.parse(saRaw); } catch { report.push("GOOGLE_SHEETS_SERVICE_ACCOUNT non è un JSON valido"); await finish(db, report); return { ok: false, report }; }

  const { data: cats } = await db.from("categories").select("id, code, championship_id, report_sheet_id, report_sheet_gid").not("report_sheet_id", "is", null);
  if (!cats?.length) { report.push("nessuna categoria ha un foglio configurato"); await finish(db, report); return { ok: true, report }; }

  let token: string;
  try { token = await getAccessToken(sa); } catch (e) { report.push(`autenticazione Google: ${(e as Error).message}`); await finish(db, report); return { ok: false, report }; }

  const { data: drivers } = await db.from("drivers").select("id, nickname");
  const { data: aliases } = await db.from("driver_aliases").select("alias, driver_id");
  const driverCands: Candidate[] = [
    ...(drivers ?? []).map((d: { id: string; nickname: string }) => ({ text: d.nickname, value: d.id })),
    ...(aliases ?? []).map((a: { alias: string; driver_id: string }) => ({ text: a.alias, value: a.driver_id })),
  ];
  const findDriver = (name: string): string | null => {
    if (!name) return null;
    const m = bestMatch(name, driverCands);
    return m.score >= 0.75 && m.score - m.second >= 0.08 ? m.value : null;
  };

  // segnalazioni già note (da run precedenti), per collegare le risposte
  const { data: existing } = await db.from("incident_reports").select("id, code, external_id, import_key, status, version, form_version");
  const knownKeys = new Set<string>((existing ?? []).map((r: { import_key: string | null }) => r.import_key ?? "").filter(Boolean));
  const edited: string[] = [];
  // Segnalazioni modificate nel modulo dopo l'importazione (migrazione 0053): si aggiornano da sole
  // se nell'app nessuno le ha toccate (stessa versione scritta dal modulo, ancora aperte, senza decisioni).
  const { data: decided } = await db.from("decisions").select("report_id").not("report_id", "is", null);
  const hasDecision = new Set<string>((decided ?? []).map((d: { report_id: string }) => d.report_id));
  type Existing = { id: string; status: string; version: number; form_version: number | null };
  const byExtRow = new Map<string, Existing>();
  for (const r of existing ?? []) if (r.external_id) byExtRow.set(String(r.external_id).toLowerCase(), r as Existing);
  const updates: { row: Existing; rawExtId: string; fields: Record<string, unknown> }[] = [];
  const byExternal = new Map<string, string>(), byCode = new Map<string, string>();
  for (const r of existing ?? []) {
    if (r.external_id) byExternal.set(String(r.external_id).toLowerCase(), r.id as string);
    if (r.code) byCode.set(String(r.code).toLowerCase(), r.id as string);
  }

  const newReports: NewReport[] = [];
  const newDefenses: NewDefense[] = [];
  const seenExternal = new Set<string>();
  let found = 0;

  for (const cat of cats) {
    try {
      const { data: season } = await db.from("seasons").select("id").eq("championship_id", cat.championship_id).eq("status", "active").maybeSingle();
      const { data: events } = season
        ? await db.from("events").select("id, round_number").eq("category_id", cat.id).eq("season_id", season.id).eq("kind", "race")
        : { data: [] as { id: string; round_number: number | null }[] };

      const title = await sheetTitle(token, cat.report_sheet_id as string, cat.report_sheet_gid as string);
      const rows = await sheetValues(token, cat.report_sheet_id as string, title);
      if (rows.length < 2) { report.push(`${cat.code}: nessuna risposta nel foglio`); continue; }
      const map = colMap(rows[0]);
      const data = rows.slice(1).filter((r) => r.some((x) => (x ?? "").trim() !== ""));
      found += data.length;

      data.forEach((row, i) => {
        // righe di separazione messe a mano nel foglio ("ROUND 8 - AUSTRALIA" nella prima colonna): non sono risposte
        if (/^round\b/i.test(cell(row, map, "timestamp"))) return;
        const key = rowKey(row);
        const tipo = cell(row, map, "tipo").toLowerCase();
        const isDefense = /rispost/i.test(tipo);
        const media = cell(row, map, "materiale").split(/[\s,;]+/).filter((x) => x.startsWith("http"));
        const date = parseDate(cell(row, map, "timestamp"));
        // Ogni foglio genera i propri ID (es. "RP-0001") indipendentemente dagli altri: li teniamo
        // distinti anteponendo il codice della categoria, altrimenti F1 e F2 potrebbero collidere.
        const rawExtId = cell(row, map, "externalId");
        const extId = rawExtId ? `${cat.code}:${rawExtId}` : null;

        if (isDefense) {
          const rawRefId = normRef(cell(row, map, "idSegnalazione"));
          const refId = rawRefId ? `${cat.code}:${rawRefId}`.toLowerCase() : "";
          const names = cell(row, map, "involved");
          newDefenses.push({
            _idSegnalazione: refId, _idSegnalazioneRaw: rawRefId, driver_id: findDriver(names), author_name: names || null,
            text: cell(row, map, "descrizione") || null, media_urls: media, source: "import", import_key: key,
            ...(date ? { submitted_at: date } : {}),
          });
          return;
        }

        const rnd = parseInt(cell(row, map, "round").replace(/\D/g, ""), 10);
        const ev = (events ?? []).find((e: { round_number: number | null }) => e.round_number === rnd);
        if (!ev) { report.push(`${cat.code} riga ${i + 2} (${cell(row, map, "timestamp") || "senza data"}): round "${cell(row, map, "round")}" non trovato per la stagione attiva`); return; }

        const names = cell(row, map, "involved");
        const involved = names.split(/[,;/\n]+| e /).map((x) => findDriver(x.trim())).filter((x): x is string => !!x);
        const descParts = [cell(row, map, "descrizione")];
        const wc = cell(row, map, "wildcard");
        if (wc) descParts.push(`Sostituto/Wild card: ${wc}`);
        const infr = cell(row, map, "infrazione");
        if (infr) descParts.push(`Tipo di infrazione segnalato dal pilota: ${infr}`);

        const fields = {
          event_id: ev.id, session_kind: sessionKindOf(cell(row, map, "sessione")),
          involved_names: names || null, involved_driver_ids: [...new Set(involved)],
          lap: cell(row, map, "giro") || null, corner: cell(row, map, "curva") || null,
          description: descParts.filter(Boolean).join("\n\n") || null, media_urls: media,
          import_key: key, ...(date ? { submitted_at: date } : {}),
        };

        if (extId) {
          if (seenExternal.has(extId)) { report.push(`${cat.code} riga ${i + 2}: ID GENERATO "${rawExtId}" già usato in un'altra riga di questo foglio, riga saltata`); return; }
          seenExternal.add(extId);
          // Risposta già importata e poi modificata nel foglio (cambia l'impronta, non l'ID): non si
          // reimporta. Prima una sola riga così faceva fallire l'inserimento di TUTTE le nuove segnalazioni.
          if (byExternal.has(extId.toLowerCase())) {
            if (!knownKeys.has(key)) {
              const ex = byExtRow.get(extId.toLowerCase());
              if (ex && ex.status === "open" && ex.version === (ex.form_version ?? 1) && !hasDecision.has(ex.id)) updates.push({ row: ex, rawExtId, fields });
              else edited.push(rawExtId);
            }
            return;
          }
        }

        // Il modulo non ha una domanda dedicata a "chi sta segnalando": "PILOTI COINVOLTI" a volte
        // elenca solo il pilota segnalato, a volte anche chi segnala, senza distinguerli in modo
        // affidabile (controllato riga per riga sui dati reali il 23/11/2026). Non si inventa un
        // responsabile: reporter_name/reporter_driver_id restano vuoti finché DSP non decide come
        // identificarlo (es. domanda in più nel modulo, o indirizzo email raccolto da Google Forms).
        newReports.push({ ...fields, code: null, external_id: extId, reporter_name: null, reporter_driver_id: null, source: "import" });
      });
    } catch (e) {
      report.push(`${cat.code}: ${(e as Error).message}`);
    }
  }

  // Aggiornamento solo se la versione è ancora quella letta (nessuno l'ha cambiata nel frattempo);
  // il database alza la versione di 1, form_version la segue.
  const updated: string[] = [];
  for (const u of updates) {
    const { data: ok, error } = await db.from("incident_reports").update({ ...u.fields, form_version: u.row.version + 1 })
      .eq("id", u.row.id).eq("version", u.row.version).select("id");
    if (error || !ok?.length) edited.push(u.rawExtId); else updated.push(u.rawExtId);
  }
  if (updated.length) report.push(`segnalazioni aggiornate con le modifiche fatte nel modulo: ${updated.join(", ")}`);
  if (edited.length) report.push(`segnalazioni modificate nel modulo ma già lavorate nell'app (modifiche, decisioni o chiuse): non aggiornate, controllale a mano in Race Control: ${edited.join(", ")}`);

  let addedR = 0, addedD = 0;
  if (newReports.length) {
    const ins = await insertAll(db, "incident_reports", newReports, "id, code, external_id", report, "segnalazione");
    addedR = ins.length;
    for (const r of ins) {
      if (r.external_id) byExternal.set(String(r.external_id).toLowerCase(), r.id as string);
      if (r.code) byCode.set(String(r.code).toLowerCase(), r.id as string);
    }
  }

  if (newDefenses.length) {
    const resolved: NewDefense[] = [];
    for (const d of newDefenses) {
      const rep = byExternal.get(d._idSegnalazione) ?? byCode.get(d._idSegnalazioneRaw.toLowerCase());
      if (!rep) { report.push(`risposta con id "${d._idSegnalazioneRaw}" non collegata a nessuna segnalazione`); continue; }
      const { _idSegnalazione, _idSegnalazioneRaw, ...rest } = d;
      resolved.push({ ...rest, report_id: rep, import_key: d.import_key } as NewDefense);
    }
    if (resolved.length) addedD = (await insertAll(db, "report_defenses", resolved, "id", report, "risposta")).length;
  }

  if (st.discord_dm) await sendDms(db, report);

  report.unshift(`${found} risposte lette, ${addedR} nuove segnalazioni, ${addedD} nuove difese`);
  await finish(db, report);
  return { ok: true, report };
}

// ---------------------------------------------------------------------------
// 7) Messaggio privato su Discord ai piloti segnalati (migrazione 0052)
//    Il bot DSP scrive ai piloti coinvolti (ID utente Discord nella scheda pilota) che c'è una
//    segnalazione su di loro. Mai chi ha segnalato, mai la descrizione: solo gara, sessione, giro,
//    curva e codice per rispondere. Solo segnalazioni aperte degli ultimi 3 giorni, una volta sola.
// ---------------------------------------------------------------------------
const SESSION_LABEL: Record<string, string> = { race: "gara", sprint: "sprint", qualifying: "qualifica", other: "sessione" };
// deno-lint-ignore no-explicit-any
async function sendDms(db: any, report: string[]) {
  const token = Deno.env.get("DISCORD_BOT_TOKEN");
  if (!token) { report.push("messaggi Discord accesi ma manca il secret DISCORD_BOT_TOKEN"); return; }
  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  const { data: reps } = await db.from("incident_reports")
    .select("id, code, external_id, event_id, session_kind, lap, corner, involved_driver_ids")
    .is("discord_dm_at", null).eq("status", "open").gte("created_at", since).order("created_at").limit(30);
  if (!reps?.length) return;
  const ids = [...new Set(reps.flatMap((r: { involved_driver_ids: string[] | null }) => r.involved_driver_ids ?? []))];
  const { data: drv } = ids.length ? await db.from("drivers").select("id, discord_user_id").in("id", ids) : { data: [] };
  const discordOf = new Map<string, string>((drv ?? []).filter((d: { discord_user_id: string | null }) => d.discord_user_id)
    .map((d: { id: string; discord_user_id: string }) => [d.id, d.discord_user_id]));
  const auth = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  let sent = 0, noId = 0, failed = 0;
  for (const r of reps) {
    const { data: ev } = await db.from("events").select("title, round_number, category_id").eq("id", r.event_id).maybeSingle();
    const { data: cat } = ev?.category_id ? await db.from("categories").select("code").eq("id", ev.category_id).maybeSingle() : { data: null };
    const ref = r.external_id ? String(r.external_id).replace(/^[^:]*:/, "") : (r.code ?? "");
    const where = [SESSION_LABEL[r.session_kind] ?? "gara", r.lap ? `giro ${r.lap}` : "", r.corner ? `curva ${r.corner}` : ""].filter(Boolean).join(", ");
    const content = [
      `**DSP Race Control – ${cat?.code ?? ""} Round ${ev?.round_number ?? "?"} ${ev?.title ?? ""}**`.replace(/\s+/g, " "),
      `Sei indicato tra i piloti coinvolti in una segnalazione (${where}).${ref ? ` Codice: **${ref}**.` : ""}`,
      `Se vuoi dare la tua versione compila il modulo segnalazioni scegliendo "Risposta"${ref ? " e indicando questo codice" : ""}. La decisione spetta ai giudici.`,
      "_Messaggio automatico: non rispondere qui._",
    ].join("\n");
    const out: string[] = [];
    let retryLater = false;
    for (const did of new Set<string>(r.involved_driver_ids ?? [])) {
      const uid = discordOf.get(did);
      if (!uid) { noId++; out.push("senza ID Discord"); continue; }
      try {
        const ch = await fetch("https://discord.com/api/v10/users/@me/channels", { method: "POST", headers: auth, body: JSON.stringify({ recipient_id: uid }) });
        if (ch.status === 429) { retryLater = true; break; }
        const chan = await ch.json().catch(() => ({}));
        if (!ch.ok || !chan.id) throw new Error(`Discord ${ch.status}`);
        const m = await fetch(`https://discord.com/api/v10/channels/${chan.id}/messages`, { method: "POST", headers: auth, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) });
        if (m.status === 429) { retryLater = true; break; }
        // 50007 = il pilota non accetta messaggi privati (impostazioni privacy o non è nel server)
        if (!m.ok) { const e = await m.json().catch(() => ({})); throw new Error(e?.code === 50007 ? "messaggi privati chiusi" : `Discord ${m.status}`); }
        sent++; out.push("inviato");
      } catch (e) { failed++; out.push((e as Error).message); }
    }
    if (retryLater) { report.push("Discord: troppi messaggi, si riprova al prossimo controllo"); break; }
    await db.from("incident_reports").update({ discord_dm_at: new Date().toISOString(), discord_dm_result: out.join(", ") || "nessun pilota riconosciuto" }).eq("id", r.id);
  }
  if (sent || noId || failed) report.push(`Discord: ${sent} messaggi privati inviati${noId ? `, ${noId} piloti senza ID Discord` : ""}${failed ? `, ${failed} non consegnati` : ""}`);
}

// Inserisce tutte le righe insieme; se il database ne rifiuta una, le inserisce una per una,
// così una riga sbagliata non blocca le altre (e nel resoconto si vede quale).
// deno-lint-ignore no-explicit-any
async function insertAll(db: any, table: string, rows: Record<string, unknown>[], cols: string,
  report: string[], what: string): Promise<Record<string, unknown>[]> {
  const { data, error } = await db.from(table).upsert(rows, { onConflict: "import_key", ignoreDuplicates: true }).select(cols);
  if (!error) return (data ?? []) as Record<string, unknown>[];
  const out: Record<string, unknown>[] = [];
  for (const r of rows) {
    const one = await db.from(table).upsert([r], { onConflict: "import_key", ignoreDuplicates: true }).select(cols);
    if (one.error) report.push(`${what} ${String(r.external_id ?? r.author_name ?? r.import_key)} non inserita: ${one.error.message}`);
    else out.push(...((one.data ?? []) as Record<string, unknown>[]));
  }
  return out;
}

async function finish(db: ReturnType<typeof createClient>, report: string[]) {
  await db.from("segnalazioni_settings").update({ last_import_at: new Date().toISOString(), last_import_result: report.join(" · ") }).eq("id", 1);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });
  try {
    const cron = req.headers.get("x-dsp-cron");
    if (cron) {
      const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
      if (!p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
      return json(200, await sync(db));
    }
    const caller = createClient(url, anon, { db: { schema: "dsp" }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json(401, { error: "Non autenticato" });
    const { data: ok } = await caller.rpc("has_permission", { p_module: "race_control", p_action: "create" });
    if (ok !== true) return json(403, { error: "Serve il permesso Race Control → Crea" });
    return json(200, await sync(db));
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
