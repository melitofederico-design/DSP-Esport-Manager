// Funzione server "race-control-ai": aiuta i giudici a valutare una segnalazione.
// L'IA propone soltanto (testo + valori): il giudice accetta, modifica o ignora,
// poi registra sempre lui la decisione (DecisionForm). Nessuna decisione è mai
// presa o salvata da sola dall'IA.
//
// Tre azioni (campo "action" nel corpo della richiesta):
// - "suggest" (default, comportamento storico): analisi + proposta di decisione precompilata
//   per UN pilota coinvolto, con schema di risposta fisso (vedi proposalSchema).
// - "message": un giudice scrive un messaggio nella chat della segnalazione, senza interpellare l'IA.
// - "ask": un giudice scrive un messaggio E lo gira all'IA, che risponde nella stessa chat,
//   vedendo tutta la conversazione precedente (non solo l'ultima domanda).
//
// Legge: testo della segnalazione e delle difese, decisioni passate simili nella
// stessa categoria, lo storico patente del pilota, il regolamento DSP (tabella
// dsp.regulations, modificabile dalla pagina Regolamenti) e gli allegati multimediali
// (immagini sempre; da questa versione anche UN video, se tra i link allegati ce n'è
// uno riconoscibile come video e non supera la dimensione gestibile — altrimenti resta
// solo un link che il giudice apre e guarda da sé, come prima).
//
// Servizio IA: Google Gemini (piano gratuito). La chiave sta solo nei secrets
// delle Edge Functions (GEMINI_API_KEY), mai nell'app, nel database o in chat.
// Nota per DSP: con il piano gratuito di Gemini, Google può usare i contenuti
// inviati (testo, immagini, video) per migliorare i suoi prodotti; è una scelta
// presa insieme a DSP il 17/11/2026 al posto di un servizio a pagamento.
//
// Riserva Groq (23/11/2026, richiesta DSP): quando Gemini è sovraccarico o non risponde
// (dal 30/11/2026: 2 tentativi con un tempo massimo ciascuno, prima erano 5 senza limite), e
// SOLO in quel caso, la richiesta viene rigirata a Groq (modello Qwen con visione,
// piano gratuito) come riserva — non al primo errore qualsiasi, solo quando Gemini
// è davvero inutilizzabile in quel momento. Chiave in GROQ_API_KEY (opzionale: se
// manca, la riserva è semplicemente disattivata e l'errore originale di Gemini
// viene restituito come prima). Nota per DSP: secondo il contratto di Groq, a
// differenza del piano gratuito di Gemini, i contenuti inviati via API NON vengono
// usati per allenare i modelli (salvo autorizzazione esplicita del cliente) — quindi
// su questo aspetto specifico Groq è anzi più prudente di Gemini gratuito. La
// riserva non vede il video allegato (quello passa solo per i File di Gemini): in
// quel caso il giudice va avvisato che l'analisi si basa solo su testo e immagini.
//
// Giudici per categoria (23/11/2026, richiesta DSP): un account può essere limitato
// a una o più categorie (tabella dsp.judge_categories, gestita dagli amministratori
// dalla pagina Utenti). Questa funzione gira con la chiave di servizio e quindi NON
// passa dalle policy RLS: per questo controlla a mano, come "caller" (con il token
// di chi chiama), se la categoria della segnalazione è una di quelle permesse,
// chiamando dsp.category_allowed(...) — stessa funzione usata dalle policy RLS.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const GEMINI_MODEL = "gemini-3.8-flash"; // per cambiarlo basta modificare questa riga e ripubblicare la funzione
const GROQ_MODEL = "qwen/qwen3.8-27b"; // riserva: unico modello Groq con visione disponibile, usato solo se Gemini è esaurito
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
const VIDEO_EXT = /\.(mp4|mov|webm|avi|mkv|m4v|3gp|wmv|mpg|mpeg)(\?.*)?$/i;
const MAX_IMAGES = 4;
const MAX_VIDEO_BYTES = 35_000_000; // ~35 MB: clip brevi ci stanno comode, oltre meglio che il giudice guardi il link da solo

type Media = { url: string; mediaType: string; data: string };
type VideoFile = { url: string; mimeType: string; fileUri: string };

