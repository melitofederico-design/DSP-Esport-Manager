import { en, ingressoCopy, lmuCopy, toEnglish } from "./en.ts";
import { conferma, PASSO1, testoBenvenuto } from "./guida.ts";
import { eaModal } from "./ingresso.ts";
import { clic, isLmu, type LmuEvent, messaggioEvento, orari, specchietto, type Week } from "./lmu.ts";
import { buildWeekEnglish, buildWeekMessage, GP_ID, type QueueRow } from "./logic.ts";
const ok = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const eq = (a: unknown, b: unknown) => ok(JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
// parole italiane che non devono restare nella versione inglese
const IT = /(?<![\w-])(gar[ae]|dell[aeo']|sono|con|per|più|classi|classe|orari|or[ae]|ogni|dall[ae]|scegli|tu[ao]|hai|sei|non|gli|lo|il|di|da|un[ao]?|questa|settimana|assen\w+|sostitu\w+|nessun\w*|riserva|scuderia|piattaforma|richiesta|grazie|fatto|fonte|sito|circuito|annulla|forse|passo|staff conferma|gennaio|febbraio|dicembre|lun|mer|gio|ven|sab|dom)(?![\w-])/i;
const testi = (v: any, k = ""): string[] => typeof v === "string" ? (["content", "title", "description", "label", "placeholder", "text"].includes(k) ? [v] : []) : v && typeof v === "object" ? Object.entries(v).flatMap(([kk, x]) => testi(x, Array.isArray(v) ? k : kk)) : [];
const pulito = (v: unknown) => { for (const t of testi(v)) { const m = IT.exec(t); ok(!m, `italiano rimasto ("${m?.[0]}"): ${t}`); } };
const ID = "11111111-1111-4111-8111-111111111111", ID2 = "22222222-2222-4222-8222-222222222222";
const row = (p: Partial<QueueRow>): QueueRow => ({ kind: "absent", pos: 1, driver_id: "d", nickname: "X", team_name: null, role: "official", at: "2027-02-02T17:42:00Z", in_time: true, paired_driver_id: null, paired_nickname: null, ...p });
const f1 = { id: ID, title: "Bahrain", round_number: 1, starts_on: "2027-02-08", start_time: "22:15:00", code: "F1", circuit: "Sakhir", sprint: true }, f2 = { ...f1, id: ID2, starts_on: "2027-02-10", code: "F2", sprint: false };
const items = [{ ev: f1, queue: [row({ nickname: "Zeta", team_name: "Haas", paired_nickname: "Alfa" }), row({ pos: 2, nickname: "Due", in_time: false }), row({ kind: "offer", nickname: "Alfa", role: "wild_card", paired_nickname: "Zeta" }), row({ kind: "offer", pos: 2, nickname: "Beta", role: "substitute" })], closed: false }, { ev: f2, queue: [], closed: false }];

Deno.test("indisponibilità: grafica nuova, con bandiera, Sprint, circuito e pulsante English", () => {
  const m = buildWeekMessage(items, {}, { F1: "123456789012345678" });
  eq(m.embeds.map((e) => e.title), ["📅 Settimana 8 – 14 febbraio", "🏎️ F1 · ROUND 1 · 🇧🇭 BAHRAIN · ⚡ SPRINT", "🏎️ F2 · ROUND 1 · 🇧🇭 BAHRAIN"]);
  ok(m.embeds[1].description.startsWith("📍 Sakhir\n🗓️ **Lun 8 febbraio** · `22:15`\n⏰"), m.embeds[1].description);
  ok(m.embeds[1].thumbnail!.url.endsWith("sakhir-rosso.png") && m.embeds[2].thumbnail!.url.endsWith("sakhir-blu.png"), "immagini");
  eq([m.content, m.components.length, m.components[2].components[0].custom_id], ["<@&123456789012345678> si torna in pista! 🏁", 3, "dsp:en"]);
});
Deno.test("indisponibilità in inglese: tutto tradotto, nessun tag, pulsanti che restano in inglese", () => {
  const m = buildWeekEnglish(items); pulito(m);
  eq(m.embeds[1].description, "📍 Sakhir\n🗓️ **Mon 8 February** · `22:15`\n⏰ Report your absence by `20:00` on race day\n\n🔴 **ABSENT (2)**\n1. **Zeta** · Haas\n↳ Tue 2, 18:42 · ✅ replaced by **Alfa**\n2. **Due**\n↳ Tue 2, 18:42 · ⚠️ unexcused (after 20:00) · 🔎 needs a sub\n\n🟢 **READY TO SUB (2)**\n1. **Alfa** · wild card\n↳ Tue 2, 18:42 · racing for **Zeta**\n2. **Beta** · sub\n↳ Tue 2, 18:42 · 🪑 on standby");
  eq(m.components.flatMap((r: any) => r.components.map((c: any) => [c.label, c.custom_id])), [["F1 · I can't race", `dsp:abs:${ID}:en`], ["F1 · I can sub", `dsp:off:${ID}:en`], ["F1 · Cancel", `dsp:out:${ID}:en`], ["F2 · I can't race", `dsp:abs:${ID2}:en`], ["F2 · I can sub", `dsp:off:${ID2}:en`], ["F2 · Cancel", `dsp:out:${ID2}:en`]]);
  eq(m.allowed_mentions, { parse: [] });
  ok(buildWeekEnglish(items, { intro: "Testo italiano dello staff", intro_en: "Staff text" }).embeds[0].description === "Staff text", "testo inglese dello staff");
  ok(!JSON.stringify(buildWeekEnglish(items, { intro: "Testo italiano dello staff" })).includes("Testo italiano"), "senza testo inglese vale quello standard");
  pulito(buildWeekEnglish([{ ...items[0], closed: true }, items[1]]));
});
const W: Week = { weekStart: "2026-12-29", dailyRotation: { beginner: ["a", "b"] }, series: [
  { id: "a", kind: "daily", tier: "beginner", name: "LMGT3 Fixed", trackName: "Monza", classes: ["LMGT3"], raceMinutes: 20, startEveryMinutes: 30 }, { id: "b", kind: "daily", tier: "beginner", name: "LMP3 Fixed", classes: ["LMP3"], raceMinutes: 20, startEveryMinutes: 30 },
  { id: "w", kind: "weekly", name: "New Years", trackName: "Le Mans", classes: ["LMH"], classesRaw: "All", raceMinutes: 90, schedule: { days: ["Fri", "Mon"], timesUtc: Array.from({ length: 12 }, (_, i) => `${i * 2 + 1}:00`) } },
  { id: "s", kind: "special", name: "8 Hours at the Brickyard", trackName: "Indianapolis", classes: ["LMH", "LMGT3"], raceMinutes: 450, schedule: { days: ["Sat", "Sun"], timesUtc: ["01:00", "12:00"] } }] };
const EV: LmuEvent = { id: ID, name: "8 Hours at the Brickyard", track: "Indianapolis", duration_hours: 8, week_start: "2026-12-29", classes: ["Hypercar", "LMGT3"], slots: ["Sab 02:00", "Dom 13:00"], status: "scheduled" };
Deno.test("LMU: specchietto ed evento in inglese, copiati dal messaggio pubblicato", () => {
  const s = lmuCopy(specchietto(W, "77")); pulito(s);
  const t = JSON.stringify(s); ok(!t.includes("<@&"), "tag"); eq(s.components, []);
  for (const x of ["This week: one special event, one race of the week and 2 always-open races.", "29 December – 4 January", "**Fri 1 and Mon 4 January**", "every 2 hours, from `02:00` to `00:00` (following night)", "7.5 hours", "Each race restarts about every hour", "Circuit to be announced", "All classes", "All times are Italian time"]) ok(t.includes(x), `manca ${x}: ${t}`);
  const e = lmuCopy(messaggioEvento(EV, [{ name: "Tizio", status: "yes", classes: [], slots: [] }])); pulito(e);
  eq(e.components[0].components.map((c: any) => [c.label, c.custom_id]), [["I'm in", `lmu:p:yes:${ID}:en`], ["Maybe", `lmu:p:maybe:${ID}:en`], ["No", `lmu:p:no:${ID}:en`]]);
  ok(e.embeds[0].description.includes("✅ **I'm in (1)**: Tizio"), e.embeds[0].description);
  ok(isLmu(`lmu:p:yes:${ID}`), "id"); pulito({ content: orari("2026-12-29", W.series[3]).map(en).join("\n") });
});
Deno.test("LMU: i passi della risposta in inglese, valori invariati", async () => {
  const st = { event: () => Promise.resolve(EV), answer: () => Promise.resolve({ linked: false }) };
  for (const [c, v] of [[`lmu:p:yes:${ID}`, []], [`lmu:c:maybe:${ID}`, ["LMGT3"]], [`lmu:s:yes:3:${ID}`, ["Dom 13:00"]], [`lmu:s:maybe:3:${ID}`, ["Sab 02:00"]], [`lmu:p:no:${ID}`, []]] as [string, string[]][]) pulito(toEnglish((await clic(st, c, v, true)).data));
  const o = toEnglish((await clic(st, `lmu:c:yes:${ID}`, ["LMGT3"], true)).data).components[0].components[0];
  eq([o.custom_id, o.options[0]], [`lmu:s:yes:2:${ID}:en`, { label: "Sat 2 January · 02:00", value: "Sab 02:00" }]);
  eq((await clic(st, `lmu:p:no:${ID}`, [], true)).data.embeds, []);   // la copia inglese lascia il posto alla conferma
  pulito(toEnglish((await clic({ ...st, event: () => Promise.resolve(null) }, `lmu:p:no:${ID}`, [], true)).data));
});
Deno.test("nessuna risposta del bot o del database resta in italiano", async () => {
  const src = (await Deno.readTextFile(new URL("./index.ts", import.meta.url))).split("async function answer(")[1].split("\n}\n")[0];
  const frasi = [...src.matchAll(/(?:reply\(|err = |done = |\? |: )"([A-Z][^"]{8,})"/g)].map((m) => m[1]);
  for (const [f, fino] of [["0054_assenze_discord", "function dsp.discord_link_decide"], ["0074_scuderia_da_discord", ""], ["0075_piattaforma_da_discord", ""]]) {
    const sql = await Deno.readTextFile(new URL(`../../migrations/${f}.sql`, import.meta.url));
    frasi.push(...[...(fino ? sql.split(fino)[0] : sql).matchAll(/return '((?:[^']|'')+)';/g)].map((m) => m[1].replaceAll("''", "'")));
  }
  ok(frasi.length > 25, `solo ${frasi.length} frasi trovate`);
  frasi.push("Assenza registrata. Sei 2° tra gli assenti, sostituito da Tizio.", "Sei in elenco per sostituire. Sei 1° tra chi può sostituire, al posto di Tizio.", "Per quale scuderia corri?", "Da quale piattaforma giochi?", "Piattaforma indicata: **PC**. Grazie!", "Scuderia indicata: **Haas**. Grazie!",
    ...["assenza", "disponibilità a sostituire"].map((x) => `Grazie! È la prima volta: lo staff deve confermare che sei **Tizio**. La tua scelta (${x}) resta registrata con l'ora di adesso e comparirà in elenco appena confermata.`),
    ...["la scuderia e la piattaforma", "la scuderia"].map((x) => `\n\n**Indica ${x}** qui sotto: serve allo staff per trovarti il sostituto.`), "\n\n**Indica la piattaforma** qui sotto: serve allo staff per l'anagrafica.");
  for (const t of frasi) pulito({ content: en(t) });
});
Deno.test("immagini dei circuiti F1 presenti", async () => { for (const g of GP_ID) for (const c of ["rosso", "blu"]) await Deno.stat(new URL(`../../../docs/discord/f1/${g}-${c}.png`, import.meta.url)); });

Deno.test("ingresso dei nuovi piloti in inglese: messaggi, conferma e risposte", async () => {
  const ch = [["1", "regole"], ["2", "annunci"], ["3", "chat-generale"]].map(([id, name]) => ({ id, name, type: 0 }));
  const riga = { type: 1, components: [{ type: 2, style: 3, label: "Inserisci il tuo ID EA", custom_id: "dsp:ea" }, { type: 2, style: 2, label: "English", emoji: { name: "🇬🇧" }, custom_id: "dsp:ingen" }] };
  const chiama = ingressoCopy({ content: `👋 Ciao <@77>, benvenuto in DSP! Ti manca **un solo passaggio** per vedere i canali della Formula 1.\n\n${PASSO1}`, components: [riga] });
  eq(chiama.content, "👋 Hi <@77>, welcome to DSP! You're **just one step** away from the Formula 1 channels.\n\n**Step 1 of 2: enter your EA ID**\nIt's the name other players see when you race online. Type it exactly, with capitals, numbers and dashes.\n✅ Marco_46   ❌ Marco Rossi");
  eq(chiama.components, [{ type: 1, components: [{ type: 2, style: 3, label: "Enter your EA ID", custom_id: "dsp:ea:en" }] }]);
  const saluto = ingressoCopy({ content: testoBenvenuto("77", ch), components: [{ type: 1, components: [riga.components[1]] }] });
  eq(saluto.components, []); ok(saluto.content.includes("Read the rules: <#1>\n📢 Follow the announcements: <#2>\n💬 Introduce yourself in <#3>: where are you from"), saluto.content);
  const c = toEnglish(conferma("Marco_46")); eq(c.components[0].components.map((x: any) => [x.label, x.custom_id]), [["Yes, confirm", "dsp:eaok:Marco_46:en"], ["Edit", "dsp:ea:en"]]);
  ok(c.content.includes("**Marco\\_46**. Is that right?"), c.content);
  eq(toEnglish(eaModal.data).custom_id, "dsp:eaid:en");
  const src = await Deno.readTextFile(new URL("./ingresso.ts", import.meta.url));
  const fatti = [...src.split("async function applyEaId")[1].split("\n}\n")[0].matchAll(/text: (["`])(.+?)\1[, ]/g)].map((m) => m[2].replace(/\$\{[^}]*\}(?:, "[^"]*"\)\})?/g, "X"));
  ok(fatti.length >= 6, `solo ${fatti.length} risposte trovate`);
  for (const t of [chiama, saluto, c, toEnglish(eaModal.data), ...fatti.map((x) => ({ content: en(x) })),
    { content: en("Ciao <@77>, ti manca solo l'**ID EA** per vedere i canali della Formula 1. Ci vogliono 10 secondi.") }, { content: en("🎉 **Fatto, Marco! Ora sei Pilota Academy F1.**\nDa dove vuoi iniziare?") }]) {
    pulito(t); ok(!/\b(?:il|tuo|tua|ti|sei|canali|staff\.? ti|premi|avvisa|nome|benvenuto|passaggio|vuoi)\b/i.test(JSON.stringify(t)), JSON.stringify(t));
  }
});
