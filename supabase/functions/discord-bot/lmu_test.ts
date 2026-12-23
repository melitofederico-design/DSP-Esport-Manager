import { type Api } from "./ingresso.ts";
import { type Answer, CANALE_LMU, clic, type Db, giorni, isLmu, type LmuEvent, lmuStep, martedi, messaggioEvento, orari, periodo, PISTE_ID, type Post, specchietto, type Week, weeksOf } from "./lmu.ts";
const ok = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const eq = (a: unknown, b: unknown) => ok(JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const ID = "11111111-1111-4111-8111-111111111111";
// settimana vera del 29/12/2026 (ridotta)
const W: Week = { weekStart: "2026-12-29", dailyRotation: { beginner: ["a", "b"] }, series: [
  { id: "a", kind: "daily", tier: "beginner", name: "LMGT3 Fixed", trackName: "Le Mans", trackVariant: "WEC", classes: ["LMGT3"], classesRaw: "LMGT3 Class", raceMinutes: 20, startEveryMinutes: 24 },
  { id: "b", kind: "daily", tier: "beginner", name: "Logitech", trackName: "Monza", trackVariant: "WEC", classes: ["LMGT3"], classesRaw: "McLaren 720S LMGT3", raceMinutes: 15, startEveryMinutes: 24 },
  { id: "w", kind: "weekly", name: "New Years", trackName: "Le Mans", trackVariant: "Mulsanne", classes: ["LMH"], classesRaw: "All", raceMinutes: 90, schedule: { days: ["Fri", "Mon"], timesUtc: ["01:00", "22:00"] } },
  { id: "s", kind: "special", name: "8 Hours at the Brickyard", trackName: "Indianapolis", trackVariant: "RC", classes: ["LMH", "LMP2WEC", "LMGT3"], classesRaw: "x", raceMinutes: 480, schedule: { days: ["Sat", "Sun"], timesUtc: ["01:00", "12:00", "18:00"] } }] };
const EV: LmuEvent = { id: ID, name: "8 Hours at the Brickyard", track: "Indianapolis", duration_hours: 8, week_start: "2026-12-29", classes: ["Hypercar", "WEC LMP2", "LMGT3"], slots: ["Sab 02:00", "Sab 13:00", "Sab 19:00", "Dom 02:00", "Dom 13:00", "Dom 19:00"], status: "scheduled" };

function fake(o: { mode?: string; channel?: string | null; weeks?: Week[]; posts?: Post[]; fail404?: boolean } = {}) {
  const calls: string[] = [], bodies: Record<string, any>[] = [], posts: Post[] = o.posts ?? [], cfg: any = { mode: o.mode ?? "spento", channel_id: o.channel === undefined ? "ch" : o.channel, role_name: "LMU" };
  const channels: any[] = [{ id: "cat", type: 4, name: "Team Esport LMU" }, { id: "info", type: 0, name: "ℹ️info-endurance", parent_id: "cat", position: 5 }, ...(cfg.channel_id ? [{ id: "ch", type: 0, name: CANALE_LMU, permission_overwrites: [{ id: "g", allow: "0", deny: "3072" }] }] : [])];
  const api: Api = (path, init) => {
    const m = init?.method ?? "GET";
    if (m !== "GET") { calls.push(`${m} ${path}`); bodies.push(init?.body ? JSON.parse(String(init.body)) : {}); }
    if (o.fail404 && m === "PATCH") return Promise.reject(new Error("Discord 404: Unknown Message"));
    if (path.endsWith("/roles")) return Promise.resolve([{ id: "77", name: "LMU" }]);
    if (path.endsWith("/channels") && m === "GET") return Promise.resolve(channels);
    if (path === "/users/@me") return Promise.resolve({ id: "me" });
    return Promise.resolve({ id: `m${calls.length}` });
  };
  let k = 0;
  const db: Db = { cfg: () => Promise.resolve({ ...cfg }), setCfg: (r) => { Object.assign(cfg, r); return Promise.resolve(); }, weeks: () => Promise.resolve(o.weeks ?? [W]), ensureEvent: () => Promise.resolve(EV), event: () => Promise.resolve(EV), answers: () => Promise.resolve([]),
    posts: () => Promise.resolve([...posts]), addPost: (p) => { posts.push({ ...p, id: `p${k++}` }); return Promise.resolve(); }, closePost: (id) => { posts.find((p) => p.id === id)!.closed = true; return Promise.resolve(); }, removePost: (id) => { posts.splice(posts.findIndex((p) => p.id === id), 1); return Promise.resolve(); } };
  return { api, db, calls, bodies, posts, cfg };
}
const at = (s: string) => Date.parse(s);

Deno.test("date e orari in italiano, notte dopo compresa", () => {
  eq([periodo("2026-12-29"), periodo("2026-12-01"), giorni(["2027-01-02", "2027-01-03"]), giorni(["2026-12-30", "2027-01-01"])], ["29 dicembre – 4 gennaio", "1 – 7 dicembre", "Sab 2 e dom 3 gennaio", "Mer 30 dicembre e ven 1 gennaio"]);
  eq(orari("2026-12-29", W.series[3]), ["🗓️ **Sab 2 e dom 3 gennaio**\n`02:00` `13:00` `19:00`"]);
  eq(orari("2026-12-22", { id: "x", kind: "weekly", name: "x", schedule: { days: ["Wed"], timesUtc: ["01:00", "03:00", "05:00", "07:00", "09:00", "11:00", "13:00", "15:00", "17:00", "19:00", "21:00", "23:00"] } }), ["🗓️ **Mer 23 dicembre**\nogni 2 ore, dalle `02:00` alle `00:00` (notte dopo)"]);
  eq([martedi("2026-12-29"), martedi("2027-01-04"), martedi("2027-01-05")], ["2026-12-29", "2026-12-29", "2027-01-05"]);
});
Deno.test("specchietto: riquadri, classi, tag solo se richiesto", () => {
  const m = specchietto(W, "77"), t = JSON.stringify(m);
  eq(m.embeds.map((e) => e.title), ["📅 29 dicembre – 4 gennaio", "🏆 SPECIAL EVENT", "⭐ GARA DELLA SETTIMANA", "🟢 BEGINNER"]);
  ok(m.content.startsWith("<@&77> ecco"), m.content); eq(m.allowed_mentions, { parse: [], roles: ["77"] });
  for (const x of ["🟥 Hypercar  🟦 LMP2 (WEC)  🟩 LMGT3", "🏁 Tutte le classi", "🟩 McLaren 720S LMGT3", "circa ogni 48 minuti", "Le Mans (Mulsanne)", "8 ore", "indianapolis-oro.png"]) ok(t.includes(x), `manca ${x}`);
  eq([specchietto(W).content, specchietto(W).allowed_mentions.roles], ["Ecco le gare della settimana! 🏁", []]);
});
Deno.test("specchietto lunghissimo: resta nel limite di Discord", () => {
  const big = { ...W, series: Array.from({ length: 90 }, (_, i) => ({ ...W.series[0], id: `x${i}`, name: "N".repeat(40), tier: ["beginner", "intermediate", "advanced"][i % 3] })) };
  const e = specchietto(big).embeds; ok(e.reduce((n, x) => n + x.title.length + x.description.length + (x.footer?.text.length ?? 0), 0) <= 6000 && e.every((x) => x.description.length <= 4096), "troppo lungo");
});
Deno.test("messaggio evento: nomi, niente menzioni nei nomi, chiuso senza pulsanti", () => {
  const a: Answer[] = [{ name: "Tizio@everyone", status: "yes", classes: [], slots: [] }, { name: "B", status: "no", classes: [], slots: [] }];
  const m = messaggioEvento(EV, a), d = m.embeds[0].description;
  ok(d.includes("Ci sono (1)**: Tizio@\u200beveryone") && d.includes("Forse (0)**") && !d.includes("B,"), d);
  eq([m.components.length, messaggioEvento(EV, a, true).components.length], [1, 0]);
});
Deno.test("clic: più classi, più orari, poi salva", async () => {
  const saved: unknown[] = [];
  const st = { event: () => Promise.resolve(EV), answer: (...x: unknown[]) => { saved.push(x); return Promise.resolve({ linked: false }); } };
  const a: any = await clic(st, `lmu:p:yes:${ID}`, [], false); eq([a.type, a.data.flags, a.data.components[0].components[0].max_values], [4, 64, 3]);
  const b: any = await clic(st, `lmu:c:yes:${ID}`, ["LMGT3", "Hypercar"], true); const c = b.data.components[0].components[0];
  eq([b.type, c.custom_id, c.max_values, c.options[2].label], [7, `lmu:s:yes:5:${ID}`, 6, "Sab 2 gennaio · 19:00"]); ok(isLmu(c.custom_id), "id non riconosciuto");
  const d: any = await clic(st, c.custom_id, ["Sab 19:00", "Dom 13:00"], true);
  eq(saved, [[ID, "yes", ["Hypercar", "LMGT3"], ["Sab 19:00", "Dom 13:00"]]]); ok(d.saved === ID && d.data.content.includes("lo staff ti collega"), d.data.content);
  await clic(st, `lmu:p:no:${ID}`, [], false); eq(saved[1], [ID, "no", [], []]);
  const chiuso = await clic({ ...st, event: () => Promise.resolve({ ...EV, status: "completed" }) }, `lmu:p:yes:${ID}`, [], false); ok(!chiuso.saved && String(chiuso.data.content).includes("non è più aperto"), "evento chiuso");
  ok(!isLmu(`lmu:p:boh:${ID}`) && !isLmu("dsp:abs:x"), "id estraneo");
});
Deno.test("prepara: canale solo per amministratori; prova senza tag; apri toglie le prove", async () => {
  const f = fake({ channel: null }); await lmuStep(f.api, f.db, "g", "prepara", at("2026-12-23T18:00:00Z"));
  eq([f.calls, f.bodies[0].name, f.bodies[0].parent_id, f.bodies[0].permission_overwrites.map((o: any) => [o.id, o.allow, o.deny])], [["POST /guilds/g/channels"], CANALE_LMU, "cat", [["g", "0", "3072"], ["me", "68608", "0"]]]);
  const p = fake(); eq(await lmuStep(p.api, p.db, "g", "prova", at("2026-12-23T18:00:00Z")), { settimana: "2026-12-29", specchietto: true, eventi: 1 });
  ok(p.bodies.every((b) => !b.allowed_mentions.roles.length && !b.content.includes("<@&")), "la prova non deve taggare");
  await lmuStep(p.api, p.db, "g", "apri", at("2026-12-24T18:00:00Z"));
  eq([p.posts.length, p.cfg.mode, p.calls.slice(2)], [0, "attivo", ["DELETE /channels/ch/messages/m1", "DELETE /channels/ch/messages/m2", "PATCH /channels/ch"]]);
  eq(p.bodies[4].permission_overwrites.map((o: any) => o.id), ["g", "77"]);
});
Deno.test("giro: martedì dalle 12, un tag solo, mai due volte", async () => {
  const f = fake({ mode: "attivo" });
  await lmuStep(f.api, f.db, "g", "giro", at("2026-12-29T10:04:00Z")); eq(f.calls, []);
  await lmuStep(f.api, f.db, "g", "giro", at("2026-12-29T11:04:00Z")); eq(f.calls.length, 2);
  eq(f.bodies.map((b) => b.allowed_mentions.roles.length), [1, 0]);
  await lmuStep(f.api, f.db, "g", "giro", at("2026-12-29T11:05:00Z")); eq(f.calls.filter((c) => c.startsWith("POST")).length, 2);
  const s = fake({ mode: "spento" }); await lmuStep(s.api, s.db, "g", "giro", at("2026-12-29T11:04:00Z")); eq(s.calls, []);
  const v = fake({ mode: "attivo", weeks: [{ ...W, weekStart: "2026-12-22" }] }); await lmuStep(v.api, v.db, "g", "giro", at("2026-12-29T11:04:00Z")); eq(v.calls, []);
});
Deno.test("giro: a fine settimana chiude; messaggio cancellato a mano non blocca", async () => {
  const post = (): Post => ({ id: "z", kind: "evento", week_start: "2026-12-29", event_id: ID, channel_id: "ch", message_id: "9", test: false, closed: false });
  const f = fake({ posts: [post()] }); await lmuStep(f.api, f.db, "g", "giro", at("2027-01-05T06:00:00Z")); eq([f.posts[0].closed, f.bodies[0].components], [true, []]);
  const x = fake({ posts: [post()], fail404: true }); await lmuStep(x.api, x.db, "g", "giro", at("2026-12-30T06:00:00Z")); eq(x.posts[0].closed, true);
});
Deno.test("lettura della pagina e immagini dei circuiti", async () => {
  const chunk = JSON.stringify(`x:{"weeks":${JSON.stringify([W])},"z":1}`).slice(1, -1);
  eq(weeksOf(`<script>self.__next_f.push([1,"${chunk}"])</script>`).length, 1); eq(weeksOf("<html></html>"), []);
  for (const p of PISTE_ID) for (const c of ["oro", "viola"]) await Deno.stat(new URL(`../../../docs/discord/lmu/${p}-${c}.png`, import.meta.url));
});
Deno.test("anticipa: esce subito con un tag solo e il martedì non si ripete", async () => {
  const f = fake({ mode: "attivo" });
  eq(await lmuStep(f.api, f.db, "g", "anticipa", at("2026-12-23T19:00:00Z")), { settimana: "2026-12-29", specchietto: true, eventi: 1 });
  eq(f.bodies.map((b) => b.allowed_mentions.roles.length), [1, 0]); eq(f.posts.map((p) => p.test), [false, false]);
  await lmuStep(f.api, f.db, "g", "giro", at("2026-12-29T11:04:00Z")); eq(f.calls.filter((c) => c.startsWith("POST")).length, 2);
  const s = fake({ mode: "spento" }); let err = ""; await lmuStep(s.api, s.db, "g", "anticipa", at("2026-12-23T19:00:00Z")).catch((e) => { err = e.message; }); ok(err && !s.calls.length, "spento: non deve pubblicare");
});
