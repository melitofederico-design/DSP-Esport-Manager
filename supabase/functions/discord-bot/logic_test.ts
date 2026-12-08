// Prove della funzione discord-bot: deno test supabase/functions/discord-bot/logic.test.ts
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildMessage, type QueueRow, safe, verifyDiscord } from "./logic.ts";

const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");

Deno.test("firma di Discord: valida, alterata, vecchia, chiave sbagliata", async () => {
  const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub = hex(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  const ts = String(Math.floor(Date.now() / 1000));
  const body = '{"type":1}';
  const sig = hex(new Uint8Array(await crypto.subtle.sign("Ed25519", kp.privateKey, new TextEncoder().encode(ts + body))));
  assert(await verifyDiscord(pub, sig, ts, body));
  assert(!(await verifyDiscord(pub, sig, ts, '{"type":3}')));
  const old = String(Math.floor(Date.now() / 1000) - 3600);
  const sigOld = hex(new Uint8Array(await crypto.subtle.sign("Ed25519", kp.privateKey, new TextEncoder().encode(old + body))));
  assert(!(await verifyDiscord(pub, sigOld, old, body)));
  const other = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub2 = hex(new Uint8Array(await crypto.subtle.exportKey("raw", other.publicKey)));
  assert(!(await verifyDiscord(pub2, sig, ts, body)));
  assert(!(await verifyDiscord("", sig, ts, body)));
  assert(!(await verifyDiscord(pub, "zz", ts, body)));
});

const ev = { id: "11111111-1111-1111-1111-111111111111", title: "Abu Dhabi", round_number: 9, starts_on: "2026-12-14", start_time: "21:30:00", code: "F1" };
const row = (p: Partial<QueueRow>): QueueRow => ({ kind: "absent", pos: 1, driver_id: "d", nickname: "X", team_name: null, role: "official",
  at: "2026-12-10T20:14:07Z", in_time: true, paired_driver_id: null, paired_nickname: null, ...p });

Deno.test("messaggio della gara: fila, abbinamenti, pulsanti", () => {
  const m = buildMessage(ev, [
    row({ pos: 1, nickname: "PilotaA", team_name: "Red Bull", paired_nickname: "WildX" }),
    row({ pos: 2, nickname: "PilotaB", team_name: "Ferrari", at: "2026-12-11T08:02:51Z" }),
    row({ kind: "offer", pos: 1, nickname: "WildX", role: "wild_card", paired_nickname: "PilotaA", in_time: null }),
  ], false);
  assertStringIncludes(m.content, "**F1 · Round 9 – Abu Dhabi**");
  assertStringIncludes(m.content, "1. PilotaA – Red Bull · 10/12 21:14:07 → sostituito da **WildX**");
  assertStringIncludes(m.content, "2. PilotaB – Ferrari · 11/12 09:02:51 → cerca sostituto");
  assertStringIncludes(m.content, "1. WildX (wild card)");
  assertEquals(m.components[0].components.map((c) => c.custom_id), [`dsp:abs:${ev.id}`, `dsp:off:${ev.id}`, `dsp:out:${ev.id}`]);
  assertEquals(m.allowed_mentions, { parse: [] });
});

Deno.test("messaggio chiuso: senza pulsanti; nickname senza menzioni né formattazione", () => {
  const m = buildMessage(ev, [row({ nickname: "@everyone **x**", in_time: false })], true);
  assertEquals(m.components.length, 0);
  assert(!m.content.includes("@everyone"));
  assertStringIncludes(m.content, "(in ritardo)");
  assertEquals(safe("a_b*c`d@e"), "abcde");
});

Deno.test("messaggio lungo: resta sotto il limite di Discord", () => {
  const many = Array.from({ length: 80 }, (_, i) => row({ pos: i + 1, nickname: `Pilota${i}NomeLungo`, team_name: "Scuderia Molto Lunga" }));
  assert(buildMessage(ev, many, false).content.length <= 2000);
});
