import type { Row } from "../components/CrudPage";
import { describe, expect, it } from "vitest";
import type { OcrRow } from "./ocr";
import { driverCandidates, fastestLapEligible, fillTeamsFromEntries, footerPicker, lineWarnings, mergeReads, ocrRowsToLines, roleFor, teamCandidates, emptyLine, plausiblePngPoints, type Line } from "./resultImport";

const drivers = [
  { id: "d1", nickname: "CarloOriglia" },
  { id: "d2", nickname: "RickyRDV" },
  { id: "d3", nickname: "MarcoRossi" },
  { id: "d4", nickname: "MarcoRosso" },   // quasi uguale a d3: mai assegnato da solo
];
const aliases = [{ driver_id: "d2", alias: "DSP_RickyRDV" }];
const teams = [
  { id: "t1", name: "Scuderia Ferrari HP", short_name: "Ferrari" },
  { id: "t2", name: "McLaren Mastercard", short_name: "McLaren" },
];
const dc = driverCandidates(drivers, aliases);
const tc = teamCandidates(teams);

const row = (o: Partial<OcrRow>): OcrRow => ({ driver: "", wildCard: false, team: "", grid: "", pit: "", penalty: "", gap: "", points: "", bonus: "", ...o });

describe("fillTeamsFromEntries (scuderia dalla iscrizione)", () => {
  const L = (driver_id: string, team_id = "") => ({ ...emptyLine(), driver_id, team_id });
  const entries = [{ driver_id: "a", team_id: "t1", status: "active" }, { driver_id: "b", team_id: "t2", status: "withdrawn" }];
  it("gli iscritti attivi prendono sempre la scuderia dell'iscrizione, gli altri tengono quella letta", () => {
    const r = fillTeamsFromEntries([L("a"), L("a", "tX"), L("a", "t1"), L("b", "tY"), L("c", "tZ"), L("")], entries);
    expect(r.lines.map((l) => l.team_id)).toEqual(["t1", "t1", "t1", "tY", "tZ", ""]);
    expect(r.filled).toBe(2);
  });
});

describe("candidati", () => {
  it("piloti: nickname e alias puntano allo stesso pilota", () => {
    expect(dc.filter((c) => c.value === "d2").map((c) => c.text)).toEqual(["RickyRDV", "DSP_RickyRDV"]);
  });
  it("team: nome completo e nome breve", () => {
    expect(tc).toHaveLength(4);
  });
});

describe("ocrRowsToLines", () => {
  it("assegna i piloti riconosciuti con sicurezza, anche tramite alias e con errori dell'OCR", () => {
    const { lines } = ocrRowsToLines([
      row({ driver: "CARL0ORIGLIA", team: "Ferrari", gap: "45:33,511" }),
      row({ driver: "DSP_RICKYRDV", team: "McLaren Mastercard", gap: "+6,348" }),
    ], dc, tc);
    expect(lines.map((l) => [l.driver_id, l.team_id, l.read])).toEqual([["d1", "t1", undefined], ["d2", "t2", undefined]]);
  });

  it("se due piloti sono troppo simili non sceglie e lascia il nome letto", () => {
    const { lines } = ocrRowsToLines([row({ driver: "MarcoRoss", gap: "45:00,000" })], dc, tc);
    expect(lines[0].driver_id).toBe("");
    expect(lines[0].read).toBe("MarcoRoss");
  });

  it("un nome sconosciuto resta da scegliere a mano", () => {
    const { lines } = ocrRowsToLines([row({ driver: "Sconosciuto99", gap: "+1 Lap" })], dc, tc);
    expect(lines[0]).toMatchObject({ driver_id: "", read: "Sconosciuto99" });
  });

  it("salta i sedili vacanti e le righe DNP senza un pilota riconoscibile", () => {
    const { lines, skipped } = ocrRowsToLines([
      row({ driver: "CarloOriglia", gap: "45:33,511" }),
      row({ driver: "-", gap: "DNP" }),
      row({ driver: "", gap: "" }),
      row({ driver: "xq", gap: "DNP" }),
      row({ driver: "RickyRDV", gap: "DNP" }),   // DNP ma pilota riconosciuto: si tiene
    ], dc, tc);
    expect(lines.map((l) => l.driver_id)).toEqual(["d1", "d2"]);
    expect(skipped).toEqual(["riga 4"]);
  });

  it("non riporta i punti del PNG (li calcola il regolamento)", () => {
    const { lines } = ocrRowsToLines([
      row({ driver: "CarloOriglia", gap: "45:33,511", points: "25", bonus: "+1" }),
      row({ driver: "RickyRDV", gap: "+2,000", points: "18" }),
      row({ driver: "MarcoRossi", gap: "+3,000", points: "x" }),
      row({ driver: "CarloOriglia", gap: "DNF", points: "" }),
    ], dc, tc);
    expect(lines.map((l) => l.png_points)).toEqual(["", "", "", ""]);
  });

  it("riporta wild card e dati della riga, senza la penalità; team sconosciuto resta vuoto", () => {
    const { lines } = ocrRowsToLines([row({ driver: "RickyRDV", wildCard: true, team: "Squadra Inventata", grid: "3", pit: "1", penalty: "+5s", gap: "45:00,000" })], dc, tc);
    expect(lines[0]).toMatchObject({ role: "wild_card", team_id: "", grid: "3", pits: "1", game_penalty: "", gap_text: "45:00,000" });
  });
});

