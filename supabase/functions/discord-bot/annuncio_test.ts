import { annuncio } from "./annuncio.ts";
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const finto = (perms = 1n << 3n, msgs: unknown[] = []) => { const inviati: FormData[] = []; return { inviati,
  api: (p: string) => Promise.resolve(p.endsWith("/channels") ? [{ id: "1", name: "📢annunci", type: 5 }, { id: "2", name: "annunci-f1", type: 0 }] : p === "/users/@me" ? { id: "b" } : p.includes("/members/") ? { roles: ["r"] } : p.endsWith("/roles") ? [{ id: "g", name: "@everyone", permissions: "0", position: 0 }, { id: "r", name: "Bot", permissions: String(perms), position: 1 }] : msgs),
  invia: (c: string, f: FormData) => { eq(c, "1"); inviati.push(f); return Promise.resolve({ id: "9", mention_everyone: true }); }, img: () => Promise.resolve(new Blob(["x"])) }; };
const A = { channel: "annunci", text: "@everyone\nAuguri", image: "annunci/natale-2026.png", everyone: true };
Deno.test("annuncio: a vuoto non pubblica; con apply una volta sola, con tag e immagine", async () => {
  const f = finto(); eq((await annuncio(f.api, f.invia, f.img, "g", A)).pubblicato, false); eq(f.inviati.length, 0);
  const r = await annuncio(f.api, f.invia, f.img, "g", { ...A, apply: true }) as Record<string, unknown>; eq([r.pubblicato, r.tag_riuscito, r.canale], [true, true, "📢annunci"]);
  const p = JSON.parse(String(f.inviati[0].get("payload_json"))); eq([p.content, p.allowed_mentions, p.attachments[0].filename], [A.text, { parse: ["everyone"] }, "natale-2026.png"]); eq(f.inviati[0].get("files[0]") instanceof File, true);
  const g = finto(1n << 3n, [{ author: { id: "b" }, content: A.text }]); const d = await annuncio(g.api, g.invia, g.img, "g", { ...A, apply: true }); eq([d.pubblicato, d.gia_pubblicato, g.inviati.length], [false, true, 0]);
});
Deno.test("annuncio: senza permessi o con dati sbagliati non esce niente", async () => {
  const f = finto((1n << 10n) | (1n << 11n) | (1n << 15n)); const r = await annuncio(f.api, f.invia, f.img, "g", { ...A, apply: true }); eq([r.mancano, r.pubblicato, f.inviati.length], [["menzionare tutti"], false, 0]);
  for (const x of [{ text: "" }, { image: "../segreto.png" }, { channel: "nessuno" }, { everyone: false }]) { let e = false; try { await annuncio(f.api, f.invia, f.img, "g", { ...A, ...x, apply: true }); } catch { e = true; } eq(e, true); }
  await Deno.stat(new URL("../../../docs/discord/annunci/natale-2026.png", import.meta.url));
});
