// Funzione server "race-control-ai": aiuta i giudici a valutare una segnalazione.
// L'IA propone soltanto (testo + valori): il giudice accetta, modifica o ignora,
// poi registra sempre lui la decisione (DecisionForm). Nessuna decisione è mai
// presa o salvata da sola dall'IA.
//
// Tre azioni (campo "action" nel corpo della richiesta):
// - "suggest" (default): analisi + proposta di decisione precompilata per UN pilota coinvolto,
//   in JSON con i campi fissi descritti in PROPOSAL_FIELDS.
// - "message": un giudice scrive un messaggio nella chat della segnalazione, senza interpellare l'IA.
// - "ask": un giudice scrive un messaggio E lo gira all'IA, che risponde nella stessa chat,
//   vedendo tutta la conversazione precedente (non solo l'ultima domanda).
//
// Legge: testo della segnalazione e delle difese, decisioni passate simili nella stessa categoria,
// lo storico patente del pilota, il regolamento DSP (tabella dsp.regulations, modificabile dalla
// pagina Regolamenti) e le immagini allegate (fino a 4). I video e gli altri link restano link
// che il giudice apre da sé (nessun servizio gratuito usato qui li analizza).
//
// Servizi IA (30/11/2026, richiesta DSP: Google Gemini gratuito era quasi sempre sovraccarico;
// OpenRouter scartato perché chiede un limite di spesa sulla chiave):
// 1. Groq (principale) – GROQ_API_KEY, modello GROQ_MODEL, piano gratuito. Secondo il contratto di
//    Groq i contenuti inviati via API non vengono usati per allenare i modelli.
// 2. Google Gemini (riserva) – GEMINI_API_KEY, modello GEMINI_MODEL, piano gratuito. Nota per DSP:
//    con il piano gratuito Google può usare i contenuti inviati per migliorare i suoi prodotti
//    (scelta presa con DSP il 17/11/2026). Se la chiave manca, la riserva è spenta.
// Si passa alla riserva quando il principale è sovraccarico (429/5xx), non risponde in tempo o
// restituisce una risposta inutilizzabile. Le chiavi stanno solo nei secrets delle Edge Functions.
//
// Giudici per categoria (23/11/2026, richiesta DSP): un account può essere limitato a una o più
// categorie (tabella dsp.judge_categories). Questa funzione gira con la chiave di servizio e quindi
// NON passa dalle policy RLS: controlla a mano, come "caller" (con il token di chi chiama), se la
// categoria della segnalazione è permessa, chiamando dsp.category_allowed(...).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Modelli: per cambiarli basta modificare queste righe e ripubblicare la funzione
const GROQ_MODEL = "qwen/qwen3.8-27b"; // legge anche le immagini
const GEMINI_MODEL = "gemini-3.8-flash"; // riserva
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
const MAX_IMAGES = 4;

// Tempi: Supabase chiude la funzione dopo 150 secondi (errore 546, nell'app sembrava un blocco).
// Tutta la richiesta resta entro TIME_BUDGET_MS; il principale ha un tempo massimo per lasciare spazio alla riserva.
const TIME_BUDGET_MS = 110_000;
const PRIMARY_TIMEOUT_MS = { ask: 30_000, suggest: 45_000 }; // chat (risposte brevi) / suggerimento
const RESERVE_MIN_MS = 25_000;                                // tempo lasciato alla riserva
const MAX_RATE_WAIT_MS = 35_000;                              // attesa massima per il limite al minuto del principale

type Media = { url: string; mediaType: string; data: string };

async function fetchImage(url: string): Promise<Media | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.startsWith("image/")) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 5_000_000) return null; // non ingolfare la richiesta con file enormi
    let bin = "";
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return { url, mediaType: ct.split(";")[0], data: btoa(bin) };
  } catch { return null; }
}

const nick = (rows: { id: string; nickname: string }[], id: string | null) => rows.find((d) => d.id === id)?.nickname ?? "?";

// Registro eventi di sistema (pagina "Salute del sistema"): solo esiti tecnici (servizio, codici, tempi),
// mai testi delle segnalazioni o nomi. Se la scrittura non riesce non blocca nulla.
// deno-lint-ignore no-explicit-any
async function logEvent(db: any, level: "info" | "warning" | "error", message: string) {
  try { await db.from("system_events").insert({ source: "race-control-ai", level, message: message.slice(0, 500) }); } catch { /* ignora */ }
}