describe("footerPicker", () => {
  it("cerca pole e giro veloce solo tra i piloti della gara", () => {
    const lines: Line[] = [{ ...emptyLine(), driver_id: "d1" }, { ...emptyLine(), driver_id: "d2" }];
    const pick = footerPicker(lines, dc);
    expect(pick("CARLO ORIGLIA")).toBe("d1");
    expect(pick("MarcoRossi")).toBe("");   // esiste, ma non ha corso questa gara
    expect(pick(null)).toBe("");
  });
});

describe("lineWarnings", () => {
  const entries = [
    { driver_id: "d1", team_id: "t1" },
    { driver_id: "d2", team_id: "t2" },
  ];
  const name = (id: unknown) => drivers.find((d) => d.id === id)?.nickname ?? "?";
  const L = (o: Partial<Line>): Line => ({ ...emptyLine(), ...o });

  it("segnala il distacco mancante (mai la penalità al suo posto)", () => {
    expect(lineWarnings([L({ driver_id: "d1", team_id: "t1", gap_text: "45:33,511" }), L({ driver_id: "d2", team_id: "t2", game_penalty: "+3 Sec" })], entries, name))
      .toEqual(["Riga 2: manca il distacco (tempo in secondi, oppure DNF / DNP / DSQ)."]);
  });
  it("nessun avviso per righe corrette", () => {
    expect(lineWarnings([L({ driver_id: "d1", team_id: "t1", gap_text: "45:33,511" }), L({ driver_id: "d2", team_id: "t2", gap_text: "+1,000" })], entries, name)).toEqual([]);
  });
  it("segnala pilota mancante o non riconosciuto", () => {
    expect(lineWarnings([L({}), L({ read: "Boh" })], entries, name)).toEqual([
      "Riga 1: manca il pilota.",
      "Riga 2: \"Boh\" non riconosciuto, sceglilo dall'elenco o crealo.",
    ]);
  });
  it("segnala doppioni, distacchi illeggibili, non iscritti e team diverso", () => {
    const w = lineWarnings([
      L({ driver_id: "d1", team_id: "t2", gap_text: "45:33,511" }),
      L({ driver_id: "d1", gap_text: "???" }),
      L({ driver_id: "d3", gap_text: "DNF" }),
      L({ driver_id: "d4", role: "substitute", gap_text: "DNP" }),
    ], entries, name);
    expect(w).toEqual([
      "CarloOriglia corre con un team diverso dal suo: controlla il titolo.",
      "CarloOriglia compare due volte.",
      "Riga 2: distacco \"???\" non riconosciuto.",
      "MarcoRossi non è iscritto in questa categoria: è un sostituto o una wild card?",
    ]);
  });
});

