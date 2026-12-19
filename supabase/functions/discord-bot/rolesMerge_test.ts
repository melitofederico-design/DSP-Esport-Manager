import { assertEquals } from "jsr:@std/assert@1";
import { BITS, channelPerms, names, planMerge, VIEW } from "./rolesMerge.ts";

const G = "g";
const SEND = BITS[1][1];
const roles = [
  { id: G, name: "@everyone", permissions: (VIEW | SEND).toString(), position: 0 },
  { id: "pc", name: "Pilota F1 PC", permissions: "0", position: 3 },
  { id: "xb", name: "Pilota F1 Xbox", permissions: "0", position: 2 },
  { id: "ps", name: "Pilota F1 PS", permissions: "0", position: 1 },
];
const members = [{ id: "a", roles: ["pc"] }, { id: "b", roles: ["xb"] }, { id: "c", roles: ["ps"] }, { id: "d", roles: [] }];

Deno.test("canale nascosto a tutti tranne ai piloti F1: il nuovo ruolo lo rende visibile, nessuna differenza", () => {
  const ow = [{ id: G, type: 0, allow: "0", deny: VIEW.toString() },
    ...["pc", "xb", "ps"].map((id) => ({ id, type: 0, allow: VIEW.toString(), deny: "0" }))];
  const p = planMerge(G, roles, [{ id: "c1", name: "piloti-f1", type: 0, permission_overwrites: ow }], members, ["pc", "xb", "ps"]);
  assertEquals(p.diffs, []);
  assertEquals(names(BigInt(p.overwrites[0].allow)), ["Vedere canale"]);
  assertEquals(p.affected, 3);
});

Deno.test("solo i PC lo vedono: nessuno perde niente, il canale lo vedono tutti (chi non lo vedeva lo guadagna)", () => {
  const ow = [{ id: G, type: 0, allow: "0", deny: VIEW.toString() }, { id: "pc", type: 0, allow: VIEW.toString(), deny: "0" }];
  const p = planMerge(G, roles, [{ id: "c2", name: "academy-pc", type: 0, permission_overwrites: ow }], members, ["pc", "xb", "ps"]);
  assertEquals(p.diffs.length, 1);
  assertEquals(p.diffs[0].members, 2);          // xbox e ps ora lo vedono
  assertEquals(p.diffs[0].lost, []);            // nessuno perde niente
});

Deno.test("permessi effettivi: un ruolo che concede vince sul divieto di un altro ruolo", () => {
  const ow = [{ id: "pc", type: 0, allow: "0", deny: SEND.toString() }, { id: "xb", type: 0, allow: SEND.toString(), deny: "0" }];
  const v = channelPerms(G, VIEW | SEND, "x", ["pc", "xb"], ow);
  assertEquals((v & SEND) !== 0n, true);
});