// Messaggi nel formato compatibile OpenAI (quello di Groq): testo + immagini solo nei messaggi dell'utente.
// Per Gemini vengono tradotti nel suo formato (toGeminiBody).
type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage = { role: "system" | "user" | "assistant"; content: string | Part[] };
type Provider = { name: string; url: string; key: string; models: string[]; label: string };
type AIResult = { ok: true; text: string; model: string; viaReserve: boolean } | { ok: false; error: string };

// Toglie eventuali parti di ragionamento rimaste nel testo ("<think>…</think>")
const stripThinking = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

// Messaggi in formato OpenAI -> richiesta Gemini (generateContent). Il sistema va in systemInstruction,
// "assistant" diventa "model", le immagini (data URL) diventano inlineData. In chat il ragionamento è "low"
// (più rapido); se il modello non lo accetta si riprova senza (vedi callProvider).
function toGeminiBody(messages: ChatMessage[], json: boolean, lowThinking: boolean): Record<string, unknown> {
  const sys = messages.filter((m) => m.role === "system").map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: typeof m.content === "string" ? [{ text: m.content }] : m.content.map((part) =>
      part.type === "text" ? { text: part.text } : (() => {
        const mm = /^data:([^;]+);base64,(.*)$/.exec(part.image_url.url);
        return mm ? { inlineData: { mimeType: mm[1], data: mm[2] } } : { text: part.image_url.url };
      })()),
  }));
  const generationConfig: Record<string, unknown> = {};
  if (json) generationConfig.responseMimeType = "application/json";
  if (lowThinking) generationConfig.thinkingConfig = { thinkingLevel: "low" };
  return { ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}), contents, ...(Object.keys(generationConfig).length ? { generationConfig } : {}) };
}

// Campi della proposta di decisione (il JSON che l'IA deve restituire per "suggest")
const PROPOSAL_FIELDS = `{"analisi": string (ragionamento in italiano con gli articoli del regolamento), "esito": "sanzione" o "nessuna_azione", "secondi_penalita": number o null, "posizioni_penalita": number intero o null, "punti_patente": number intero o null, "punti_classifica": number intero o null (positivi o negativi), "squalifica": boolean, "warning": boolean, "reprimenda": boolean, "ultima_posizione_prossimo_gp": boolean, "motivazione": string (breve, da usare come motivazione ufficiale), "confidenza": "bassa" o "media" o "alta"}`;