describe("mergeReads (uno o due PNG della schermata del gioco)", () => {
  type R = import("./ocr").OcrResult;
  const g = (pos: number, driver: string, extra: Partial<OcrRow> = {}): OcrRow => row({ pos, driver, gap: pos === 1 ? "48:49,319" : `+${pos},000`, best: "1:44,000", ...extra });
  const read = (rows: OcrRow[], over: Partial<R> = {}): R => ({ format: "game", kind: "race", series: "F1", rows, pole: null, fastestLap: null, driverOfTheRace: null, ...over });
  const first = read([1, 2, 3, 4, 5, 6].map((p) => g(p, `P${p}`, p === 1 ? { grid: "3" } : p === 4 ? { grid: "1" } : {})));
  const second = read([4, 5, 6, 7, 8].map((p) => g(p, `P${p}`, p === 7 ? { fastest: true, best: "1:42,870" } : p === 4 ? { grid: "1" } : {})));

  it("unisce due PNG che si sovrappongono, senza doppioni", () => {
    const m = mergeReads([first, second]);
    expect(m.rows.map((r) => r.pos)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(m.notes).toEqual([]);
    expect(m.kind).toBe("race");
  });
  it("l'ordine dei PNG non conta", () => {
    expect(mergeReads([second, first]).rows.map((r) => r.driver)).toEqual(mergeReads([first, second]).rows.map((r) => r.driver));
  });
  it("giro veloce dal tempo in viola e pole da chi partiva 1°", () => {
    const m = mergeReads([first, second]);
    expect(m.fastestLap).toEqual({ name: "P7", time: "1:42,870" });
    expect(m.pole).toEqual({ name: "P4", time: "" });
  });
  it("stesso PNG caricato due volte: avviso", () => {
    const m = mergeReads([first, first]);
    expect(m.rows).toHaveLength(6);
    expect(m.notes[0]).toMatch(/non aggiunge nulla/);
  });
  it("penalità al posto del distacco: il distacco si prende dall'altro PNG e non si somma la penalità", () => {
    const a = read([g(1, "P1"), g(2, "P2", { gap: "", penalty: "+13 Sec" }), g(3, "P3", { gap: "", penalty: "+3 Sec" })]);
    const b = read([g(2, "P2", { gap: "+17,091" }), g(3, "P3", { gap: "", penalty: "+3 Sec" })]);
    const m = mergeReads([a, b]);
    expect(m.rows[1]).toMatchObject({ gap: "+17,091", penalty: "+13 Sec" });
    expect(m.rows[2]).toMatchObject({ gap: "", penalty: "+3 Sec" });
    expect(m.notes).toEqual([expect.stringMatching(/^Posizione 3: nel PNG al posto del distacco c'è la penalità/)]);
  });
  it("uno screenshot della stessa schermata qualche secondo dopo completa i distacchi (nessun avviso di doppione)", () => {
    const a = read([g(1, "P1"), g(2, "P2", { gap: "", penalty: "+3 Sec" })]);
    const later = read([g(1, "P1"), g(2, "P2", { gap: "+6,000" })]);
    const m = mergeReads([a, later]);
    expect(m.rows[1]).toMatchObject({ gap: "+6,000", penalty: "+3 Sec" });
    expect(m.notes).toEqual([]);
  });
  it("lo stesso dato letto in modo diverso nei due PNG: avviso", () => {
    const m = mergeReads([read([g(1, "P1"), g(2, "P2", { gap: "+6,000" })]), read([g(2, "P2", { gap: "+8,000" })])]);
    expect(m.notes[0]).toMatch(/Posizione 2: distacco "\+6,000" in un PNG e "\+8,000"/);
  });
  it("si tiene il giro migliore e la griglia leggibili, da qualunque PNG", () => {
    const m = mergeReads([read([g(1, "P1", { best: "1:4", grid: "" })]), read([g(1, "P1", { best: "1:41,179", grid: "1" })])]);
    expect(m.rows[0]).toMatchObject({ best: "1:41,179", grid: "1" });
  });
  it("posizioni mancanti: righe vuote al loro posto e avviso", () => {
    const m = mergeReads([second]);
    expect(m.rows.map((r) => r.pos)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(m.rows.slice(0, 3).every((r) => r.missing)).toBe(true);
    expect(m.notes[0]).toMatch(/Mancano le posizioni 1, 2, 3/);
  });
  it("stessa posizione con piloti diversi nei due PNG: avviso", () => {
    const other = read([g(5, "Qualcunaltro"), g(6, "P6")]);
    expect(mergeReads([first, other]).notes[0]).toMatch(/Posizione 5/);
  });
  it("secondo PNG con righe sfasate: si tengono i piloti del primo, solo un'informazione", () => {
    const names = ["Aquila", "Bisonte", "Castoro", "Delfino", "Ermellino", "Falco", "Gazzella", "Istrice"];
    const a = read(names.slice(0, 6).map((n, i) => g(i + 1, n)));
    // il secondo PNG ripete 4-6 ma letto sfasato di una riga (e con 7-8 nuove)
    const b = read([g(4, "Ermellino"), g(5, "Delfino", { gap: "+99,000" }), g(6, "Falco"), g(7, "Gazzella"), g(8, "Istrice")]);
    const m = mergeReads([a, b]);
    expect(m.rows.map((r) => r.driver)).toEqual(names);
    expect(m.rows[4].gap).toBe("+5,000");
    expect(m.notes.filter((n) => /Posizione|distacco/.test(n))).toEqual([]);
    expect(m.info?.[0]).toMatch(/PNG n\. 2 ripete le posizioni 4, 5 ma con le righe sfasate/);
  });
  it("Gara e Sprint mescolate, o categorie diverse: avviso", () => {
    expect(mergeReads([first, read(second.rows, { kind: "sprint" })]).notes[0]).toMatch(/Gara, l'altro una Sprint/);
    expect(mergeReads([first, read(second.rows, { series: "F2" })]).notes[0]).toMatch(/categorie diverse/);
  });
  it("due piloti partiti 1° (griglia letta male): pole da scegliere a mano", () => {
    const m = mergeReads([read([g(1, "A", { grid: "1" }), g(2, "B", { grid: "1" })])]);
    expect(m.pole).toBeNull();
    expect(m.notes[0]).toMatch(/pole a mano/);
  });
  it("vecchio PNG DSP (senza posizioni): righe come sono", () => {
    const m = mergeReads([read([row({ driver: "A" }), row({ driver: "B" })], { format: "dsp", pole: { name: "A", time: "1:30,000" } })]);
    expect(m.rows.map((r) => r.driver)).toEqual(["A", "B"]);
    expect(m.pole?.name).toBe("A");
  });
});

describe("ocrRowsToLines con la schermata del gioco", () => {
  it("righe mancanti e nomi illeggibili restano al loro posto (l'ordine d'arrivo non si sposta)", () => {
    const rows: OcrRow[] = [
      row({ pos: 1, missing: true }),
      row({ pos: 2, driver: "", gap: "+3,000", grid: "4" }),
      row({ pos: 3, driver: "RickyRDV", gap: "DNP" }),
      row({ pos: 4, driver: "xq", gap: "DNP" }),
    ];
    const { lines, skipped } = ocrRowsToLines(rows, dc, tc);
    expect(lines).toHaveLength(4);
    expect(lines[0].driver_id).toBe("");
    expect(lines[1]).toMatchObject({ driver_id: "", gap_text: "+3,000", grid: "4" });
    expect(lines[2].driver_id).toBe("d2");
    expect(skipped).toEqual([]);
  });
  it("wild card dalle iscrizioni", () => {
    const { lines } = ocrRowsToLines([row({ pos: 1, driver: "RickyRDV", gap: "45:00,000" })], dc, tc, (id) => (id === "d2" ? "wild_card" : "official"));
    expect(lines[0].role).toBe("wild_card");
  });
});

describe("roleFor (ruolo riconosciuto dalle iscrizioni della stagione)", () => {
  const season = [
    { driver_id: "d1", category_id: "F1", role: "official", status: "active" },
    { driver_id: "d2", category_id: "F1", role: "wild_card", status: "active" },
    { driver_id: "d3", category_id: "F2", role: "official", status: "active" },
    { driver_id: "d4", category_id: "F1", role: "official", status: "withdrawn" },
    { driver_id: "d4", category_id: "F2", role: "official", status: "active" },
  ];
  const code = (id: string) => id;
  it("iscritto a questa categoria: ufficiale o wild card", () => {
    expect(roleFor("d1", "F1", season, code)).toEqual({ role: "official" });
    expect(roleFor("d2", "F1", season, code)).toEqual({ role: "wild_card" });
  });
  it("iscritto a un'altra categoria: sostituto, con la categoria di provenienza", () => {
    expect(roleFor("d3", "F1", season, code)).toEqual({ role: "substitute", from: "F2" });
  });
  it("un'iscrizione ritirata non conta", () => {
    expect(roleFor("d4", "F1", season, code)).toEqual({ role: "substitute", from: "F2" });
  });
  it("non iscritto a nessuna categoria: sostituto da controllare", () => {
    expect(roleFor("d9", "F1", season, code)).toEqual({ role: "substitute", unregistered: true });
  });
  it("lo stesso pilota in F2 è ufficiale e in F1 sostituto", () => {
    expect(roleFor("d3", "F2", season, code).role).toBe("official");
  });
  it("applicato alle righe lette dal PNG", () => {
    const rows = [row({ pos: 1, driver: "CarloOriglia", gap: "45:00,000" }), row({ pos: 2, driver: "RickyRDV", gap: "+1,000" })];
    const as = (e: Row[]) => ocrRowsToLines(rows, dc, tc, (id) => roleFor(id, "F1", e, code).role).lines.map((l) => l.role);
    const f1 = { driver_id: "d1", category_id: "F1", role: "official", status: "active" };
    expect(as([f1, { driver_id: "d2", category_id: "F1", role: "wild_card", status: "active" }])).toEqual(["official", "wild_card"]);
    expect(as([f1, { driver_id: "d2", category_id: "F2", role: "official", status: "active" }])).toEqual(["official", "substitute"]);
    expect(as([f1])).toEqual(["official", "substitute"]);
  });
});

describe("mergeReads con la schermata di fine qualifiche", () => {
  type R = import("./ocr").OcrResult;
  const g = (pos: number, driver: string, grid: string): OcrRow => row({ pos, driver, grid, gap: pos === 1 ? "48:49,319" : `+${pos},000`, best: "1:44,000" });
  const race = (over: Partial<R> = {}): R => ({ format: "game", kind: "race", series: "F1", rows: [g(1, "Alfa", "2"), g(2, "Beta", "1")], pole: null, fastestLap: null, driverOfTheRace: null, ...over });
  const quali = (pole: R["pole"], over: Partial<R> = {}): R => ({ format: "game", kind: "qualifying", series: "F1", rows: [], pole, fastestLap: null, driverOfTheRace: null, ...over });

  it("la pole e il suo tempo vengono dalle qualifiche; la schermata non aggiunge righe", () => {
    const m = mergeReads([race(), quali({ name: "Beta", time: "1:41,234" })]);
    expect(m.pole).toEqual({ name: "Beta", time: "1:41,234" });
    expect(m.rows).toHaveLength(2);
    expect(m.kind).toBe("race");
    expect(m.notes).toEqual([]);
  });
  it("se in griglia partiva 1° un altro pilota (penalità), vale la qualifica ma con un avviso", () => {
    const m = mergeReads([race({ rows: [g(1, "Alfa", "1"), g(2, "Beta", "3")] }), quali({ name: "Beta", time: "1:41,234" })]);
    expect(m.pole?.name).toBe("Beta");
    expect(m.notes[0]).toMatch(/In griglia partiva 1° Alfa/);
  });
  it("schermata delle qualifiche senza la 1ª posizione: pole dalla griglia e avviso", () => {
    const m = mergeReads([race(), quali(null)]);
    expect(m.pole?.name).toBe("Beta");
    expect(m.notes[0]).toMatch(/non si legge la 1ª posizione/);
  });
  it("tempo non leggibile o categoria diversa: avvisi", () => {
    expect(mergeReads([race(), quali({ name: "Beta", time: "" })]).notes[0]).toMatch(/Tempo della pole non leggibile/);
    expect(mergeReads([race(), quali({ name: "Beta", time: "1:41,000" }, { series: "F2" })]).notes[0]).toMatch(/altra categoria/);
  });
  it("una qualifica insieme a una Sprint non è segnalata come sessione mescolata", () => {
    expect(mergeReads([race({ kind: "sprint" }), quali({ name: "Beta", time: "1:41,000" })]).notes).toEqual([]);
  });
});

describe("plausiblePngPoints (punti letti nel PNG)", () => {
  it("tiene i punti possibili per la posizione", () => {
    expect(plausiblePngPoints(25, 1, "classified")).toBe(25);
    expect(plausiblePngPoints(26, 1, "classified")).toBe(26);   // con il giro veloce
    expect(plausiblePngPoints(12, 4, "classified")).toBe(12);
    expect(plausiblePngPoints(0, 14, "classified")).toBe(0);
    expect(plausiblePngPoints(8, 1, "classified")).toBe(8);     // sprint: meno punti, sempre dentro il limite
    expect(plausiblePngPoints(27, 1, "classified")).toBe(27);   // vecchio PNG DSP: vittoria + pole + giro veloce
    expect(plausiblePngPoints(1, 14, "classified")).toBe(1);    // vecchio PNG DSP: pole e arrivo fuori dai punti
    expect(plausiblePngPoints(1, 18, "dnf")).toBe(1);           // pole e ritiro
  });
  it("scarta le letture impossibili (R7/R8 F1: '12' per un 14° o un ritirato)", () => {
    expect(plausiblePngPoints(12, 14, "classified")).toBeNull();
    expect(plausiblePngPoints(8, 13, "classified")).toBeNull();
    expect(plausiblePngPoints(12, 16, "dnf")).toBeNull();
    expect(plausiblePngPoints(12, 20, "dsq")).toBeNull();
    expect(plausiblePngPoints(30, 2, "classified")).toBeNull();
    expect(plausiblePngPoints(28, 1, "classified")).toBeNull();
    expect(plausiblePngPoints(null, 3, "classified")).toBeNull();
  });
});

describe("altri nomi imparati dai PNG", () => {
  it("salva solo i nomi letti e scelti a mano, nuovi e non ambigui", async () => {
    const { aliasesToLearn, emptyLine } = await import("./resultImport");
    const drivers = [{ id: "a", nickname: "PilotaRosso" }, { id: "b", nickname: "Blu" }];
    const aliases = [{ id: "x", driver_id: "b", alias: "BluGT" }];
    const L = (driver_id: string, read?: string) => ({ ...emptyLine(), driver_id, read });
    expect(aliasesToLearn([L("a", "P.Rosso_99"), L("b", "blugt"), L("b", "Blu"), L("a"), L("", "Ignoto"), L("a", "p.rosso_99"), L("b", "xy")], drivers, aliases))
      .toEqual([{ driver_id: "a", alias: "P.Rosso_99" }]);
  });
});

describe("mergeReads: controlli incrociati", () => {
  type R = import("./ocr").OcrResult;
  const read = (rows: OcrRow[]): R => ({ format: "game", kind: "race", series: "F1", rows, pole: null, fastestLap: null, driverOfTheRace: null });
  it("preferisce la griglia leggibile e corregge quella impossibile", () => {
    const a = read([row({ pos: 1, driver: "A", grid: "2", gap: "40:00,000" }), row({ pos: 2, driver: "B", grid: "117", gap: "+1,000" })]);
    const b = read([row({ pos: 2, driver: "B", grid: "1", gap: "+1,000" }), row({ pos: 3, driver: "C", grid: "13", gap: "+2,000" })]);
    const m = mergeReads([a, b]);
    expect(m.rows.map((r) => r.grid)).toEqual(["2", "1", "3"]);
    expect(m.notes.some((n) => n.includes("Posizione 3") && n.includes("corretto in 3"))).toBe(true);
  });
  it("segnala i distacchi fuori ordine", () => {
    const m = mergeReads([read([row({ pos: 1, driver: "A", gap: "40:00,000" }), row({ pos: 2, driver: "B", gap: "+19,000" }), row({ pos: 3, driver: "C", gap: "+15,000" }), row({ pos: 4, driver: "D", gap: "+16,000" })])]);
    expect(m.notes.some((n) => n.startsWith("Distacchi non in ordine alle posizioni 2 (+19,000)"))).toBe(true);
  });
});

describe("giro veloce: si segna solo entro i primi N e da classificato, altrimenti né tempo né punto", () => {
  type R = import("./ocr").OcrResult;
  const read = (rows: OcrRow[]): R => ({ format: "game", kind: "race", series: "F2", rows, pole: null, fastestLap: null, driverOfTheRace: null });
  const g = (pos: number, best: string, extra: Partial<OcrRow> = {}): OcrRow => row({ pos, driver: `P${pos}`, gap: pos === 1 ? "40:00,000" : `+${pos},000`, best, ...extra });
  const rows = Array.from({ length: 12 }, (_, i) => g(i + 1, `1:2${i % 10},000`));

  it("regola di base", () => {
    expect(fastestLapEligible(10, "+10,000", 10)).toBe(true);
    expect(fastestLapEligible(11, "+11,000", 10)).toBe(false);
    expect(fastestLapEligible(3, "DNF", 10)).toBe(false);
    expect(fastestLapEligible(15, "+15,000", null)).toBe(true);
  });
  it("giro in viola entro i primi 10: suo, nessun avviso", () => {
    const r = rows.map((x) => (x.pos === 4 ? { ...x, best: "1:19,000", fastest: true } : x));
    const m = mergeReads([read(r)], { fastestTopN: 10 });
    expect(m.fastestLap).toEqual({ name: "P4", time: "1:19,000" });
    expect(m.info).toEqual([]);
  });
  it("giro in viola dall'11° in poi: non si segna (né tempo né punto), non passa a un altro", () => {
    const r = rows.map((x) => (x.pos === 11 ? { ...x, best: "1:19,000", fastest: true } : x.pos === 6 ? { ...x, best: "1:19,500" } : x));
    const m = mergeReads([read(r)], { fastestTopN: 10 });
    expect(m.fastestLap).toBeNull();
    expect(m.info).toEqual(["Giro più veloce di P11 (arrivato 11°): fuori dai primi 10, il giro veloce non si segna (né tempo né punto bonus)."]);
  });
  it("giro in viola di un ritirato: non si segna", () => {
    const r = rows.map((x) => (x.pos === 12 ? { ...x, gap: "DNF", best: "1:19,000", fastest: true } : x));
    const m = mergeReads([read(r)], { fastestTopN: 10 });
    expect(m.fastestLap).toBeNull();
    expect(m.info?.[0]).toMatch(/P12 \(ritirato\)/);
  });
  it("senza il viola (lettura dell'IA): conta il giro migliore più basso di tutta la classifica", () => {
    const r = rows.map((x) => (x.pos === 11 ? { ...x, best: "1:19,000" } : x));
    const m = mergeReads([read(r)], { fastestTopN: 10 });
    expect(m.fastestLap).toBeNull();
    expect(m.info?.[0]).toMatch(/il giro veloce non si segna/);
  });
});
