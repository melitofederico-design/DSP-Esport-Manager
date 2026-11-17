// Funzione server "race-control-ai": aiuta i giudici a valutare una segnalazione.
// L'IA propone soltanto (testo + valori): il giudice accetta, modifica o ignora,
// poi registra sempre lui la decisione (DecisionForm). Nessuna decisione è mai
// presa o salvata da sola dall'IA.
//
// Legge: testo della segnalazione e delle difese, decisioni passate simili nella
// stessa categoria, lo storico patente del pilota, il regolamento DSP (tabella
// dsp.regulations, modificabile dalla pagina Regolamenti) e le immagini allegate
// (non i video: di quelli l'IA vede solo il link, il giudice guarda il video da solo).
//
// Servizio IA: Google Gemini (piano gratuito). La chiave sta solo nei secrets
// delle Edge Functions (GEMINI_API_KEY), mai nell'app, nel database o in chat.
// Nota per DSP: con il piano gratuito di Gemini, Google può usare i contenuti
// inviati (testo e immagini) per migliorare i suoi prodotti; è una scelta presa
// insieme a DSP il 17/11/2026 al posto di un servizio a pagamento.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const GEMINI_MODEL = "gemini-3.8-flash"; // per cambiarlo basta modificare questa riga e ripubblicare la funzione
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
const MAX_IMAGES = 4;

type Media = { url: string; mediaType: string; data: string };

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

const nick = (rows: { id: string; nickname: string }[], id: string | null) => rows.find((d) => d.id === id)?.nickname ?? "?";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const apiKey = Deno.env.get("GEMINI_API_KEY");

    // 1) Chi chiama, e ha il permesso di registrare decisioni?
    const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } }, db: { schema: "dsp" } });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json(401, { error: "Non autenticato" });
    const { data: allowed } = await caller.rpc("has_permission", { p_module: "penalties", p_action: "create" });
    if (!allowed) return json(403, { error: "Serve il permesso Penalità → Crea per chiedere un suggerimento IA" });

    if (!apiKey) return json(500, { error: "Chiave IA non configurata: aggiungi GEMINI_API_KEY nei secrets delle Edge Functions su Supabase." });

    const body = await req.json();
    const reportId = String(body.report_id ?? "");
    const driverId = String(body.driver_id ?? "");
    if (!reportId || !driverId) return json(400, { error: "report_id e driver_id sono obbligatori" });

    const db = createClient(url, service, { auth: { persistSession: false }, db: { schema: "dsp" } });

    // 2) Dati della segnalazione, difese, pilota, categoria, regolamento, patente, precedenti
    const { data: report, error: rErr } = await db.from("incident_reports").select("*").eq("id", reportId).single();
    if (rErr || !report) return json(404, { error: "Segnalazione non trovata" });
    const { data: defenses } = await db.from("report_defenses").select("*").eq("report_id", reportId).order("submitted_at");
    const { data: event } = await db.from("events").select("id, round_number, title, category_id, season_id").eq("id", report.event_id).single();
    const involvedIds: string[] = [report.reporter_driver_id, ...(report.involved_driver_ids ?? [])].filter(Boolean);
    const { data: driversRows } = await db.from("drivers").select("id, nickname").in("id", [...new Set([...involvedIds, driverId])]);
    const drivers = (driversRows ?? []) as { id: string; nickname: string }[];
    if (!drivers.some((d) => d.id === driverId)) return json(400, { error: "Il pilota scelto non è coinvolto in questa segnalazione" });

    const [{ data: licence }, { data: history }, { data: precedents }, { data: regs }] = await Promise.all([
      db.rpc("licence_state", { p_driver: driverId }),
      db.from("decisions").select("outcome,time_penalty_seconds,position_penalty,disqualified,licence_points,warning,reprimand,back_of_grid_next,standings_points,reason,decided_at")
        .eq("driver_id", driverId).eq("status", "active").order("decided_at", { ascending: false }).limit(8),
      event?.category_id
        ? db.from("decisions").select("outcome,time_penalty_seconds,position_penalty,disqualified,licence_points,warning,reprimand,back_of_grid_next,standings_points,reason,decided_at,driver_id")
            .eq("category_id", event.category_id).eq("status", "active").neq("driver_id", driverId).order("decided_at", { ascending: false }).limit(12)
        : Promise.resolve({ data: [] as unknown[] }),
      db.from("regulations").select("key,title,content"),
    ]);

    // 3) Immagini allegate (segnalazione + difese): solo quelle con estensione immagine, max 4
    const allMediaUrls = [...(report.media_urls ?? []), ...((defenses ?? []).flatMap((d) => d.media_urls ?? []))];
    const imageUrls = allMediaUrls.filter((u: string) => IMAGE_EXT.test(u)).slice(0, MAX_IMAGES);
    const otherUrls = allMediaUrls.filter((u: string) => !IMAGE_EXT.test(u));
    const images = (await Promise.all(imageUrls.map(fetchImage))).filter((m): m is Media => !!m);

    const lic = (licence ?? [])[0] as { balance: number | null; resets: number; last_reset_at: string | null } | undefined;
    const regolamento = (regs ?? []).map((r: { title: string; content: string }) => `### ${r.title}\n${r.content}`).join("\n\n---\n\n");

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

    const promptText = `Sei un assistente che aiuta i giudici di gara della community DSP eSport (F1 26) a valutare una segnalazione.
Scrivi SEMPRE in italiano. NON decidi tu: proponi solo un'analisi e dei valori, che un giudice umano potrà accettare, modificare o ignorare prima di registrare la decisione ufficiale.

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
${images.length ? `### Immagini allegate\nTrovi ${images.length} immagine/i allegate qui sotto, nello stesso ordine dei link.` : "Nessuna immagine utilizzabile tra gli allegati."}

