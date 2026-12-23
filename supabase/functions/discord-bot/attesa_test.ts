import { entro, moduloDopo } from "./attesa.ts";
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const dopo = <T>(ms: number, v: T) => new Promise<T>((ok) => setTimeout(() => ok(v), ms));
const base = (o: Record<string, unknown> = {}) => { const fine: Promise<unknown>[] = [], inviati: unknown[] = []; return { fine, inviati, o: { ms: 20, aggiorna: false, inglese: false, later: (p: Promise<unknown>) => { fine.push(p); }, completa: (d: unknown) => { inviati.push(d); return Promise.resolve(); }, ...o } }; };
Deno.test("risposta pronta in tempo: parte subito, niente attesa", async () => {
  const b = base(); eq(await entro(Promise.resolve({ type: 4, data: { content: "a" } }), b.o), { type: 4, data: { content: "a" } }); eq(b.fine.length, 0);
});
Deno.test("risposta lenta: prima l'attesa privata, poi il messaggio completo", async () => {
  const b = base(); eq(await entro(dopo(60, { type: 4, data: { content: "a", flags: 64, embeds: [1] } }), b.o), { type: 5, data: { flags: 64 } });
  await Promise.all(b.fine); eq(b.inviati, [{ embeds: [1], components: [], content: "a" }]);
  const c = base({ aggiorna: true }); eq(await entro(dopo(60, { type: 7, data: { content: "b" } }), c.o), { type: 6 }); await Promise.all(c.fine); eq(c.inviati.length, 1);
});
Deno.test("modulo in ritardo: diventa un pulsante che lo apre; errore: messaggio chiaro", async () => {
  const m = { type: 9, data: { custom_id: "dsp:who:abs:x" } };
  const b = base({ inglese: true }); await entro(dopo(60, m), b.o); await Promise.all(b.fine);
  eq((b.inviati[0] as any).components[0].components[0], { type: 2, style: 1, label: "Write your nickname", custom_id: "dsp:form:abs:x" });
  eq(moduloDopo({ type: 4 }, false), { type: 4 });
  const e = base(); const r = await entro(Promise.reject(new Error("prova")), e.o); eq([r.type, r.data.content.startsWith("Qualcosa")], [4, true]);
});
