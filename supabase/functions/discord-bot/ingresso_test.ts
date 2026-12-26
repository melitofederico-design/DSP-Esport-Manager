import { applyEaId, cleanEaId, ingressoStep, type Api, CANALE_ID, RUOLO_ATTESA, RUOLO_F1 } from "./ingresso.ts";
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const role = (id: string, name: string, position: number, permissions = "0") => ({ id, name, position, permissions });

function fake(o: { failNick?: boolean; attesa?: boolean; vecchioMembri?: number } = {}) {
  const calls: string[] = [], bodies: Record<string, unknown> = {};
  const roles = [role("g", "@everyone", 0), role("v", "Aspirante pilota", 1), role("ac", RUOLO_F1, 5), role("p", "Pilota F1", 6), role("adm", "Amministratore", 9, "8"),
    ...(o.attesa === false ? [] : [role("att", RUOLO_ATTESA, 1)])];
  const api: Api = (path, init) => {
    const m = init?.method ?? "GET";
    if (m !== "GET") { calls.push(`${m} ${path}`); if (init?.body) bodies[`${m} ${path}`] = JSON.parse(String(init.body)); }
    if (o.failNick && m === "PATCH") return Promise.reject(new Error("Discord 403"));
    if (m === "GET") {
      if (path === "/guilds/g") return Promise.resolve({ owner_id: "own" });
      if (path === "/users/@me") return Promise.resolve({ id: "me" });
      if (path.endsWith("/members/me")) return Promise.resolve({ roles: ["adm"] });
      if (path.includes("/members?")) return Promise.resolve(Array.from({ length: o.vecchioMembri ?? 0 }, () => ({ roles: ["v"] })));
      if (path.endsWith("/roles")) return Promise.resolve(roles);
      if (path.endsWith("/channels")) return Promise.resolve([{ id: "b", name: "benvenuto", type: 0, parent_id: "cat" }, { id: "pe", name: "permessi", type: 0, parent_id: "cat" }, { id: "po", name: "permessi-old", type: 0 },
        { id: "re", name: "regole", type: 0, permission_overwrites: [{ id: "g", type: 0, allow: "3072", deny: "0" }, { id: "mod", type: 0, allow: "0", deny: "0" }] }, { id: "dis", name: "CANALI DISMESSI", type: 4 }, ...(o.attesa === false ? [] : [{ id: "c", name: CANALE_ID, type: 0 }])]);
      if (path.startsWith("/channels/b/messages")) return Promise.resolve([
        { id: "1", author: { id: "me" }, components: [{ components: [{ custom_id: "dsp:ea:123" }] }] },
        { id: "2", author: { id: "me" }, components: [] }, { id: "3", author: { id: "altro" }, components: [] }]);
      if (path.includes("/messages")) return Promise.resolve([]);
      if (path.endsWith("/onboarding")) return Promise.resolve({ enabled: false, prompts: [{ id: "q", title: "Su che simulatori corri?", options: [
        { id: "o1", title: "Formula 1", role_ids: ["ac"], channel_ids: [], emoji: { id: null, name: "🏎️" } }, { id: "o2", title: "iRacing", role_ids: ["ir"], channel_ids: [] }] }] });
    }
    return Promise.resolve({ id: "new" });
  };
  return { api, calls, bodies };
}

Deno.test("cleanEaId: accetta i nomi veri, rifiuta vuoti, lunghi e menzioni", () => {
  eq([cleanEaId("  Marco_46 "), cleanEaId("Nicolò D'Este")], ["Marco_46", "Nicolò D'Este"]);
  eq([cleanEaId("a"), cleanEaId("x".repeat(33)), cleanEaId("@everyone"), cleanEaId("")], [null, null, null, null]);
});
Deno.test("ID EA: nome, ruolo Academy e, alla fine, via il ruolo provvisorio", async () => {
  const f = fake();
  const r = await applyEaId(f.api, "g", "u", ["att"], "Marco_46");
  eq(f.calls, ["PATCH /guilds/g/members/u", "PUT /guilds/g/members/u/roles/ac"]);
  await r.after!();
  eq(f.calls[2], "DELETE /guilds/g/members/u/roles/att");
});
Deno.test("ID EA: chi è già pilota non viene rinominato", async () => {
  const f = fake();
  await applyEaId(f.api, "g", "u", ["p"], "Marco_46");
  eq(f.calls, []);
});
Deno.test("ID EA: staff e proprietario ricevono la spiegazione giusta, gli altri l'avviso; mai il ruolo", async () => {
  const f = fake({ failNick: true });
  const t = async (u: string, roles: string[]) => (await applyEaId(f.api, "g", u, roles, "Marco_46")).text.includes("staff: Discord");
  eq([await t("u", ["adm"]), await t("own", []), await t("u", ["att"])], [true, true, false]);
  eq(f.calls.some((c) => c.startsWith("PUT")), false);
});
Deno.test("rimuovi: solo il messaggio con il pulsante; il ruolo solo se nessuno lo ha", async () => {
  const f = fake();
  await ingressoStep(f.api, "g", "rimuovi");
  eq(f.calls, ["DELETE /channels/b/messages/1", "DELETE /guilds/g/roles/v"]);
  const h = fake({ vecchioMembri: 2 });
  await ingressoStep(h.api, "g", "rimuovi");
  eq(h.calls, ["DELETE /channels/b/messages/1"]);
});
Deno.test("prepara: il canale nuovo è chiuso a tutti tranne al ruolo provvisorio", async () => {
  const f = fake({ attesa: false });
  await ingressoStep(f.api, "g", "prepara");
  eq(f.calls, ["POST /guilds/g/roles", "POST /guilds/g/channels", "POST /channels/new/messages"]);
  const ow = (f.bodies["POST /guilds/g/channels"] as { permission_overwrites: { id: string; allow: string; deny: string }[] }).permission_overwrites;
  eq([ow[0].id, ow[0].deny, ow[1].allow], ["g", "3072", "66560"]);
});
Deno.test("domanda: cambia solo Formula 1 e non accende l'onboarding", async () => {
  const f = fake();
  await ingressoStep(f.api, "g", "domanda");
  const b = f.bodies["PUT /guilds/g/onboarding"] as { enabled?: boolean; prompts: { options: { role_ids: string[] }[] }[] };
  eq([b.enabled, b.prompts[0].options.map((o) => o.role_ids)], [undefined, [["att"], ["ir"]]]);
});
Deno.test("stato: non modifica niente", async () => {
  const f = fake();
  await ingressoStep(f.api, "g", "stato");
  eq(f.calls, []);
});