### Pilota su cui proporre la decisione: ${nick(drivers, driverId)}
Patente a punti attuale: ${lic?.balance ?? "n/d"} (azzeramenti in carriera: ${lic?.resets ?? 0}${lic?.last_reset_at ? `, l'ultimo il ${lic.last_reset_at}` : ""})
Decisioni precedenti a carico di questo pilota (le più recenti prima):
${(history ?? []).length ? (history ?? []).map((d) => `- ${d.decided_at}: ${describe(d as Record<string, unknown>)}${d.reason ? ` — ${d.reason}` : ""}`).join("\n") : "Nessuna."}

### Decisioni recenti su altri piloti nella stessa categoria (per coerenza di giudizio, non riguardano questo pilota)
${(precedents ?? []).length ? (precedents ?? []).map((d) => `- ${nick(drivers, (d as Record<string, unknown>).driver_id as string)}: ${describe(d as Record<string, unknown>)}${(d as Record<string, unknown>).reason ? ` — ${(d as Record<string, unknown>).reason}` : ""}`).join("\n") : "Nessuna."}

Analizza l'episodio secondo il regolamento sopra riportato (cita gli articoli pertinenti, es. "3.2.2") e proponi una decisione per il pilota indicato, rispettando esattamente lo schema di risposta richiesto.`;

    const parts: unknown[] = [{ text: promptText }];
    for (const img of images) parts.push({ inlineData: { mimeType: img.mediaType, data: img.data } });

    // 4) Chiamata all'IA (Google Gemini, piano gratuito), con uno schema forzato per la risposta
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
    const geminiBody = JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: proposalSchema },
    });
    let aiRes: Response | null = null;
    let lastErrText = "";
    // Il piano gratuito di Gemini risponde talvolta 503 "modello sovraccarico" nelle ore di punta:
    // fino a 3 tentativi con una breve pausa, prima di arrendersi e avvisare il giudice.
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: geminiBody,
      });
      if (res.ok) { aiRes = res; break; }
      lastErrText = await res.text();
      console.error("Gemini HTTP error (tentativo " + (attempt + 1) + ")", res.status, lastErrText.slice(0, 2000));
      if (res.status !== 503) { aiRes = res; break; } // errore non transitorio: non ha senso ritentare
    }
    if (!aiRes || !aiRes.ok) {
      const status = aiRes?.status ?? 503;
      const msg = status === 503
        ? "Il servizio IA (Google Gemini) è momentaneamente sovraccarico. Riprova tra qualche minuto."
        : `Il servizio IA non ha risposto correttamente (${status}): ${lastErrText.slice(0, 300)}`;
      return json(502, { error: msg });
    }
    const aiData = await aiRes.json();
    const textOut = aiData?.candidates?.[0]?.content?.parts?.[0]?.text;
    let parsed: Record<string, unknown> | null = null;
    try { parsed = textOut ? JSON.parse(textOut) : null; } catch { parsed = null; }
    if (!parsed) {
      console.error("Gemini risposta non utilizzabile", JSON.stringify(aiData).slice(0, 2000));
      return json(502, { error: "Il servizio IA non ha restituito una proposta utilizzabile." });
    }
    const proposal = { ...parsed, immagini_lette: images.length, link_non_letti: otherUrls };

    // 5) Salva e restituisce la proposta (lo storico resta consultabile)
    await db.from("race_control_ai_suggestions").insert({ report_id: reportId, driver_id: driverId, model: GEMINI_MODEL, proposal, created_by: user.id });

    return json(200, { suggestion: proposal });
  } catch (e) {
    console.error("Errore inatteso in race-control-ai", e);
    return json(500, { error: (e as Error).message ?? "Errore inatteso" });
  }
});
