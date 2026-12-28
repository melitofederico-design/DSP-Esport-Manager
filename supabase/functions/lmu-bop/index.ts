// Funzione server "lmu-bop": legge il Balance of Performance di Le Mans Ultimate dalla guida ufficiale
// (guide.lemansultimate.com, categoria "Balance of Performance") e lo salva nel gestionale.
// - chiamata ogni ora dal database (codice interno x-dsp-cron); scarica il PDF solo se c'è un documento nuovo
// - se il documento non si legge per intero non si salva niente: nell'app resta la versione precedente
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getDocumentProxy } from "npm:unpdf@0.12.1";
import { type Item, parseDoc } from "./bop.ts";
import { aggiornaGare } from "./gare.ts";

const ELENCO = "https://guide.lemansultimate.com/api/v2/help_center/en-gb/categories/16364289061135/articles.json?per_page=30&sort_by=created_at&sort_order=desc";
const DA = "2026-07-01"; // i documenti prima della 1.4 hanno colonne diverse
const UA = { "User-Agent": "DSP-eSport-Manager" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function leggiPdf(url: string): Promise<Item[][]> {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`PDF: risposta ${r.status}`);
  const pdf = await getDocumentProxy(new Uint8Array(await r.arrayBuffer()));
  const pagine: Item[][] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const c = await (await pdf.getPage(i)).getTextContent();
    // deno-lint-ignore no-explicit-any
    pagine.push(c.items.map((t: any) => ({ s: t.str ?? "", x: t.transform?.[4] ?? 0, y: t.transform?.[5] ?? 0, w: t.width ?? 0 })));
  }
  return pagine;
}

// deno-lint-ignore no-explicit-any
async function aggiorna(db: any): Promise<string> {
  const r = await fetch(ELENCO, { headers: UA, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`guida ufficiale: risposta ${r.status}`);
  // deno-lint-ignore no-explicit-any
  const articoli = ((await r.json()).articles ?? []).filter((a: any) => /balance of performance/i.test(a.title ?? "") && String(a.created_at) >= DA);
  if (!articoli.length) throw new Error("nessun documento trovato nella guida ufficiale");
  const { data: noti, error } = await db.from("lmu_bop").select("article_id,pdf_url");
  if (error) throw new Error(error.message);
  const nuovi: string[] = [], errori: string[] = [];
  // al massimo 2 documenti per giro, dal più recente
  let letti = 0;
  for (const a of articoli) {
    const pdf = String(a.body ?? "").match(/https:\/\/lemansultimate\.com\/[^"'\s<>]+\.pdf/)?.[0];
    if (!pdf) { errori.push(`${a.title}: PDF non trovato`); continue; }
    if (noti.some((n: { article_id: string; pdf_url: string }) => n.article_id === String(a.id) && n.pdf_url === pdf)) continue;
    if (++letti > 2) break;
    try {
      const d = parseDoc(await leggiPdf(pdf));
      const { error: e } = await db.from("lmu_bop").upsert({
        article_id: String(a.id), version: d.versione, valid_from: d.data, published_at: a.created_at, page_url: a.html_url, pdf_url: pdf, tracks: d.circuiti, fetched_at: new Date().toISOString(),
      }, { onConflict: "article_id" });
      if (e) throw new Error(e.message);
      nuovi.push(d.versione);
    } catch (e) { errori.push(`${a.title}: ${(e as Error).message}`); }
  }
  return [nuovi.length ? `letto BoP ${nuovi.join(", ")}` : "nessun BoP nuovo", ...errori].join(" · ");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Metodo non consentito" });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, db: { schema: "dsp" } });
  const { data: p } = await db.from("twitch_private").select("cron_token").eq("id", 1).single();
  const cron = req.headers.get("x-dsp-cron");
  if (!cron || !p || p.cron_token !== cron) return json(401, { error: "Codice interno non valido" });
  let esito: string, ok = true;
  try { esito = await aggiorna(db); } catch (e) { ok = false; esito = e instanceof Error ? e.message : String(e); }
  // i dati delle gare sono un di più: se mancano, il BoP resta valido
  const b = await req.json().catch(() => ({}));
  try { esito += ` · ${await aggiornaGare(db, Math.min(12, Number(b?.quante) || 3))}`; } catch (e) { esito += ` · dati delle gare non letti: ${(e as Error).message}`; }
  await db.from("lmu_settings").update({ bop_checked_at: new Date().toISOString(), bop_result: esito }).eq("id", 1);
  return json(ok ? 200 : 502, { ok, esito });
});
