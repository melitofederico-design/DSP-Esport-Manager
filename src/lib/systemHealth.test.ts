import { describe, expect, it } from "vitest";
import { applyAcks, cronEveryMinutes, evaluate, summary, type Health } from "./systemHealth";

const NOW = new Date("2026-12-02T12:00:00Z").getTime();
const m = (min: number) => new Date(NOW - min * 60_000).toISOString();
const base = (): Health => ({
  checked_at: m(0),
  jobs: [{ name: "dsp-twitch", schedule: "*/2 * * * *", active: true, last_run: m(1), last_status: "succeeded", last_message: null, last_ok: m(1), runs_24h: 720, failed_24h: 0 }],
  http: { total_24h: 100, ok_24h: 100, errors_24h: 0, errors_1h: 0, total_1h: 30, last_error: null },
  twitch: { checked_at: m(1), last_error: null, is_live: false, channel_set: true },
  segnalazioni: { auto: true, last_at: m(5), last_result: "10 risposte lette, 0 nuove segnalazioni" },
  lmu: { auto: true, last_at: m(60 * 7), last_result: "4 eventi letti, 0 nuovi" },
  ai: { answers_7d: 3, suggestions_7d: 1, reserve_7d: 0, last_at: m(60) },
  discord: { channels: 2, posts_7d: 4, failed_7d: 0, last3_failed: false, last_error: null, last_error_at: null },
  release: { version: "0.40.0", published: true, published_at: m(60), created_at: m(80), android: true },
  space: { db_bytes: 25 * 1024 * 1024, files_bytes: 180 * 1024 * 1024, files_count: 8 },
  quality: { warnings: 0 },
  requests: { pending: 0, oldest_at: null },
});
const lv = (h: Health, key: string) => evaluate(h, NOW).find((i) => i.key === key)!.level;

