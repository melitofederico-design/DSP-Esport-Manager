import { type Benvenuti, type Cfg, conferma, finale, giro, guidato, type Ingresso, nomeConfermato, type Store, testoBenvenuto } from "./guida.ts";
import { type Api, CANALE_ID, RUOLO_ATTESA, RUOLO_F1 } from "./ingresso.ts";
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const T0 = Date.parse("2026-12-22T12:00:00Z"), MIN = 60_000, J = "2026-12-22T11:59:00.123000+00:00";
const ATTIVO: Cfg = { mode: "attivo", test_username: null };

function fake(members: { id: string; username?: string; roles: string[]; joined?: string }[], failPost = false) {
  const calls: string[] = [], rows = new Map<string, Ingresso>();
  const roles = [{ id: "g", name: "@everyone", permissions: "1024" }, { id: "ac", name: RUOLO_F1, permissions: "0" }, { id: "att", name: RUOLO_ATTESA, permissions: "0" }, { id: "f1", name: "Pilota F1", permissions: "0" }];
  const nascosto = [{ id: "g", type: 0, allow: "0", deny: "1024" }];
  const api: Api = (path, init) => {
    const m = init?.method ?? "GET";
    if (m !== "GET") calls.push(`${m} ${path}`);
    if (failPost && /^\/channels\/(t|ben)\/messages$/.test(path)) return Promise.reject(new Error("500"));
    if (path.endsWith("/roles")) return Promise.resolve(roles);
    if (path.endsWith("/channels")) return Promise.resolve([{ id: "c", name: CANALE_ID, type: 0 }, { id: "ben", name: "benvenuto", type: 0 }, { id: "old", name: "piloti-f1", type: 0, permission_overwrites: nascosto },
      { id: "chat", name: "✍️piloti-f1", type: 0 }, { id: "com", name: "⚠️comunicati-f1", type: 0, permission_overwrites: [...nascosto, { id: "ac", type: 0, allow: "1024", deny: "0" }] }]);
    if (path.includes("/members?")) return Promise.resolve(members.map((x) => ({ user: { id: x.id, username: x.username ?? x.id }, roles: x.roles, joined_at: x.joined ?? J })));
    return Promise.resolve({ id: "t" });
  };
  const store: Store = {
    list: () => Promise.resolve([...rows.values()].map((r) => ({ ...r }))),
    save: (r) => { rows.set(r.user_id, { ...(rows.get(r.user_id) as Ingresso), ...r }); return Promise.resolve(); },
    remove: (id) => { rows.delete(id); return Promise.resolve(); },
  };
  return { api, store, calls, rows, go: async (at = T0, cfg = ATTIVO) => { calls.length = 0; return await giro(api, store, "g", cfg, at); } };
}

