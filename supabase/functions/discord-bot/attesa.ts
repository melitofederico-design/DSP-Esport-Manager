// Discord aspetta una risposta per 3 secondi, ma da fredda la funzione può metterci di più (23/12/2026).
// Se il lavoro non è pronto entro "ms", si risponde subito "un attimo" e il messaggio si completa appena è pronto.
// deno-lint-ignore no-explicit-any
type Risposta = { type: number; data?: any };
const EPHEMERAL = 64;
const ERRORE = "Qualcosa non ha funzionato, riprova tra poco. / Something went wrong, please try again shortly.";

/** Un modulo non si può aprire dopo l'attesa: al suo posto un pulsante che lo apre. */
export const moduloDopo = (r: Risposta, inglese: boolean): Risposta => r.type !== 9 ? r : { type: 4, data: {
  content: inglese ? "It's your first time: tell us who you are." : "È la prima volta: dicci chi sei.",
  components: [{ type: 1, components: [{ type: 2, style: 1, label: inglese ? "Write your nickname" : "Scrivi il tuo nickname", custom_id: String(r.data.custom_id).replace(/^dsp:who:/, "dsp:form:") }] }] } };

export async function entro(lavoro: Promise<Risposta>, o: { ms: number; aggiorna: boolean; inglese: boolean; later: (p: Promise<unknown>) => void; completa: (data: unknown) => Promise<unknown> }): Promise<Risposta> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const sicuro = lavoro.catch((e): Risposta => { console.error("risposta", (e as Error).message); return { type: 4, data: { content: ERRORE, flags: EPHEMERAL } }; });
  const primo = await Promise.race([sicuro, new Promise<null>((ok) => { t = setTimeout(() => ok(null), o.ms); })]);
  clearTimeout(t);
  if (primo) return primo;
  o.later(sicuro.then((r) => {
    const { flags: _f, ...data } = moduloDopo(r, o.inglese).data ?? {};
    return o.completa({ embeds: [], components: [], ...data });
  }).catch((e) => console.error("risposta in ritardo", (e as Error).message)));
  // 6 = il messaggio privato resta com'è finché non si aggiorna; 5 = "sta scrivendo…", visibile solo a chi ha premuto
  return o.aggiorna ? { type: 6 } : { type: 5, data: { flags: EPHEMERAL } };
}
