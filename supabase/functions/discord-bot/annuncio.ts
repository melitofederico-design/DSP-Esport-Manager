// Annuncio con immagine in un canale (richiesta DSP del 24/12/2026: auguri di Natale). Solo azione interna, dopo l'ok del proprietario.
// Senza apply controlla soltanto canale, permessi e immagine. Lo stesso testo non esce due volte.
import { basePerms, channelPerms, type Channel, type Role } from "./rolesMerge.ts";

// deno-lint-ignore no-explicit-any
type Api = (path: string, init?: RequestInit) => Promise<any>;
export type Annuncio = { channel?: string; text?: string; image?: string; everyone?: boolean; apply?: boolean };
const SERVONO: [string, bigint][] = [["vedere il canale", 1n << 10n], ["scrivere", 1n << 11n], ["allegare file", 1n << 15n]];
const TUTTI = 1n << 17n;

export async function annuncio(api: Api, invia: (channelId: string, body: FormData) => Promise<{ id: string; mention_everyone?: boolean }>, immagine: (path: string) => Promise<Blob>, g: string, a: Annuncio) {
  const text = String(a.text ?? "").trim(), img = String(a.image ?? "");
  if (!text || text.length > 2000) throw new Error("testo mancante o più lungo di 2000 caratteri");
  if (!a.everyone && /@(everyone|here)/.test(text)) throw new Error("il testo contiene @everyone ma il tag non è stato chiesto");
  if (img && !/^annunci\/[a-z0-9-]+\.png$/.test(img)) throw new Error("immagine non valida");
  const chs = (await api(`/guilds/${g}/channels`) as Channel[]).filter((c) => (c.type === 0 || c.type === 5) && c.name.replace(/^[^\p{L}\p{N}]+/u, "") === a.channel);
  if (chs.length !== 1) throw new Error(`canale "${a.channel}" trovato ${chs.length} volte`);
  const me = await api("/users/@me"), m = await api(`/guilds/${g}/members/${me.id}`);
  const roles = new Map((await api(`/guilds/${g}/roles`) as Role[]).map((r) => [r.id, r]));
  const p = channelPerms(g, basePerms(g, roles, m.roles), me.id, m.roles, chs[0].permission_overwrites ?? []);
  const mancano = [...SERVONO, ...(a.everyone ? [["menzionare tutti", TUTTI] as [string, bigint]] : [])].filter(([, b]) => !(p & b)).map(([n]) => n);
  const file = img ? await immagine(img) : null;
  const recenti = await api(`/channels/${chs[0].id}/messages?limit=50`) as { author: { id: string }; content: string }[];
  const gia = recenti.some((x) => x.author.id === me.id && x.content.trim() === text);
  const stato = { canale: chs[0].name, mancano, gia_pubblicato: gia, caratteri: text.length, immagine_kb: file ? Math.round(file.size / 1024) : 0, tag: !!a.everyone };
  if (!a.apply || mancano.length || gia) return { ...stato, pubblicato: false };
  const body = new FormData(), nome = img.split("/").pop()!;
  body.append("payload_json", JSON.stringify({ content: text, allowed_mentions: { parse: a.everyone ? ["everyone"] : [] }, ...(file ? { attachments: [{ id: 0, filename: nome }] } : {}) }));
  if (file) body.append("files[0]", file, nome);
  const r = await invia(chs[0].id, body);
  return { ...stato, pubblicato: true, id: r.id, tag_riuscito: !!r.mention_everyone };
}