Deno.test("chiama una volta sola, solo chi è in attesa e non è già pilota", async () => {
  const f = fake([{ id: "u", roles: ["att"] }, { id: "v", roles: [] }, { id: "p", roles: ["att", "ac"] }]);
  eq((await f.go()).chiamati, 1);
  eq(f.calls, ["POST /channels/c/threads", "PUT /channels/t/thread-members/u", "POST /channels/t/messages"]);
  eq((await f.go(T0 + MIN)).chiamati, 0);
});
Deno.test("in prova guida solo l'utente di prova", async () => {
  const f = fake([{ id: "u", roles: ["att"] }, { id: "v", username: "tester", roles: ["att"] }]);
  await f.go(T0, { mode: "prova", test_username: "tester" });
  eq([...f.rows.keys()], ["v"]);
  eq([guidato(null, "x"), guidato({ mode: "spento", test_username: "x" }, "x"), guidato({ mode: "prova", test_username: null }, "")], [false, false, false]);
});
Deno.test("un solo promemoria, dopo 24 ore", async () => {
  const f = fake([{ id: "u", roles: ["att"] }]);
  await f.go();
  eq([(await f.go(T0 + 1439 * MIN)).promemoria, (await f.go(T0 + 1440 * MIN)).promemoria, (await f.go(T0 + 9999 * MIN)).promemoria], [0, 1, 0]);
});
Deno.test("Academy ricevuta per un'altra via senza ID EA: il promemoria arriva lo stesso", async () => {
  const chi = { id: "u", roles: ["att"] }, f = fake([chi]);
  await f.go(); chi.roles = ["att", "ac"];
  eq([(await f.go(T0 + 1440 * MIN)).promemoria, (await f.go(T0 + 1441 * MIN)).promemoria], [1, 0]);
});
Deno.test("già Pilota F1 con il ruolo provvisorio: si toglie solo quello, senza chiamarlo", async () => {
  const f = fake([{ id: "p", roles: ["att", "f1"] }, { id: "q", roles: ["f1"] }, { id: "a", roles: ["att", "ac"] }]);
  const r = await f.go(); eq([r.gia_piloti, r.chiamati, f.calls], [1, 0, ["DELETE /guilds/g/members/p/roles/att"]]);
});
Deno.test("finito: dopo un minuto toglie il ruolo provvisorio e chiude, una volta", async () => {
  const f = fake([{ id: "u", roles: ["att", "ac"] }]);
  f.rows.set("u", { user_id: "u", joined_at: J, thread_id: "t", called_at: J, reminded_at: null, done_at: new Date(T0).toISOString(), closed_at: null });
  await f.go(T0 + MIN / 2); eq(f.calls, []);
  await f.go(T0 + MIN); eq(f.calls, ["DELETE /guilds/g/members/u/roles/att", "PATCH /channels/t"]);
  await f.go(T0 + 2 * MIN); eq(f.calls, []);
});
Deno.test("uscito: la conversazione si chiude; rientrato: la guida riparte", async () => {
  const m = [{ id: "u", roles: ["att"], joined: J }], f = fake(m);
  await f.go();
  const back = m.pop()!;
  await f.go(T0 + MIN); eq(f.calls, ["PATCH /channels/t"]);
  m.push({ ...back, joined: "2026-12-22T13:00:00Z" });
  eq((await f.go(T0 + 70 * MIN)).chiamati, 1);
});
Deno.test("errore a metà: niente conversazioni vuote, si riprova", async () => {
  const f = fake([{ id: "u", roles: ["att"] }], true);
  eq((await f.go()).errori.length, 1);
  eq([f.calls.at(-1), f.rows.size], ["DELETE /channels/t", 0]);
});
Deno.test("conferma e finale: nome intatto entro i limiti, link solo ai canali visibili", async () => {
  const nome = "Nicolò D'Este_" + "x".repeat(18);
  const id = conferma(nome).components[0].components[0].custom_id;
  eq([id.length <= 100, nomeConfermato(id), nomeConfermato("dsp:eaok:@everyone")], [true, nome, null]);
  const b = (await finale(fake([]).api, "g", "Marco_46")).components[0].components.map((x) => x.url.split("/").pop());
  eq(b, ["com", "chat"]);
});

Deno.test("benvenuto: una volta sola, solo ai nuovi che hanno risposto alla domanda", async () => {
  const f = fake([{ id: "nuovo", roles: ["ir"] }, { id: "muto", roles: [] }, { id: "vecchio", roles: ["ir"], joined: "2026-01-01T00:00:00Z" }]);
  const visti = new Set<string>();
  const b = (since: string | null): Benvenuti => ({ since, list: () => Promise.resolve([...visti]), save: (id) => { visti.add(id); return Promise.resolve(); }, remove: (id) => { visti.delete(id); return Promise.resolve(); } });
  eq((await giro(f.api, f.store, "g", ATTIVO, T0, b(null))).benvenuti, 0);
  eq((await giro(f.api, f.store, "g", ATTIVO, T0, b("2026-12-22T00:00:00Z"))).benvenuti, 1);
  eq((await giro(f.api, f.store, "g", ATTIVO, T0, b("2026-12-22T00:00:00Z"))).benvenuti, 0);
  eq([...visti], ["nuovo"]);
  const k = fake([{ id: "altro", roles: ["ir"] }], true);
  eq([(await giro(k.api, k.store, "g", ATTIVO, T0, b("2026-12-22T00:00:00Z"))).errori.length, visti.has("altro")], [1, false]);
});
Deno.test("benvenuto: canali cliccabili, quelli mancanti si saltano, sotto i 2000 caratteri", () => {
  const x = testoBenvenuto("123", [{ id: "9", name: "chat-generale-🗨", type: 0 }]);
  eq([x.includes("<#9>"), x.includes("Leggi le"), x.includes("<@123>"), x.length < 2000], [true, false, true, true]);
});
