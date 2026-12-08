// Funzione server "png-reader": secondo lettore (IA) dei PNG di "Risultati di gara".
// L'app legge ogni PNG con il suo OCR (sul dispositivo) e, insieme, manda qui il ritaglio della classifica
// (o la schermata dei premi): l'IA restituisce gli stessi dati in JSON e l'app confronta le due letture.
// L'IA non decide nulla da sola: dove le letture non coincidono l'app mostra un avviso e decide chi controlla.
//
// Servizi (08/12/2026, scelta DSP): Groq (principale, GROQ_API_KEY) e Google Gemini (riserva, GEMINI_API_KEY),
// entrambi con il piano gratuito, come race-control-ai. Con il piano gratuito Google può usare i contenuti
// inviati per migliorare i suoi prodotti; Groq dichiara di non usarli per allenare i modelli.
// Le immagini non vengono salvate da nessuna parte; nei log finiscono solo esiti tecnici (tempi, codici).
//
// Richiesta: { kind: "race" | "awards" | "screen", image: "data:image/jpeg;base64,..." }
// "screen" (dalla 0.58.0, solo Android): l'immagine intera, l'IA riconosce la schermata e la trascrive;
// l'app la usa come prima lettura e legge sul dispositivo solo se l'IA non risponde.
// Risposta:  { ok: true, model, data } oppure { ok: false, error } (l'app continua con il solo OCR).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Modelli: gli stessi di race-control-ai (per cambiarli basta modificare queste righe e ripubblicare)
const GROQ_MODEL = "qwen/qwen3.8-27b";
const GEMINI_MODEL = "gemini-3.8-flash";
const MAX_IMAGE_CHARS = 4_000_000;     // circa 3 MB di immagine
const TIME_BUDGET_MS = 40_000;         // l'app aspetta al massimo 45 s: dopo continua con il solo OCR
const PRIMARY_TIMEOUT_MS = 20_000;

const PROMPTS: Record<string, string> = {
  race: `Questa immagine è la classifica finale di una sessione del videogioco F1 (in italiano).
Colonne: POS., PILOTA, SCUDERIA, GRIGLIA, SOSTE, MIGLIORE, TEMPO, PTI.
Trascrivi OGNI riga visibile, dall'alto in basso, ESATTAMENTE come è scritta (non correggere, non calcolare, non inventare).
- "driver": il nome del pilota come scritto (senza bandiera e simboli), rispettando maiuscole, cifre e trattini bassi.
- "time": il testo della colonna TEMPO così com'è: tempo del vincitore ("42:34,350"), distacco ("+0,511"),
  giri di ritardo ("+1 giro"), "RIT", "SQ", "NP", oppure la penalità se al posto del tempo c'è la penalità ("x1 (+3 sec.)").
- "best": il giro migliore ("1:20,495"), "" se non c'è.
- numeri interi per pos, grid, pits, points; null se la casella non si legge.
Se una casella non si legge con certezza, metti null (numeri) o "" (testi).
Ogni riga è un elenco di 7 valori in quest'ordine: [pos, driver, grid, pits, best, time, points] (la scuderia non serve).
Rispondi SOLO con JSON compatto: {"rows":[[1,"Nome",1,2,"1:20,495","42:34,350",25],[2,"Nome",5,1,"1:20,718","+0,511",18]]}`,
  awards: `Questa immagine è la schermata dei premi di fine gara del videogioco F1 (in italiano): cinque riquadri da sinistra a destra,
VITTORIA, GIRO PIÙ VELOCE, PILOTA DEL GIORNO, MAGGIOR NUMERO DI SORPASSI, PILOTA PIÙ LEALE. In ogni riquadro c'è il nome del pilota
(sopra la scuderia scritta in maiuscolo). Trascrivi i nomi ESATTAMENTE come sono scritti (senza simboli), "" se non si legge.
Rispondi SOLO con JSON: {"winner":"...","fastest":"...","dotd":"...","overtakes":"...","fair":"..."}`,
  screen: `Questa immagine è una schermata del videogioco F1 (in italiano), catturata dal telefono o dal video.
Dimmi quale schermata è e trascrivi i dati ESATTAMENTE come sono scritti (non correggere, non calcolare, non inventare).
- "type": "race" = classifica finale di Gara o Sprint (colonne POS., PILOTA, SCUDERIA, GRIGLIA, SOSTE, MIGLIORE, TEMPO, PTI.);
  "qualifying" = classifica delle qualifiche; "awards" = premi di fine gara (riquadri VITTORIA, GIRO PIÙ VELOCE,
  PILOTA DEL GIORNO...); "other" = qualsiasi altra cosa.
- "title": il titolo della schermata scritto in alto (per esempio "FORMULA 2 GRAN PREMIO D'AUSTRALIA - GARA"), "" se non c'è.
Se "race": "rows" con OGNI riga visibile, dall'alto in basso; ogni riga è un elenco di 7 valori
  [pos, driver, grid, pits, best, time, points]. "driver" il nome come scritto (senza bandiera e simboli), rispettando
  maiuscole, cifre e trattini bassi; "best" il giro migliore ("1:20,495", "" se non c'è); "time" il testo della colonna
  TEMPO così com'è: tempo del vincitore ("42:34,350"), distacco ("+0,511"), "+1 giro", "RIT", "SQ", "NP", oppure la
  penalità se al posto del tempo c'è la penalità ("x1 (+3 sec.)"); numeri interi per pos, grid, pits, points.
Se "qualifying": "pole": [pos della PRIMA riga visibile, "pilota", "giro migliore"].
Se "awards": "winner", "fastest", "dotd" (i nomi nei riquadri VITTORIA, GIRO PIÙ VELOCE, PILOTA DEL GIORNO).
Casella che non si legge con certezza: null (numeri) o "" (testi).
Rispondi SOLO con JSON compatto, per esempio {"type":"race","title":"...","rows":[[1,"Nome",1,2,"1:20,495","42:34,350",25]]}`,
};