// Estrae l'oggetto JSON della proposta anche se il modello lo racchiude tra ``` o aggiunge testo intorno
export function parseProposal(text: string): Record<string, unknown> | null {
  const t = stripThinking(text);
  const candidates = [t, t.replace(/^```(?:json)?\s*|\s*```$/g, ""), t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)];
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === "object" && typeof v.analisi === "string" && typeof v.esito === "string") return v;
    } catch { /* prova il prossimo */ }
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const startedAt = Date.now();
  const remaining = () => TIME_BUDGET_MS - (Date.now() - startedAt);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const groqKey = Deno.env.get("GROQ_API_KEY");
    const geminiKey = Deno.env.get("GEMINI_API_KEY");

    // 1) Chi chiama?
    const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, db: { schema: "dsp" } });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json(401, { error: "Non autenticato" });

    const body = await req.json();
    const action = String(body.action ?? "suggest") as "suggest" | "message" | "ask";
    if (!["suggest", "message", "ask"].includes(action)) return json(400, { error: "Azione sconosciuta" });
    const reportId = String(body.report_id ?? "");
    if (!reportId) return json(400, { error: "report_id obbligatorio" });

    const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });

    // 2) La segnalazione esiste? Di che categoria è? Serve per TUTTE le azioni (controllo "giudice per categoria").
    const { data: report, error: rErr } = await db.from("incident_reports").select("*").eq("id", reportId).single();
    if (rErr || !report) return json(404, { error: "Segnalazione non trovata" });
    const { data: event } = await db.from("events").select("id, round_number, title, category_id, season_id").eq("id", report.event_id).single();
    const { data: categoryOk } = await caller.rpc("category_allowed", { p_category: event?.category_id ?? null });
    if (!categoryOk) return json(403, { error: "Questa segnalazione è di una categoria che il tuo account non può gestire." });

    // 3) Un messaggio semplice in chat (nessuna IA): basta il permesso di gestire Race Control.
    if (action === "message") {
      const { data: canChat } = await caller.rpc("has_permission", { p_module: "race_control", p_action: "create" });
      if (!canChat) return json(403, { error: "Serve il permesso Race Control → Crea per scrivere in chat" });
      const message = String(body.message ?? "").trim();
      if (!message) return json(400, { error: "Messaggio vuoto" });
      const authorName = (user.user_metadata?.display_name as string | undefined) ?? user.email ?? "Staff";
      const { data: row, error } = await db.from("race_control_chat")
        .insert({ report_id: reportId, author_kind: "staff", author_id: user.id, author_name: authorName, message })
        .select("*").single();
      if (error) return json(500, { error: error.message });
      return json(200, { chat_message: row });
    }

    // 4) "suggest" e "ask" servono entrambi i dati del caso. Per "suggest" serve anche un pilota coinvolto.
    const driverId = body.driver_id ? String(body.driver_id) : "";
    if (action === "suggest" && !driverId) return json(400, { error: "driver_id obbligatorio per il suggerimento" });

    const { data: canSuggest } = await caller.rpc("has_permission", { p_module: "penalties", p_action: "create" });
    if (!canSuggest) return json(403, { error: "Serve il permesso Penalità → Crea per usare l'IA (suggerimento o chat)" });
    if (action === "ask") {
      const { data: canChat } = await caller.rpc("has_permission", { p_module: "race_control", p_action: "create" });
      if (!canChat) return json(403, { error: "Serve il permesso Race Control → Crea per scrivere in chat" });
    }

    const providers: Provider[] = [];
    if (groqKey) providers.push({ name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: groqKey, models: [GROQ_MODEL], label: `Groq · ${GROQ_MODEL}` });
    if (geminiKey) providers.push({ name: "gemini", url: `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, key: geminiKey, models: [GEMINI_MODEL], label: `Gemini · ${GEMINI_MODEL}` });
    if (!providers.length) return json(500, { error: "Chiave IA non configurata: aggiungi GROQ_API_KEY (e, come riserva, GEMINI_API_KEY) nei secrets delle Edge Functions su Supabase." });

    const { data: defenses } = await db.from("report_defenses").select("*").eq("report_id", reportId).order("submitted_at");
    // segnalazioni anonime (regola DSP): chi segnala non è una parte in causa e non va nominato
    const involvedIds: string[] = [...(report.involved_driver_ids ?? [])].filter(Boolean);
    const { data: driversRows } = await db.from("drivers").select("id, nickname").in("id", [...new Set([...involvedIds, ...(driverId ? [driverId] : [])])]);
    const drivers = (driversRows ?? []) as { id: string; nickname: string }[];
    if (action === "suggest" && !drivers.some((d) => d.id === driverId)) return json(400, { error: "Il pilota scelto non è coinvolto in questa segnalazione" });

    const { data: regs } = await db.from("regulations").select("key,title,content");
    const regolamento = (regs ?? []).map((r: { title: string; content: string }) => `### ${r.title}\n${r.content}`).join("\n\n---\n\n");

    // 5) Allegati: immagini (fino a 4); video e altri link restano link per il giudice
    const allMediaUrls: string[] = [...(report.media_urls ?? []), ...((defenses ?? []).flatMap((d) => d.media_urls ?? []))];
    const imageUrls = allMediaUrls.filter((u) => IMAGE_EXT.test(u)).slice(0, MAX_IMAGES);
    const otherUrls = allMediaUrls.filter((u) => !IMAGE_EXT.test(u));
    const images = (await Promise.all(imageUrls.map(fetchImage))).filter((m): m is Media => !!m);

    const describe = (d: Record<string, unknown>) => {
      if (d.outcome === "no_action") return "nessuna azione";
      const out: string[] = [];
      if (d.time_penalty_seconds) out.push(`${d.time_penalty_seconds}s`);
      if (d.position_penalty) out.push(`${d.position_penalty} posizioni`);
      if (d.disqualified) out.push("squalifica");
      if (d.licence_points) out.push(`-${d.licence_points} patente`);
      if (d.warning) out.push("warning");
      if (d.reprimand) out.push("reprimenda");
      if (d.back_of_grid_next) out.push("ultima posizione al prossimo GP");
      if (d.standings_points) out.push(`${(d.standings_points as number) > 0 ? "+" : ""}${d.standings_points} punti classifica`);
      return out.join(", ") || "—";
    };

    const episodeText = `Sei un assistente che aiuta i giudici di gara della community DSP eSport (F1 26) a valutare una segnalazione.
Scrivi SEMPRE in italiano. NON decidi tu: proponi solo un'analisi (e, se richiesto, dei valori), che un giudice umano potrà accettare, modificare o ignorare prima di registrare la decisione ufficiale.

### Regolamento DSP (testo integrale)
${regolamento || "(nessun regolamento caricato)"}

### Segnalazione ${report.code ?? ""}
Gara: R${event?.round_number ?? "?"} ${event?.title ?? ""} (${report.session_kind})
Giro: ${report.lap || "non indicato"} · Curva: ${report.corner || "non indicata"}
Segnalazione anonima (chi ha segnalato non è noto e non conta per la valutazione)
Piloti segnalati: ${involvedIds.map((id) => nick(drivers, id)).join(", ") || report.involved_names || "?"}
Descrizione: ${report.description || "(nessuna descrizione)"}

### Difese presentate
${(defenses ?? []).length ? (defenses ?? []).map((d) => `- ${nick(drivers, d.driver_id) || d.author_name || "?"}: ${d.text || "(vuota)"}`).join("\n") : "Nessuna difesa presentata."}

${otherUrls.length ? `### Video e altri link (NON visibili all'IA, solo il testo del link: il giudice li apre e guarda da sé)\n${otherUrls.join("\n")}\n` : ""}
${images.length ? `### Immagini allegate\nTrovi ${images.length} immagine/i allegate a questo messaggio.` : "Nessuna immagine utilizzabile tra gli allegati."}`;

    const imageParts: Part[] = images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mediaType};base64,${img.data}` } }));

    // Una chiamata a un servizio (formato compatibile OpenAI). Qualsiasi errore, tempo scaduto o risposta
    // vuota/inutilizzabile fa passare al servizio successivo (gli errori restano nei log di Supabase).
    async function callProvider(p: Provider, messages: ChatMessage[], opts: { json: boolean; timeoutMs: number; validate?: (t: string) => boolean }):
      Promise<{ ok: true; text: string; model: string } | { ok: false; error: string; retryAfterMs?: number }> {
      const gemini = p.name.startsWith("gemini");
      const payload: Record<string, unknown> = gemini
        ? toGeminiBody(messages, opts.json, p.name === "gemini" && action === "ask")
        : { model: p.models[0], messages, ...(opts.json ? { response_format: { type: "json_object" } } : {}) };
      if (p.name === "groq") payload.reasoning_format = "hidden";      // solo la risposta finale, senza ragionamento
      let res: Response;
      try {
        res = await fetch(p.url, {
          method: "POST",
          headers: gemini ? { "content-type": "application/json", "x-goog-api-key": p.key } : { "content-type": "application/json", authorization: `Bearer ${p.key}` },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(Math.max(5_000, opts.timeoutMs)),
        });
      } catch (e) {
        console.error(`${p.label} senza risposta: ${(e as Error).name} ${(e as Error).message}`);
        return { ok: false, error: `${p.label} non ha risposto in tempo` };
      }
      if (!res.ok) {
        const t = await res.text();
        console.error(`${p.label} HTTP error`, res.status, t.slice(0, 1500));
        // impostazione del ragionamento non accettata dal modello: si riprova subito senza
        if (res.status === 400 && payload.reasoning_format && /reasoning/i.test(t)) {
          return callProvider({ ...p, name: "groq-plain" }, messages, opts);
        }
        if (res.status === 400 && p.name === "gemini" && /thinking/i.test(t)) {
          return callProvider({ ...p, name: "gemini-plain" }, messages, opts);
        }
        // limite al minuto del piano gratuito (es. due giudici nello stesso minuto): il servizio dice tra quanto riprovare
        if (res.status === 429) {
          const header = Number(res.headers.get("retry-after"));
          const inText = Number(/try again in ([\d.]+)\s*s/i.exec(t)?.[1]);
          const sec = Number.isFinite(inText) && inText > 0 ? inText : Number.isFinite(header) && header > 0 ? header : NaN;
          return { ok: false, error: `${p.label} è al limite di richieste al minuto`, ...(Number.isFinite(sec) ? { retryAfterMs: Math.ceil(sec * 1000) + 500 } : {}) };
        }
        return { ok: false, error: `${p.label} ha risposto con un errore (${res.status})` };
      }
      // deno-lint-ignore no-explicit-any
      const data: any = await res.json();
      const text = stripThinking(gemini
        ? String(data?.candidates?.[0]?.content?.parts?.filter((x: { thought?: boolean }) => !x.thought).map((x: { text?: string }) => x.text ?? "").join("\n") ?? "")
        : String(data?.choices?.[0]?.message?.content ?? ""));
      if (!text || (opts.validate && !opts.validate(text))) {
        console.error(`${p.label}: risposta inutilizzabile`, text.slice(0, 500));
        return { ok: false, error: `${p.label} non ha restituito una risposta utilizzabile` };
      }
      const model = p.label;
      console.log(`${model} ok in ${Date.now() - startedAt} ms`);
      return { ok: true, text, model };
    }

    // Prova i servizi in ordine (principale, poi riserva) dentro il tempo totale
    async function callAI(messages: ChatMessage[], opts: { json: boolean; validate?: (t: string) => boolean }): Promise<AIResult> {
      const errors: string[] = [];
      const what = action === "ask" ? "chat" : "suggerimento";
      for (let i = 0; i < providers.length; i++) {
        const last = i === providers.length - 1;
        const left = remaining() - 2_000;
        if (left < 5_000) break;
        const timeoutMs = last ? left : Math.min(PRIMARY_TIMEOUT_MS[action === "ask" ? "ask" : "suggest"], left - RESERVE_MIN_MS);
        let r = await callProvider(providers[i], messages, { ...opts, timeoutMs });
        // principale al limite al minuto: se l'attesa è breve conviene aspettare e riprovare lui
        // (la riserva gratuita è spesso sovraccarica e lenta)
        const wait = r.ok ? 0 : r.retryAfterMs ?? 0;
        if (i === 0 && wait > 0 && wait <= MAX_RATE_WAIT_MS && remaining() - wait > PRIMARY_TIMEOUT_MS.ask + RESERVE_MIN_MS) {
          console.log(`${providers[i].label}: attendo ${Math.round(wait / 1000)} s per il limite al minuto e riprovo`);
          await logEvent(db, "info", `${providers[i].label} al limite di richieste al minuto: attesa di ${Math.round(wait / 1000)} s e nuovo tentativo (${what})`);
          await new Promise((ok) => setTimeout(ok, wait));
          const left2 = remaining() - 2_000;
          r = await callProvider(providers[i], messages, { ...opts, timeoutMs: last ? left2 : Math.min(PRIMARY_TIMEOUT_MS[action === "ask" ? "ask" : "suggest"], left2 - RESERVE_MIN_MS) });
        }
        if (r.ok) {
          if (i > 0) await logEvent(db, "warning", `Risposta dalla riserva ${r.model} (${what}) in ${Math.round((Date.now() - startedAt) / 1000)} s; il principale: ${errors.join("; ")}`);
          return { ok: true, text: r.text, model: i === 0 ? r.model : `${r.model} — riserva`, viaReserve: i > 0 };
        }
        errors.push(r.error);
      }
      await logEvent(db, "error", `Nessuna risposta dall'IA (${what}) dopo ${Math.round((Date.now() - startedAt) / 1000)} s: ${errors.join("; ") || "tempo esaurito"}`);
      return { ok: false, error: `Il servizio IA non è disponibile in questo momento (${errors.join("; ")}). Riprova tra qualche minuto.` };
    }

    // ------------------------------------------------------------- action "ask": chat con l'IA
    if (action === "ask") {
      const message = String(body.message ?? "").trim();
      if (!message) return json(400, { error: "Messaggio vuoto" });
      const authorName = (user.user_metadata?.display_name as string | undefined) ?? user.email ?? "Staff";

      // Salva subito la domanda del giudice: resta in chat anche se l'IA poi non risponde.
      const { data: askedRow, error: askErr } = await db.from("race_control_chat")
        .insert({ report_id: reportId, author_kind: "staff", author_id: user.id, author_name: authorName, message })
        .select("*").single();
      if (askErr) return json(500, { error: askErr.message });

      const { data: historyRows } = await db.from("race_control_chat").select("*").eq("report_id", reportId).order("created_at");
      const chatTurns: ChatMessage[] = (historyRows ?? []).map((m: Record<string, unknown>) => (
        m.author_kind === "ai"
          ? { role: "assistant", content: String(m.message) }
          : { role: "user", content: `${m.author_name ?? "Staff"}: ${m.message}` }
      ));
      // Chat: domande puntuali dei giudici -> risposte brevi (molto più rapide da generare)
      const CHAT_STYLE = "Rispondi in italiano, in modo conciso e diretto (di norma non più di 150-200 parole), citando gli articoli del regolamento pertinenti. Scrivi di più solo se il giudice chiede espressamente un'analisi completa.";
      const messages: ChatMessage[] = [
        { role: "system", content: CHAT_STYLE },
        { role: "user", content: [{ type: "text", text: episodeText }, ...imageParts] },
        { role: "assistant", content: "Ho letto la segnalazione, le difese, il regolamento e gli allegati. Sono pronto a rispondere alle domande dei giudici." },
        ...chatTurns,
      ];
      const result = await callAI(messages, { json: false });
      if (!result.ok) return json(200, { chat_message: askedRow, ai_error: result.error });

      const { data: aiRow, error: aiInsErr } = await db.from("race_control_chat")
        .insert({ report_id: reportId, author_kind: "ai", author_name: `IA (${result.model})`, message: result.text, ai_model: result.model })
        .select("*").single();
      if (aiInsErr) return json(200, { chat_message: askedRow, ai_error: aiInsErr.message });
      return json(200, { chat_message: askedRow, ai_message: aiRow });
    }

    // ------------------------------------------------------------- action "suggest": proposta di decisione
    const [{ data: licence }, { data: history }, { data: precedents }] = await Promise.all([
      db.rpc("licence_state", { p_driver: driverId }),
      db.from("decisions").select("outcome,time_penalty_seconds,position_penalty,disqualified,licence_points,warning,reprimand,back_of_grid_next,standings_points,reason,decided_at")
        .eq("driver_id", driverId).eq("status", "active").order("decided_at", { ascending: false }).limit(8),
      event?.category_id
        ? db.from("decisions").select("outcome,time_penalty_seconds,position_penalty,disqualified,licence_points,warning,reprimand,back_of_grid_next,standings_points,reason,decided_at,driver_id")
            .eq("category_id", event.category_id).eq("status", "active").neq("driver_id", driverId).order("decided_at", { ascending: false }).limit(12)
        : Promise.resolve({ data: [] as unknown[] }),
    ]);
    const lic = (licence ?? [])[0] as { balance: number | null; resets: number; last_reset_at: string | null } | undefined;

    const suggestText = `${episodeText}

### Pilota su cui proporre la decisione: ${nick(drivers, driverId)}
Patente a punti attuale: ${lic?.balance ?? "n/d"} (azzeramenti in carriera: ${lic?.resets ?? 0}${lic?.last_reset_at ? `, l'ultimo il ${lic.last_reset_at}` : ""})
Decisioni precedenti a carico di questo pilota (le più recenti prima):
${(history ?? []).length ? (history ?? []).map((d) => `- ${d.decided_at}: ${describe(d as Record<string, unknown>)}${d.reason ? ` — ${d.reason}` : ""}`).join("\n") : "Nessuna."}

