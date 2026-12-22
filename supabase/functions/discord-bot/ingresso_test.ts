import { applyEaId, cleanEaId, ingressoSetup, type Api, RUOLO_NUOVO } from "./ingresso.ts";
const eq = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };

const ROLES = [{ id: "g", name: "@everyone", position: 0, permissions: "0" }, { id: "n", name: RUOLO_NUOVO, position: 1, permissions: "0" },
  { id: "b", name: "DSP Esport", position: 2, permissions: "0" }, { id: "p", name: "Pilota F1", position: 3, permissions: "0" }];
function fake(failNick = false) {
  const calls: string[] = [];
  const api: Api = (path, init) => {
    const m = init?.method ?? "GET";
    if (m !== "GET") calls.push(`${m} ${path}`);
    if (failNick && m === "PATCH") return Promise.reject(new Error("403"));
    if (path.endsWith("/roles") && m === "GET") return Promise.resolve(ROLES);
    if (path === "/users/@me") return Promise.resolve({ id: "me" });
    if (path.endsWith("/members/me")) return Promise.resolve({ roles: ["b"] });
    if (path.endsWith("/channels")) return Promise.resolve([{ id: "c", name: "benvenuto", type: 0, permission_overwrites: [{ id: "g", type: 0, allow: "1024", deny: "2048" }] }]);
    return Promise.resolve({});
  };
  return { api, calls };
}

Deno.test("cleanEaId: accetta i nomi veri, rifiuta vuoti, lunghi e menzioni", () => {
  eq(cleanEaId("  Marco_46 "), "Marco_46");
  eq(cleanEaId("Nicolò D'Este"), "Nicolò D'Este");
  eq([cleanEaId("a"), cleanEaId("x".repeat(33)), cleanEaId("@everyone"), cleanEaId("")], [null, null, null, null]);
});
Deno.test("applyEaId: cambia il nome e poi dà il ruolo", async () => {
  const f = fake();
  await applyEaId(f.api, "g", "u", [], "n", "Marco_46");
  eq(f.calls, ["PATCH /guilds/g/members/u", "PUT /guilds/g/members/u/roles/n"]);
});
Deno.test("applyEaId: un pilota già iscritto non viene toccato; ruolo sbagliato rifiutato", async () => {
  const f = fake();
  await applyEaId(f.api, "g", "u", ["p"], "n", "Marco_46");
  await applyEaId(f.api, "g", "u", [], "p", "Marco_46");
  eq(f.calls, []);
});
Deno.test("applyEaId: se il nome non si può cambiare, niente ruolo", async () => {
  const f = fake(true);
  await applyEaId(f.api, "g", "u", [], "n", "Marco_46");
  eq(f.calls, ["PATCH /guilds/g/members/u"]);
});
Deno.test("ingressoSetup: senza permessi elenca cosa manca e non fa niente", async () => {
  const f = fake();
  const r = await ingressoSetup(f.api, "g", "benvenuto", true);
  eq(r.fatto, false);
  eq(r.mancano.length, 3);
  eq(f.calls, []);
});