async function fetchImage(url: string): Promise<Media | null> {
  try {
    const res = await fetch(url);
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

// Carica un video sui File di Gemini (protocollo "resumable") e aspetta che sia pronto (ACTIVE).
// Restituisce null (senza errore bloccante) se il video è troppo grande, non scaricabile,
// o non diventa pronto in tempi ragionevoli: in quel caso il link resta solo un link.
async function uploadVideo(url: string, apiKey: string): Promise<VideoFile | { tooBig: true } | null> {
  try {
    const head = await fetch(url, { method: "GET" }); // molti host (CDN Discord ecc.) non supportano HEAD: scarichiamo e basta
    if (!head.ok) return null;
    const ct = (head.headers.get("content-type") ?? "video/mp4").split(";")[0];
    if (!ct.startsWith("video/")) return null;
    const buf = await head.arrayBuffer();
    if (buf.byteLength > MAX_VIDEO_BYTES) return { tooBig: true };
    if (buf.byteLength === 0) return null;

    const startRes = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files`, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(buf.byteLength),
        "X-Goog-Upload-Header-Content-Type": ct,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: "race-control-clip" } }),
    });
    const uploadUrl = startRes.headers.get("x-goog-upload-url");
    if (!startRes.ok || !uploadUrl) return null;

    const putRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": String(buf.byteLength),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
      },
      body: buf,
    });
    if (!putRes.ok) return null;
    const putData = await putRes.json();
    let file = putData?.file;
    if (!file?.uri) return null;

    // I video vanno elaborati da Google prima di poter essere usati: attendiamo lo stato ACTIVE,
    // fino a ~20 secondi, poi rinunciamo (il link resta comunque disponibile per il giudice).
    for (let i = 0; i < 10 && file?.state === "PROCESSING"; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const checkRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/${file.name}`, {
        headers: { "x-goog-api-key": apiKey },
      });
      if (!checkRes.ok) break;
      file = await checkRes.json();
    }
    if (file?.state !== "ACTIVE") return null;
    return { url, mimeType: file.mimeType ?? ct, fileUri: file.uri };
  } catch { return null; }
}

const nick = (rows: { id: string; nickname: string }[], id: string | null) => rows.find((d) => d.id === id)?.nickname ?? "?";