describe("salute del sistema", () => {
  it("intervalli delle attività DSP", () => {
    expect(cronEveryMinutes("*/2 * * * *")).toBe(2);
    expect(cronEveryMinutes("*/10 * * * *")).toBe(10);
    expect(cronEveryMinutes("7 */3 * * *")).toBe(180);
    expect(cronEveryMinutes("17 5 * * *")).toBe(1440);
  });

  it("tutto verde", () => {
    const items = evaluate(base(), NOW);
    expect(items.every((i) => i.level === "ok")).toBe(true);
    expect(summary(items).text).toBe("Tutto funziona");
  });

  it("attività: spenta, ferma, con errori", () => {
    const h = base(); h.jobs[0].active = false;
    expect(lv(h, "job:dsp-twitch")).toBe("bad");
    const f = base(); f.jobs[0].last_ok = m(20);           // ogni 2 min: rossa dopo 15 min (minimo)
    expect(lv(f, "job:dsp-twitch")).toBe("bad");
    const w = base(); w.jobs[0].failed_24h = 2;
    expect(lv(w, "job:dsp-twitch")).toBe("warn");
    const daily = base(); daily.jobs[0] = { ...daily.jobs[0], name: "dsp-lmu", schedule: "17 5 * * *", last_ok: m(60 * 30), last_run: m(60 * 30) };
    expect(lv(daily, "job:dsp-lmu")).toBe("ok");             // giornaliera: 30 ore fa va bene (rossa dopo 3 giorni)
    const fresh = base(); fresh.jobs[0] = { ...fresh.jobs[0], name: "dsp-assenze-discord-mezzanotte", schedule: "1 22,23 * * *", last_run: null, last_status: null, last_ok: null, runs_24h: 0 };
    expect(lv(fresh, "job:dsp-assenze-discord-mezzanotte")).toBe("ok");   // nuova, mai partita: non è un guasto
    const never = base(); never.jobs[0] = { ...never.jobs[0], last_run: m(5), last_status: "failed", last_ok: null };
    expect(lv(never, "job:dsp-twitch")).toBe("bad");          // partita ma mai riuscita: guasto
  });

  it("frequenza delle attività", () => {
    expect(cronEveryMinutes("1 22,23 * * *")).toBe(24 * 60);
    expect(cronEveryMinutes("3-59/10 * * * *")).toBe(10);
    expect(cronEveryMinutes("*/2 * * * *")).toBe(2);
  });

  it("chiamate: tutte fallite nell'ultima ora = rosso, qualcuna = giallo", () => {
    const h = base(); h.http = { ...h.http!, errors_1h: 30, errors_24h: 30, last_error: { at: m(2), status: 500, message: "boom" } };
    expect(lv(h, "http")).toBe("bad");
    const w = base(); w.http = { ...w.http!, errors_24h: 1, last_error: { at: m(300), status: 503, message: null } };
    expect(lv(w, "http")).toBe("warn");
  });

  it("sincronizzazioni ferme o con errori", () => {
    const t = base(); t.twitch!.checked_at = m(45); expect(lv(t, "twitch")).toBe("bad");
    const t2 = base(); t2.twitch!.last_error = "401 token"; expect(lv(t2, "twitch")).toBe("warn");
    const s = base(); s.segnalazioni!.last_at = m(90); expect(lv(s, "segnalazioni")).toBe("bad");
    const s2 = base(); s2.segnalazioni!.last_result = "Errore Google OAuth"; expect(lv(s2, "segnalazioni")).toBe("warn");
    const l = base(); l.lmu!.last_at = m(60 * 50); expect(lv(l, "lmu")).toBe("bad");
    const l2 = base(); l2.lmu!.last_at = m(60 * 30); expect(lv(l2, "lmu")).toBe("warn");
    const off = base(); off.segnalazioni!.auto = false; expect(lv(off, "segnalazioni")).toBe("off");
  });

  it("IA, Discord, aggiornamenti, spazio, qualità, richieste", () => {
    const a = base(); a.ai.reserve_7d = 1; expect(lv(a, "ai")).toBe("warn");
    const d = base(); d.discord.last3_failed = true; expect(lv(d, "discord")).toBe("bad");
    const d2 = base(); d2.discord.failed_7d = 1; expect(lv(d2, "discord")).toBe("warn");
    const r = base(); r.release = { ...r.release!, published: false, created_at: m(90) }; expect(lv(r, "release")).toBe("bad");
    const r2 = base(); r2.release = { ...r2.release!, published: false, created_at: m(20) }; expect(lv(r2, "release")).toBe("warn");
    const r3 = base(); r3.release!.android = false; expect(lv(r3, "release")).toBe("warn");
    const sp = base(); sp.space.files_bytes = 950 * 1024 * 1024; expect(lv(sp, "space")).toBe("bad");
    const sp2 = base(); sp2.space.files_bytes = 800 * 1024 * 1024; expect(lv(sp2, "space")).toBe("warn");
    const q = base(); q.quality.warnings = 5; expect(lv(q, "quality")).toBe("warn");
    const p = base(); p.requests = { pending: 2, oldest_at: m(60 * 24 * 4) }; expect(lv(p, "requests")).toBe("warn");
    const p2 = base(); p2.requests = { pending: 1, oldest_at: m(60) }; expect(lv(p2, "requests")).toBe("ok");
  });

  it("chiamate: si dice il periodo vero (pg_net conserva poche ore)", () => {
    const h = base(); h.http = { ...h.http!, since: m(60 * 6) };
    expect(evaluate(h, NOW).find((i) => i.key === "http")!.text).toBe("100 chiamate nelle ultime 6 ore, tutte riuscite.");
    const g = base(); g.http = { ...g.http!, since: m(60 * 30) };
    expect(evaluate(g, NOW).find((i) => i.key === "http")!.text).toContain("nelle ultime 24 ore");
  });

  it("IA: errori dal registro eventi", () => {
    const w = base(); w.ai = { ...w.ai, errors_7d: 1, last_error_at: m(60 * 30), last_error: "timeout" };   // vecchio errore, poi risposte
    expect(lv(w, "ai")).toBe("warn");
    const b = base(); b.ai = { ...b.ai, last_at: m(120), errors_7d: 2, last_error_at: m(10), last_error: "Groq 429; Gemini 503" };
    expect(lv(b, "ai")).toBe("bad");                                                                   // l'ultima richiesta è fallita
    const ok = base(); ok.ai = { ...ok.ai, errors_7d: 0 };
    expect(lv(ok, "ai")).toBe("ok");
  });

  it("risultati di gara mancanti o non convalidati", () => {
    const ok = base(); ok.results = [];
    expect(lv(ok, "results")).toBe("ok");
    const w = base(); w.results = [{ event_id: "e1", title: "Abu Dhabi", round: 9, category: "F1", starts_on: "2026-12-01", missing: false, provisional: true }];
    expect(lv(w, "results")).toBe("warn");                                   // gara di ieri: c'è ancora tempo
    expect(evaluate(w, NOW).find((i) => i.key === "results")!.text).toContain("da convalidare: F1 R9 Abu Dhabi");
    const b = base(); b.results = [{ event_id: "e2", title: "Baku", round: 7, category: "F2", starts_on: "2026-11-25", missing: true, provisional: false }];
    expect(lv(b, "results")).toBe("bad");                                    // una settimana fa e ancora senza risultato
    expect(evaluate(base(), NOW).some((i) => i.key === "results")).toBe(false); // database non ancora aggiornato: nessuna voce
  });

  it("puntualità dei giudici", () => {
    const ok = base(); ok.verdicts = { open: 2, late: 0, late_7d: 0, oldest_due: null };
    expect(lv(ok, "verdicts")).toBe("ok");
    const w = base(); w.verdicts = { open: 3, late: 1, late_7d: 0, oldest_due: m(60 * 30) };
    expect(lv(w, "verdicts")).toBe("warn");
    const b = base(); b.verdicts = { open: 9, late: 8, late_7d: 5, oldest_due: m(60 * 24 * 20) };
    expect(lv(b, "verdicts")).toBe("bad");
    expect(evaluate(b, NOW).find((i) => i.key === "verdicts")!.text).toContain("8 segnalazioni sono ancora da decidere oltre la scadenza (5 da più di 7 giorni)");
  });

  it("riepilogo", () => {
    const h = base(); h.quality.warnings = 3; h.discord.last3_failed = true;
    const s = summary(evaluate(h, NOW));
    expect(s).toMatchObject({ bad: 1, warn: 1, level: "bad", text: "2 cose da controllare" });
  });
});

