import { describe, expect, it } from "vitest";
import type { OcrRow } from "./ocr";
import { driverCandidates, footerPicker, lineWarnings, ocrRowsToLines, teamCandidates, emptyLine, type Line } from "./resultImport";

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

  it("somma i punti bonus e ignora i punti non numerici", () => {
    const { lines } = ocrRowsToLines([
      row({ driver: "CarloOriglia", gap: "45:33,511", points: "25", bonus: "+1" }),
      row({ driver: "RickyRDV", gap: "+2,000", points: "18" }),
      row({ driver: "MarcoRossi", gap: "+3,000", points: "x" }),
      row({ driver: "CarloOriglia", gap: "DNF", points: "" }),
    ], dc, tc);
    expect(lines.map((l) => l.png_points)).toEqual(["26", "18", "", ""]);
  });

  it("riporta wild card e dati della riga; team sconosciuto resta vuoto", () => {
    const { lines } = ocrRowsToLines([row({ driver: "RickyRDV", wildCard: true, team: "Squadra Inventata", grid: "3", pit: "1", penalty: "+5s", gap: "45:00,000" })], dc, tc);
    expect(lines[0]).toMatchObject({ role: "wild_card", team_id: "", grid: "3", pits: "1", game_penalty: "+5s", gap_text: "45:00,000" });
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
      L({ driver_id: "d3" }),
      L({ driver_id: "d4", role: "substitute" }),
    ], entries, name);
    expect(w).toEqual([
      "CarloOriglia corre con un team diverso dal suo: controlla il titolo.",
      "CarloOriglia compare due volte.",
      "Riga 2: distacco \"???\" non riconosciuto.",
      "MarcoRossi non è iscritto in questa categoria: è un sostituto o una wild card?",
    ]);
  });
});
