// Prove della funzione discord-bot: deno test supabase/functions/discord-bot/logic_test.ts
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildWeekMessage, mondayOf, planPosts, publishAt, type QueueRow, type Race, safe, verifyDiscord } from "./logic.ts";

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

const f1 = { id: "11111111-1111-1111-1111-111111111111", title: "Japan", round_number: 10, starts_on: "2026-12-14", start_time: "21:30:00", code: "F1" };
const f2 = { id: "22222222-2222-2222-2222-222222222222", title: "Japan", round_number: 10, starts_on: "2026-12-16", start_time: null, code: "F2" };
const row = (p: Partial<QueueRow>): QueueRow => ({ kind: "absent", pos: 1, driver_id: "d", nickname: "X", team_name: null, role: "official",
  at: "2026-12-10T20:14:07Z", in_time: true, paired_driver_id: null, paired_nickname: null, ...p });

Deno.test("messaggio della settimana: un riquadro e i pulsanti per ogni categoria", () => {
  const m = buildWeekMessage([
    { ev: f2, queue: [], closed: false },
    { ev: f1, queue: [
      row({ pos: 1, nickname: "PilotaA", team_name: "Red Bull", paired_nickname: "WildX" }),
      row({ pos: 2, nickname: "PilotaB", team_name: "Ferrari", at: "2026-12-11T08:02:51Z" }),
      row({ kind: "offer", pos: 1, nickname: "WildX", role: "wild_card", paired_nickname: "PilotaA", in_time: null }),
    ], closed: false },
  ]);
  assertStringIncludes(m.embeds[0].description, "Chi segna prima l'assenza viene sostituito per primo");
  assertEquals(m.embeds.length, 3);
  assertEquals(m.embeds[1].title, "🏎️ F1 · ROUND 10 · 🇯🇵 JAPAN");          // in ordine di data
  assertStringIncludes(m.embeds[1].description, "1. **PilotaA** · Red Bull\n↳ gio 10, 21:14 · ✅ sostituito da **WildX**");
  assertStringIncludes(m.embeds[1].description, "2. **PilotaB** · Ferrari\n↳ ven 11, 09:02 · 🔎 cerca sostituto");
  assertStringIncludes(m.embeds[1].description, "1. **WildX** · wild card");
  assertStringIncludes(m.embeds[2].description, "_nessuno, per ora_");
  assertEquals(m.components.map((r) => r.components[0].label), ["F1 · Non ci sono", "F2 · Non ci sono", "English"]);
  assertEquals(m.components[0].components.map((c) => c.custom_id), [`dsp:abs:${f1.id}`, `dsp:off:${f1.id}`, `dsp:out:${f1.id}`]);
  assertEquals(m.allowed_mentions, { parse: [] });
});

Deno.test("testi personalizzati dallo staff; vuoti = predefiniti", () => {
  const items = [{ ev: f1, queue: [], closed: false }];
  const m = buildWeekMessage(items, { intro: "  Ciao piloti! Segnate le assenze.  ", btn_absent: "Assente", btn_offer: "", btn_cancel: null });
  assertEquals(m.embeds[0].description, "Ciao piloti! Segnate le assenze.");
  assertEquals(m.components[0].components.map((c) => c.label), ["F1 · Assente", "F1 · Posso sostituire", "F1 · Annulla"]);
  const long = buildWeekMessage(items, { intro: "x".repeat(5000), btn_absent: "y".repeat(200) });
  assertEquals(long.embeds[0].description.length, 1800);
  assertEquals(long.components[0].components[0].label.length <= 80, true);
  const closed = buildWeekMessage([{ ev: f1, queue: [], closed: true }], { closed: "Chiuse, grazie!" });
  assertEquals([closed.content, closed.embeds[0].description], ["", "Chiuse, grazie!"]);
});

Deno.test("gara passata: riquadro chiuso, senza i suoi pulsanti; nickname senza menzioni", () => {
  const m = buildWeekMessage([{ ev: f1, queue: [row({ nickname: "@everyone **x**", in_time: false })], closed: true }, { ev: f2, queue: [], closed: false }]);
  assertEquals(m.components.length, 2);                               // F2 + English
  assertStringIncludes(m.components[0].components[0].label, "F2");
  assert(!m.embeds[1].description.includes("@everyone"));
  assertStringIncludes(m.embeds[1].description, "ingiustificata (dopo le 20:00)");
  assertEquals(safe("Pilota_Rosso"), "Pilota\\_Rosso");               // su Discord si vede "Pilota_Rosso"
  assertEquals(safe("a*b`c@e"), "a\\*b\\`c@\u200be");
  assertEquals(buildWeekMessage([{ ev: f1, queue: [], closed: true }]).components.length, 0);
});