// Tempi (30/11/2026): Supabase chiude la funzione dopo 150 secondi (errore 546, app "bloccata").
// Nei log una chiamata a Gemini è rimasta appesa oltre 2 minuti dopo 4 risposte "sovraccarico":
// ora ogni chiamata ha un tempo massimo e tutta la richiesta resta entro TIME_BUDGET_MS.
const TIME_BUDGET_MS = 110_000;          // ben sotto i 150 s di Supabase
const GEMINI_TIMEOUT_MS = { ask: 30_000, suggest: 45_000 };  // una chiamata a Gemini: chat (risposte brevi) / suggerimento
const GROQ_TIMEOUT_MS = 30_000;          // la riserva
const GEMINI_ATTEMPTS = 2;               // poi si passa subito alla riserva (prima erano 5, con 20 s di attese)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const startedAt = Date.now();
  const remaining = () => TIME_BUDGET_MS - (Date.now() - startedAt);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    const groqApiKey = Deno.env.get("GROQ_API_KEY"); // opzionale: riserva attiva solo se presente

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

    // 2) La segnalazione esiste? Di che categoria è? Serve per TUTTE le azioni (anche "message"),
    //    per il controllo "giudice per categoria" (23/11/2026, richiesta DSP: account giudice F1/F2/F3...
    //    che vede e gestisce solo la propria categoria). Questa funzione gira con la chiave di servizio
    //    e quindi NON passa dalle policy RLS della tabella: il controllo va fatto qui a mano, chiamando
    //    category_allowed() come "caller" (con il token dell'utente, non con la chiave di servizio).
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

    // 4) "suggest" e "ask" servono entrambi i dati del caso (segnalazione, difese, gara, regolamento,
    //    immagini, video). Per "suggest" serve anche un pilota preciso su cui proporre una decisione.
    const driverId = body.driver_id ? String(body.driver_id) : "";
    if (action === "suggest" && !driverId) return json(400, { error: "driver_id obbligatorio per il suggerimento" });

    const { data: canSuggest } = await caller.rpc("has_permission", { p_module: "penalties", p_action: "create" });
    if (!canSuggest) return json(403, { error: "Serve il permesso Penalità → Crea per usare l'IA (suggerimento o chat)" });
    if (action === "ask") {
      const { data: canChat } = await caller.rpc("has_permission", { p_module: "race_control", p_action: "create" });
      if (!canChat) return json(403, { error: "Serve il permesso Race Control → Crea per scrivere in chat" });
    }
    if (!apiKey) return json(500, { error: "Chiave IA non configurata: aggiungi GEMINI_API_KEY nei secrets delle Edge Functions su Supabase." });

    const { data: defenses } = await db.from("report_defenses").select("*").eq("report_id", reportId).order("submitted_at");
    const involvedIds: string[] = [report.reporter_driver_id, ...(report.involved_driver_ids ?? [])].filter(Boolean);
    const { data: driversRows } = await db.from("drivers").select("id, nickname").in("id", [...new Set([...involvedIds, ...(driverId ? [driverId] : [])])]);
    const drivers = (driversRows ?? []) as { id: string; nickname: string }[];
    if (action === "suggest" && !drivers.some((d) => d.id === driverId)) return json(400, { error: "Il pilota scelto non è coinvolto in questa segnalazione" });

    const { data: regs } = await db.from("regulations").select("key,title,content");
    const regolamento = (regs ?? []).map((r: { title: string; content: string }) => `### ${r.title}\n${r.content}`).join("\n\n---\n\n");

    // 5) Allegati: immagini (fino a 4) + al più UN video (il primo riconosciuto e caricabile)
    const allMediaUrls = [...(report.media_urls ?? []), ...((defenses ?? []).flatMap((d) => d.media_urls ?? []))];
    const imageUrls = allMediaUrls.filter((u: string) => IMAGE_EXT.test(u)).slice(0, MAX_IMAGES);
    const videoUrls = allMediaUrls.filter((u: string) => VIDEO_EXT.test(u));
    const otherUrls = allMediaUrls.filter((u: string) => !IMAGE_EXT.test(u) && !VIDEO_EXT.test(u));
    const images = (await Promise.all(imageUrls.map(fetchImage))).filter((m): m is Media => !!m);

    let video: VideoFile | null = null;
    let videoNote = "";
    if (videoUrls.length) {
      const first = await uploadVideo(videoUrls[0], apiKey);
      if (first && "tooBig" in first) {
        videoNote = `Il video allegato (${videoUrls[0]}) è troppo grande per essere analizzato automaticamente: il giudice deve guardarlo da sé.`;
      } else if (first) {
        video = first;
        if (videoUrls.length > 1) videoNote = `C'erano altri ${videoUrls.length - 1} video allegati oltre al primo: solo il primo è stato analizzato, gli altri restano link da aprire.`;
      } else {
        videoNote = `Il video allegato (${videoUrls[0]}) non è stato possibile analizzarlo automaticamente (link non raggiungibile o elaborazione troppo lenta): il giudice deve guardarlo da sé.`;
      }
    }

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
Segnalato da: ${nick(drivers, report.reporter_driver_id) || report.reporter_name || "?"}
Piloti coinvolti: ${involvedIds.map((id) => nick(drivers, id)).join(", ") || report.involved_names || "?"}
Descrizione: ${report.description || "(nessuna descrizione)"}

### Difese presentate
${(defenses ?? []).length ? (defenses ?? []).map((d) => `- ${nick(drivers, d.driver_id) || d.author_name || "?"}: ${d.text || "(vuota)"}`).join("\n") : "Nessuna difesa presentata."}