// deno-lint-ignore no-explicit-any
async function logEvent(db: any, level: "info" | "warning" | "error", message: string) {
  try { await db.from("system_events").insert({ source: "png-reader", level, message: message.slice(0, 500) }); } catch { /* ignora */ }
}

const stripThinking = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
function parseJson(text: string): Record<string, unknown> | null {
  const t = stripThinking(text);
  for (const c of [t, t.replace(/^```(?:json)?\s*|\s*```$/g, ""), t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)]) {
    try { const v = JSON.parse(c); if (v && typeof v === "object" && !Array.isArray(v)) return v; } catch { /* prova il prossimo */ }
  }
  return null;
}
const valid = (kind: string, v: Record<string, unknown> | null) =>
  !!v && (kind === "screen" ? typeof v.type === "string"
    : kind === "race" ? Array.isArray(v.rows) && v.rows.length > 0 : typeof v.dotd === "string" || typeof v.winner === "string");

type Provider = { name: "groq" | "gemini"; url: string; key: string; label: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const startedAt = Date.now();
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, db: { schema: "dsp" } });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json(401, { ok: false, error: "Non autenticato" });
    const { data: allowed } = await caller.rpc("has_permission", { p_module: "results", p_action: "create" });
    if (!allowed) return json(403, { ok: false, error: "Serve il permesso Risultati → Crea" });

    const body = await req.json();
    const kind = String(body.kind ?? "");
    const image = String(body.image ?? "");
    if (!PROMPTS[kind]) return json(400, { ok: false, error: "Tipo di schermata sconosciuto" });
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > MAX_IMAGE_CHARS) return json(400, { ok: false, error: "Immagine mancante o troppo grande" });

    const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });
    const providers: Provider[] = [];
    const groqKey = Deno.env.get("GROQ_API_KEY"), geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (groqKey) providers.push({ name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: groqKey, label: `Groq · ${GROQ_MODEL}` });
    if (geminiKey) providers.push({ name: "gemini", url: `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, key: geminiKey, label: `Gemini · ${GEMINI_MODEL}` });
    if (!providers.length) return json(200, { ok: false, error: "Chiave IA non configurata" });

    const prompt = PROMPTS[kind];
    const mm = /^data:([^;]+);base64,(.*)$/.exec(image)!;
    const errors: string[] = [];
    for (let i = 0; i < providers.length; i++) {
      const p = providers[i];
      const left = TIME_BUDGET_MS - (Date.now() - startedAt) - 1_000;
      if (left < 5_000) break;
      const timeout = i === providers.length - 1 ? left : Math.min(PRIMARY_TIMEOUT_MS, left - 12_000);
      const payload = p.name === "gemini"
        ? { contents: [{ role: "user", parts: [{ text: prompt }, { inlineData: { mimeType: mm[1], data: mm[2] } }] }], generationConfig: { responseMimeType: "application/json", temperature: 0, thinkingConfig: { thinkingLevel: "low" } } }
        : { model: GROQ_MODEL, temperature: 0, reasoning_format: "hidden", response_format: { type: "json_object" },
            messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] }] };
      try {
        let res = await fetch(p.url, {
          method: "POST",
          headers: p.name === "gemini" ? { "content-type": "application/json", "x-goog-api-key": p.key } : { "content-type": "application/json", authorization: `Bearer ${p.key}` },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(Math.max(5_000, timeout)),
        });
        // modello che non accetta l'impostazione del ragionamento: si riprova senza
        if (res.status === 400 && p.name === "gemini") {
          const t = await res.text();
          if (/thinking/i.test(t)) {
            delete ((payload as { generationConfig: Record<string, unknown> }).generationConfig).thinkingConfig;
            res = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": p.key }, body: JSON.stringify(payload), signal: AbortSignal.timeout(Math.max(5_000, timeout)) });
          } else { console.error(`${p.label} 400`, t.slice(0, 800)); errors.push(`${p.label}: errore 400`); continue; }
        }
        if (res.status === 400 && p.name === "groq") {
          const t = await res.text();
          if (/reasoning/i.test(t)) {
            delete (payload as Record<string, unknown>).reasoning_format;
            res = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` }, body: JSON.stringify(payload), signal: AbortSignal.timeout(Math.max(5_000, timeout)) });
          } else { console.error(`${p.label} 400`, t.slice(0, 800)); errors.push(`${p.label}: errore 400`); continue; }
        }
        // limite al minuto del piano gratuito di Groq: se chiede di aspettare pochi secondi conviene aspettare
        // e riprovare lui (risponde in 2-3 s), invece di passare alla riserva, spesso sovraccarica
        if (res.status === 429 && p.name === "groq") {
          const t = await res.text();
          const sec = Number(/try again in ([\d.]+)\s*s/i.exec(t)?.[1] ?? res.headers.get("retry-after"));
          console.error(`${p.label} 429`, t.slice(0, 300));
          if (Number.isFinite(sec) && sec > 0 && sec <= 10 && TIME_BUDGET_MS - (Date.now() - startedAt) > sec * 1000 + 15_000) {
            await new Promise((ok) => setTimeout(ok, Math.ceil(sec * 1000) + 300));
            res = await fetch(p.url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` }, body: JSON.stringify(payload), signal: AbortSignal.timeout(15_000) });
          } else { errors.push(`${p.label}: limite di richieste al minuto`); continue; }
        }
        if (!res.ok) { console.error(`${p.label} HTTP`, res.status, (await res.text()).slice(0, 800)); errors.push(`${p.label}: errore ${res.status}`); continue; }
        // deno-lint-ignore no-explicit-any
        const data: any = await res.json();
        const text = p.name === "gemini"
          ? String(data?.candidates?.[0]?.content?.parts?.filter((x: { thought?: boolean }) => !x.thought).map((x: { text?: string }) => x.text ?? "").join("\n") ?? "")
          : String(data?.choices?.[0]?.message?.content ?? "");
        const v = parseJson(text);
        if (!valid(kind, v)) { console.error(`${p.label}: risposta inutilizzabile`, text.slice(0, 300)); errors.push(`${p.label}: risposta inutilizzabile`); continue; }
        const ms = Date.now() - startedAt;
        console.log(`${p.label} ok (${kind}) in ${ms} ms`);
        if (i > 0) await logEvent(db, "warning", `Lettura PNG (${kind}) dalla riserva ${p.label} in ${Math.round(ms / 1000)} s; il principale: ${errors.join("; ")}`);
        return json(200, { ok: true, model: i > 0 ? `${p.label} — riserva` : p.label, data: v });
      } catch (e) {
        console.error(`${p.label} senza risposta: ${(e as Error).name}`);
        errors.push(`${p.label}: nessuna risposta in tempo`);
      }
    }
    await logEvent(db, "error", `Lettura PNG (${kind}) con l'IA non riuscita in ${Math.round((Date.now() - startedAt) / 1000)} s: ${errors.join("; ") || "tempo esaurito"}`);
    return json(200, { ok: false, error: `IA non disponibile (${errors.join("; ") || "tempo esaurito"})` });
  } catch (e) {
    console.error("png-reader", e);
    return json(500, { ok: false, error: "Errore interno" });
  }
});