### Decisioni recenti su altri piloti nella stessa categoria (per coerenza di giudizio, non riguardano questo pilota)
${(precedents ?? []).length ? (precedents ?? []).map((d) => `- ${nick(drivers, (d as Record<string, unknown>).driver_id as string)}: ${describe(d as Record<string, unknown>)}${(d as Record<string, unknown>).reason ? ` — ${(d as Record<string, unknown>).reason}` : ""}`).join("\n") : "Nessuna."}

Analizza l'episodio secondo il regolamento sopra riportato (cita gli articoli pertinenti, es. "3.2.2") e proponi una decisione per il pilota indicato.
Rispondi SOLO con un oggetto JSON valido, senza testo prima o dopo, con esattamente questi campi:
${PROPOSAL_FIELDS}`;

    const result = await callAI(
      [{ role: "user", content: [{ type: "text", text: suggestText }, ...imageParts] }],
      { json: true, validate: (t) => parseProposal(t) !== null },
    );
    if (!result.ok) return json(502, { error: result.error });

    const parsed = parseProposal(result.text)!;
    const proposal = {
      ...parsed,
      immagini_lette: images.length,
      video_letto: false,
      video_nota: otherUrls.length ? "Video e altri link allegati non sono stati analizzati dall'IA: aprili e guardali tu." : null,
      link_non_letti: otherUrls,
      ...(result.viaReserve ? { fornito_da: result.model } : {}),
    };

    const { data: savedSuggestion } = await db.from("race_control_ai_suggestions")
      .insert({ report_id: reportId, driver_id: driverId, model: result.model, proposal, created_by: user.id })
      .select("id").single();

    return json(200, { suggestion: proposal, suggestion_id: savedSuggestion?.id ?? null });
  } catch (e) {
    console.error("Errore inatteso in race-control-ai", e);
    try {
      const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
      await logEvent(sb, "error", `Errore inatteso: ${(e as Error).message ?? String(e)}`);
    } catch { /* ignora */ }
    return json(500, { error: (e as Error).message ?? "Errore inatteso" });
  }
});