${otherUrls.length ? `### Altri link multimediali (NON visibili all'IA, solo testo del link — il giudice li apre e guarda da sé)\n${otherUrls.join("\n")}\n` : ""}
${images.length ? `### Immagini allegate\nTrovi ${images.length} immagine/i allegate qui sotto.` : "Nessuna immagine utilizzabile tra gli allegati."}
${video ? `### Video allegato\nTrovi un video allegato qui sotto: guardalo per valutare l'episodio.` : ""}
${videoNote ? `### Nota sul video\n${videoNote}` : ""}`;

    const contextParts: unknown[] = [{ text: episodeText }];
    for (const img of images) contextParts.push({ inlineData: { mimeType: img.mediaType, data: img.data } });
    if (video) contextParts.push({ fileData: { mimeType: video.mimeType, fileUri: video.fileUri } });

    // Chiamata a Gemini. "Non disponibile" (si passa alla riserva) = 503 sovraccarico, 429 troppe richieste
    // (al massimo GEMINI_ATTEMPTS tentativi, con 1 s di attesa), oppure nessuna risposta entro il tempo massimo
    // (si passa subito alla riserva). Sempre dentro il tempo totale della richiesta, lasciando il tempo alla riserva.
    // Qualsiasi altro errore (chiave sbagliata, richiesta non valida) NON passa alla riserva: va corretto.
    async function callGemini(requestBody: Record<string, unknown>): Promise<{ ok: true; text: string } | { ok: false; error: string; overloaded?: true }> {
      let body = requestBody;
      for (let attempt = 0; attempt < GEMINI_ATTEMPTS; attempt++) {
        const left = remaining() - (groqApiKey ? GROQ_TIMEOUT_MS : 0);
        if (left < 8_000) break;
        if (attempt > 0) await new Promise((r) => setTimeout(r, 1000));
        let res: Response;
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
            method: "POST",
            headers: { "content-type": "application/json", "x-goog-api-key": apiKey! },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(Math.min(GEMINI_TIMEOUT_MS[action === "ask" ? "ask" : "suggest"], left)),
          });
        } catch (e) {
          // nessuna risposta entro il tempo massimo: Gemini è sovraccarico, riprovarlo farebbe solo perdere tempo
          console.error(`Gemini senza risposta (tentativo ${attempt + 1}): ${(e as Error).name} ${(e as Error).message}`);
          break;
        }
        if (res.ok) {
          // deno-lint-ignore no-explicit-any
          const data: any = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.filter((p: { thought?: boolean }) => !p.thought)
            ?.map((p: { text?: string }) => p.text ?? "")?.join("\n")?.trim();
          if (!text) return { ok: false, error: "Il servizio IA non ha restituito una risposta utilizzabile." };
          console.log(`Gemini ok in ${Date.now() - startedAt} ms (tentativo ${attempt + 1})`);
          return { ok: true, text };
        }
        const errText = await res.text();
        console.error("Gemini HTTP error (tentativo " + (attempt + 1) + ")", res.status, errText.slice(0, 2000));
        // il modello non accetta l'impostazione del ragionamento: si riprova subito senza
        // deno-lint-ignore no-explicit-any
        const gc = (body as any).generationConfig;
        if (res.status === 400 && gc?.thinkingConfig && /thinking/i.test(errText)) {
          const { thinkingConfig: _t, ...rest } = gc;
          body = { ...body, generationConfig: rest };
          attempt--;
          continue;
        }
        if (res.status !== 503 && res.status !== 429) {
          return { ok: false, error: `Il servizio IA non ha risposto correttamente (${res.status}): ${errText.slice(0, 300)}` };
        }
      }
      return { ok: false, error: "Il servizio IA (Google Gemini) è sovraccarico o non risponde in questo momento. Riprova tra qualche minuto.", overloaded: true };
    }

    // Riserva: usata SOLO quando callGemini torna "overloaded" (Gemini sovraccarico o senza risposta)
    // e GROQ_API_KEY è impostata. Formato Groq = compatibile OpenAI (messages/content), diverso
    // da quello di Gemini (contents/parts): questa funzione traduce da un array di "contents"
    // in stile Gemini, così le due chiamate sopra (ask/suggest) non devono duplicare la logica.
    function toGroqContent(parts: unknown[]) {
      // deno-lint-ignore no-explicit-any
      const out: any[] = [];
      for (const part of parts as any[]) {
        if (part?.text !== undefined) out.push({ type: "text", text: part.text });
        else if (part?.inlineData) out.push({ type: "image_url", image_url: { url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` } });
        // part.fileData (video caricato su Gemini) non è utilizzabile dalla riserva: viene scartato
        // silenziosamente qui; la nota che avvisa il giudice va aggiunta UNA sola volta da chi
        // costruisce "contents" (vedi VIDEO_NOTA_RISERVA sotto), non ad ogni messaggio.
      }
      return out;
    }

    async function callGroq(
      contents: { role: string; parts: unknown[] }[],
      opts?: { json?: boolean },
    ): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
      if (!groqApiKey) return { ok: false, error: "riserva Groq non configurata (manca GROQ_API_KEY)" };
      try {
        // testo + immagini solo nei messaggi dell'utente; sistema e assistente come testo semplice
        // (il formato sicuro per l'API compatibile OpenAI)
        const messages = contents.map((c) => {
          const role = c.role === "model" ? "assistant" : c.role === "system" ? "system" : "user";
          const content = toGroqContent(c.parts);
          return role === "user" ? { role, content } : { role, content: content.filter((p) => p.type === "text").map((p) => p.text).join("\n") };
        });
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${groqApiKey}` },
          body: JSON.stringify({ model: GROQ_MODEL, messages, ...(opts?.json ? { response_format: { type: "json_object" } } : {}) }),
          signal: AbortSignal.timeout(Math.max(5_000, Math.min(GROQ_TIMEOUT_MS, remaining() - 2_000))),
        });
        if (!res.ok) {
          const t = await res.text();
          console.error("Groq HTTP error", res.status, t.slice(0, 2000));
          return { ok: false, error: `anche la riserva Groq ha risposto con un errore (${res.status})` };
        }
        // deno-lint-ignore no-explicit-any
        const data: any = await res.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (!text) return { ok: false, error: "la riserva Groq non ha restituito una risposta utilizzabile" };
        return { ok: true, text };
      } catch (e) {
        console.error("Groq errore di rete o tempo scaduto", e);
        return { ok: false, error: "la riserva Groq non è raggiungibile o non ha risposto in tempo" };
      }
    }

    // Prova Gemini; se è sovraccarico (ed esiste una riserva configurata) prova Groq.
    // Per qualsiasi altro errore di Gemini (chiave sbagliata, richiesta malformata, ecc.)
    // NON si passa alla riserva: non è "Gemini offline", è un problema da correggere.
    async function callAI(
      geminiBody: Record<string, unknown>,
      groqContents: { role: string; parts: unknown[] }[],
      opts?: { json?: boolean },
    ): Promise<{ ok: true; text: string; model: string; viaReserve: boolean } | { ok: false; error: string }> {
      const primary = await callGemini(geminiBody);
      if (primary.ok) return { ok: true, text: primary.text, model: GEMINI_MODEL, viaReserve: false };
      if (!primary.overloaded || !groqApiKey) return { ok: false, error: primary.error };
      const reserve = await callGroq(groqContents, opts);
      if (!reserve.ok) return { ok: false, error: `${primary.error} Anche ${reserve.error}.` };
      // Il nome del modello salvato/mostrato include la nota "riserva": sia la chat
      // (RaceControlChat.tsx mostra direttamente "IA (<ai_model>)") sia la pagina
      // Regolamenti/statistiche devono poter distinguere a colpo d'occhio una risposta
      // di riserva da una normale di Gemini, senza bisogno di altre modifiche.
      return { ok: true, text: reserve.text, model: `${GROQ_MODEL} — riserva, Gemini sovraccarico`, viaReserve: true };
    }

    const VIDEO_NOTA_RISERVA = "Nota: in questa modalità di riserva il video allegato NON è visibile. Basa l'analisi solo sul testo e sulle eventuali immagini, e dillo chiaramente se il video era rilevante.";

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
      const chatTurns = (historyRows ?? []).map((m: Record<string, unknown>) => ({
        role: m.author_kind === "ai" ? "model" : "user",
        parts: [{ text: `${m.author_kind === "ai" ? "" : `${m.author_name ?? "Staff"}: `}${m.message}` }],
      }));

      const chatTurnsForModel: { role: string; parts: unknown[] }[] = [
        { role: "user", parts: contextParts },
        { role: "model", parts: [{ text: "Ho letto la segnalazione, le difese, il regolamento e gli allegati. Sono pronto a rispondere alle domande dei giudici." }] },
        ...chatTurns,
      ];
      // Variante per la riserva Groq: stessa cronologia, ma con una nota (una sola volta, nel primo
      // messaggio) se c'era un video allegato che Groq non può vedere.
      const groqChatTurns = video
        ? [{ ...chatTurnsForModel[0], parts: [...chatTurnsForModel[0].parts, { text: VIDEO_NOTA_RISERVA }] }, ...chatTurnsForModel.slice(1)]
        : chatTurnsForModel;
      // Chat: domande puntuali dei giudici -> ragionamento leggero e risposte brevi (molto più rapide da generare)
      const CHAT_STYLE = "Rispondi in italiano, in modo conciso e diretto (di norma non più di 150-200 parole), citando gli articoli del regolamento pertinenti. Scrivi di più solo se il giudice chiede espressamente un'analisi completa.";
      const result = await callAI(
        {
          systemInstruction: { parts: [{ text: CHAT_STYLE }] },
          contents: chatTurnsForModel,
          generationConfig: { thinkingConfig: { thinkingLevel: "low" } },
        },
        [{ role: "system", parts: [{ text: CHAT_STYLE }] }, ...groqChatTurns],
      );
      if (!result.ok) return json(200, { chat_message: askedRow, ai_error: result.error });

      const reply = result.text;
      const aiAuthorName = `IA (${result.model})`;
      const { data: aiRow, error: aiInsErr } = await db.from("race_control_chat")
        .insert({ report_id: reportId, author_kind: "ai", author_name: aiAuthorName, message: reply, ai_model: result.model })
        .select("*").single();
      if (aiInsErr) return json(200, { chat_message: askedRow, ai_error: aiInsErr.message });
      return json(200, { chat_message: askedRow, ai_message: aiRow });
    }

    // ------------------------------------------------------------- action "suggest": comportamento storico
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

Analizza l'episodio secondo il regolamento sopra riportato (cita gli articoli pertinenti, es. "3.2.2") e proponi una decisione per il pilota indicato, rispettando esattamente lo schema di risposta richiesto.`;

    const suggestParts: unknown[] = [{ text: suggestText }];
    for (const img of images) suggestParts.push({ inlineData: { mimeType: img.mediaType, data: img.data } });
    if (video) suggestParts.push({ fileData: { mimeType: video.mimeType, fileUri: video.fileUri } });

    const proposalSchema = {
      type: "object",
      properties: {
        analisi: { type: "string", description: "Ragionamento in italiano, con riferimento agli articoli del regolamento pertinenti." },
        esito: { type: "string", enum: ["sanzione", "nessuna_azione"] },
        secondi_penalita: { type: "number", nullable: true },
        posizioni_penalita: { type: "integer", nullable: true },
        punti_patente: { type: "integer", nullable: true },
        punti_classifica: { type: "integer", nullable: true, description: "Positivi o negativi, da togliere/aggiungere alla classifica piloti." },
        squalifica: { type: "boolean" },
        warning: { type: "boolean" },
        reprimenda: { type: "boolean" },
        ultima_posizione_prossimo_gp: { type: "boolean" },
        motivazione: { type: "string", description: "Testo breve da usare come motivazione ufficiale della decisione." },
        confidenza: { type: "string", enum: ["bassa", "media", "alta"] },
      },
      required: ["analisi", "esito", "motivazione", "confidenza"],
    };
    // Groq non accetta un "responseSchema" come Gemini: se si arriva alla riserva, lo schema
    // va descritto nel prompt e il JSON risultante va validato a mano (meno garanzie, ma solo
    // per i momenti in cui Gemini è comunque inutilizzabile).
    const schemaHintPerRiserva = `Rispondi SOLO con un oggetto JSON valido, senza testo prima o dopo, con esattamente questi campi:
{"analisi": string, "esito": "sanzione" o "nessuna_azione", "secondi_penalita": number o null, "posizioni_penalita": number intero o null, "punti_patente": number intero o null, "punti_classifica": number intero o null, "squalifica": boolean, "warning": boolean, "reprimenda": boolean, "ultima_posizione_prossimo_gp": boolean, "motivazione": string, "confidenza": "bassa" o "media" o "alta"}`;

    const groqSuggestParts = video ? [...suggestParts, { text: VIDEO_NOTA_RISERVA }, { text: schemaHintPerRiserva }] : [...suggestParts, { text: schemaHintPerRiserva }];
    const result = await callAI(
      {
        contents: [{ role: "user", parts: suggestParts }],
        generationConfig: { responseMimeType: "application/json", responseSchema: proposalSchema },
      },
      [{ role: "user", parts: groqSuggestParts }],
      { json: true },
    );
    if (!result.ok) return json(502, { error: result.error });

    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(result.text); } catch { parsed = null; }
    if (!parsed) {
      console.error("Risposta IA non utilizzabile", result.text.slice(0, 2000));
      return json(502, { error: "Il servizio IA non ha restituito una proposta utilizzabile." });
    }
    const proposal = {
      ...parsed,
      immagini_lette: images.length,
      video_letto: !!video && !result.viaReserve,
      video_nota: result.viaReserve && video ? "Il video non è stato analizzato: era attiva la riserva Groq, che non lo supporta." : (videoNote || null),
      link_non_letti: otherUrls,
      ...(result.viaReserve ? { fornito_da: result.model } : {}),
    };

    const { data: savedSuggestion } = await db.from("race_control_ai_suggestions")
      .insert({ report_id: reportId, driver_id: driverId, model: result.model, proposal, created_by: user.id })
      .select("id").single();

    return json(200, { suggestion: proposal, suggestion_id: savedSuggestion?.id ?? null });
  } catch (e) {
    console.error("Errore inatteso in race-control-ai", e);
    return json(500, { error: (e as Error).message ?? "Errore inatteso" });
  }
});