describe("voci rese verdi a mano", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const items = [
    { key: "verdicts", title: "Responsi dei giudici", level: "bad" as const, text: "x" },
    { key: "results", title: "Risultati di gara", level: "bad" as const, text: "y" },
    { key: "http", title: "Chiamate", level: "warn" as const, text: "z" },
  ];
  const ack = (key: string, level: "warn" | "bad", until: string) => ({ key, level, until, note: "decise su Discord", acked_name: "Admin", acked_at: "2026-12-07T10:00:00Z" });
  it("una voce segnata verde resta verde fino alla scadenza", () => {
    const out = applyAcks(items, [ack("verdicts", "bad", "2026-12-15T10:00:00Z")], now);
    expect(out[0].level).toBe("ok");
    expect(out[0].manual).toMatchObject({ from: "bad", by: "Admin", worse: false });
    expect(summary(out).bad).toBe(1);
  });
  it("dopo la scadenza torna del suo colore", () => {
    const out = applyAcks(items, [ack("verdicts", "bad", "2026-12-08T11:59:00Z")], now);
    expect(out[0].level).toBe("bad");
    expect(out[0].manual).toBeUndefined();
  });
  it("se peggiora (da gialla a rossa) torna rossa con l'avviso", () => {
    const out = applyAcks(items, [ack("results", "warn", "2026-12-15T10:00:00Z"), ack("http", "warn", "2026-12-15T10:00:00Z")], now);
    expect(out[1].level).toBe("bad");
    expect(out[1].manual?.worse).toBe(true);
    expect(out[2].level).toBe("ok");
  });
});