Deno.test("messaggio lungo: resta sotto i limiti di Discord", () => {
  const many = Array.from({ length: 80 }, (_, i) => row({ pos: i + 1, nickname: `Pilota${i}NomeLungo`, team_name: "Scuderia Molto Lunga" }));
  const m = buildWeekMessage([{ ev: f1, queue: many, closed: false }, { ev: f2, queue: many, closed: false }]);
  const total = m.embeds.reduce((n, e) => n + e.title.length + e.description.length, 0);
  assert(total <= 6000, `totale ${total}`);
  assert(m.embeds.every((e) => e.description.length <= 4096));
});

// Calendario: F2 mer 09/12, F1 lun 14/12, F2 mer 16/12 (settimana precedente: F1 lun 30/11, F2 mer 02/12, F1 lun 07/12)
const races: Race[] = [
  { id: "f1-30", starts_on: "2026-11-30", status: "completed" },
  { id: "f2-02", starts_on: "2026-12-02", status: "completed" },
  { id: "f1-07", starts_on: "2026-12-07", status: "completed" },
  { id: "f2-09", starts_on: "2026-12-09", status: "scheduled" },
  { id: "f1-14", starts_on: "2026-12-14", status: "scheduled" },
  { id: "f2-16", starts_on: "2026-12-16", status: "scheduled" },
];

Deno.test("quando pubblicare: 00:01 del giorno dopo l'ultima gara della settimana prima", () => {
  assertEquals(mondayOf("2026-12-16"), "2026-12-14");
  assertEquals(mondayOf("2026-12-14"), "2026-12-14");
  assertEquals(mondayOf("2026-12-13"), "2026-12-07");
  assertEquals(publishAt(races, "2026-12-14", 5), "2026-12-10 00:01");
  const skip = new Set(["f2-09"]);
  assertEquals(planPosts(races, skip, "2026-12-09 23:59", 5), []);
  assertEquals(planPosts(races, skip, "2026-12-10 00:01", 5), [["f1-14", "f2-16"]]);   // insieme, un solo messaggio
  assertEquals(planPosts(races, new Set([...skip, "f1-14", "f2-16"]), "2026-12-12 10:00", 5), []);
});

Deno.test("dopo una pausa: giorni prima della prima gara della settimana", () => {
  const afterBreak: Race[] = [{ id: "a", starts_on: "2026-11-02", status: "completed" }, { id: "b", starts_on: "2027-01-11", status: "scheduled" }];
  assertEquals(publishAt(afterBreak, "2027-01-11", 5), "2027-01-06 00:01");
  assertEquals(planPosts(afterBreak, new Set(), "2027-01-06 00:00", 5), []);
  assertEquals(planPosts(afterBreak, new Set(), "2027-01-06 00:01", 5), [["b"]]);
  // una gara annullata non conta come "ultima gara"
  const cancelled: Race[] = [...races.slice(0, 3), { id: "x", starts_on: "2026-12-09", status: "cancelled" }, races[4]];
  assertEquals(publishAt(cancelled, "2026-12-14", 5), "2026-12-08 00:01");
});

Deno.test("menzione dei ruoli di categoria solo per le gare aperte", () => {
  const R1 = "123456789012345678", R2 = "223456789012345678";
  const m = buildWeekMessage([{ ev: f1, queue: [], closed: false }, { ev: f2, queue: [], closed: false }], {}, { F1: R1, F2: R2 });
  assertEquals(m.content.startsWith(`<@&${R1}> <@&${R2}> `), true);
  assertEquals(m.allowed_mentions, { parse: [], roles: [R1, R2] });
  const one = buildWeekMessage([{ ev: f1, queue: [], closed: true }, { ev: f2, queue: [], closed: false }], {}, { F1: R1, F2: R2 });
  assertEquals(one.allowed_mentions, { parse: [], roles: [R2] });
  const closed = buildWeekMessage([{ ev: f1, queue: [], closed: true }], {}, { F1: R1 });
  assertEquals(closed.allowed_mentions, { parse: [] });
  assertEquals(closed.content.includes("<@&"), false);
  const bad = buildWeekMessage([{ ev: f1, queue: [], closed: false }], {}, { F1: "@everyone" });
  assertEquals(bad.allowed_mentions, { parse: [] });
});