Deno.test("canali: permessi nascosto tra i dismessi, regole in sola lettura", async () => {
  const f = fake();
  await ingressoStep(f.api, "g", "canali");
  eq(f.calls, ["PATCH /channels/pe", "PATCH /channels/re"]);
  eq(f.bodies["PATCH /channels/pe"], { parent_id: "dis", permission_overwrites: [{ id: "g", type: 0, allow: "0", deny: "1024" }] });
  const ow = (f.bodies["PATCH /channels/re"] as { permission_overwrites: { id: string; allow: string; deny: string }[] }).permission_overwrites;
  const e = ow.find((o) => o.id === "g")!;
  eq([ow.length, BigInt(e.allow) === (1024n | 65536n), (BigInt(e.deny) & 2048n) !== 0n, (BigInt(e.deny) & 1024n) !== 0n], [2, true, true, false]);
});
Deno.test("Academy già data ma ID EA mancante: si completa; un Pilota F1 resta com'è", async () => {
  const calls: string[] = [];
  const api: Api = (p, i) => { if (i?.method) calls.push(`${i.method} ${p}`); return Promise.resolve(p.endsWith("/roles") ? [{ id: "ac", name: "Pilota Academy F1", position: 1, permissions: "0" }, { id: "att", name: "In attesa ID EA", position: 1, permissions: "0" }, { id: "f", name: "Pilota F1", position: 2, permissions: "0" }] : {}); };
  const r = await applyEaId(api, "g", "u", ["att", "ac"], "Marco_46");
  if (!r.ok || !r.after || calls[0] !== "PATCH /guilds/g/members/u") throw new Error(JSON.stringify([r, calls]));
  calls.length = 0;
  for (const ruoli of [["att", "f"], ["att", "ac", "f"], ["ac"]]) if ((await applyEaId(api, "g", "u", ruoli, "Marco_46")).ok) throw new Error(ruoli.join());
  if (calls.length) throw new Error(calls.join());
});
Deno.test("stato: dice da dove arriva il ruolo provvisorio di un Pilota F1, senza modificare niente", async () => {
  const id = String(BigInt(Date.parse("2026-12-24T10:00:00Z") - 1420070400000) << 22n);
  const api: Api = (p, i) => { if (i?.method) throw new Error(p); return Promise.resolve(p.endsWith("/roles") ? [{ id: "ac", name: "Pilota Academy F1", position: 1, permissions: "0" }, { id: "att", name: "In attesa ID EA", position: 1, permissions: "0" }, { id: "f", name: "Pilota F1", position: 2, permissions: "0" }]
    : p.endsWith("/channels") ? [] : p === "/users/@me" ? { id: "b" } : p.includes("/members?") ? [{ user: { id: "u", username: "x" }, roles: ["att", "f"], joined_at: "j" }] : p.includes("/members/") ? { roles: [] }
    : { audit_log_entries: [{ id, target_id: "u", user_id: "u", changes: [{ key: "$add", new_value: [{ id: "att" }] }] }], users: [] }); };
  const r = await ingressoStep(api, "g", "stato") as Record<string, unknown>;
  if (JSON.stringify([r.attesa_data_da, r.academy_data_da]) !== JSON.stringify([[{ membro: "x", entrato: "j", da: "il pilota stesso (Onboarding)", quando: "2026-12-24T10:00:00.000Z" }], []])) throw new Error(JSON.stringify(r));
});
