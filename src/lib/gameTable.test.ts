import { describe, expect, it } from "vitest";
import { assignPositions, cellBoxes, cleanName, cleanTeam, cleanTime, findHeader, findQualiHeader, findRows, isPurple, isQualifyingTitle, nameStart, okLap, okTime, parsePenalty, parseTitle, qualiCellBoxes, trimInvalidTail, type Word } from "./gameTable";

// Posizioni delle parole lette davvero dalla schermata "RISULTATI (TOTALI)" del gioco (1816×876, 14 piloti)
const W = (t: string, x0: number, y0: number, x1: number, y1: number): Word => ({ t, x0, y0, x1, y1 });
const title = [W("FORMULA", 56, 103, 422, 151), W("1", 435, 104, 472, 150), W("GRAND", 56, 159, 158, 178), W("PRIX", 167, 159, 230, 178), W("D'AZERBAIGIAN", 238, 159, 459, 178), W("-", 468, 168, 475, 172), W("GARA", 483, 159, 563, 178)];
const header = [W("Pos.", 501, 223, 547, 238), W("PILOTA", 578, 223, 653, 238), W("SCUDERIA", 906, 223, 1009, 238), W("GRIGLIA", 1196, 223, 1273, 238), W("SOSTE", 1278, 223, 1345, 238), W("MIGLIORE", 1355, 223, 1455, 238), W("TEMPO", 1483, 223, 1559, 238), W("PTI.", 1686, 223, 1724, 238)];
const side = [W("Direttore", 89, 246, 201, 263), W("di", 209, 246, 228, 262), W("gara", 237, 249, 290, 266)];
// una riga ogni 40 px a partire da y = 275 (centro), con pilota, scuderia, tempo
const row = (i: number): Word[] => {
  const y = 268 + i * 40;
  return [W(String(i + 1), 501, y, 513, y + 15), W("Pilota" + i, 685, y, 800, y + 15), W("Alpine", 918, y, 985, y + 15), W("1:43,352", 1355, y, 1449, y + 17), W("+14,229", 1483, y, 1565, y + 17)];
};
const rows14 = Array.from({ length: 14 }, (_, i) => row(i)).flat();
const words = [...title, ...header, ...side, ...rows14];

describe("findHeader", () => {
  it("trova tutte le colonne della schermata italiana", () => {
    const h = findHeader(words)!;
    expect(h).not.toBeNull();
    expect(h.drv.t).toBe("PILOTA");
    expect(h.pts.x0).toBe(1686);
  });
  it("funziona anche con il gioco in inglese", () => {
    const en = ["POS.", "DRIVER", "TEAM", "GRID", "STOPS", "BEST", "TIME", "PTS."].map((t, i) => W(t, 500 + i * 150, 223, 560 + i * 150, 238));
    expect(findHeader(en)).not.toBeNull();
  });
  it("trova la tabella anche se \"PTI.\" viene letto \"PT.\" (screenshot da Twitch)", () => {
    const h = findHeader(header.map((w) => (w.t === "PTI." ? { ...w, t: "PT." } : w)))!;
    expect(h).not.toBeNull();
    expect(h.pts.x0).toBe(1686);
  });
  it("senza intestazioni (vecchio PNG DSP) risponde null", () => {
    expect(findHeader([...title, ...rows14])).toBeNull();
    expect(findHeader(header.filter((w) => w.t !== "TEMPO"))).toBeNull();
  });
});

describe("findRows", () => {
  const h = findHeader(words)!;
  it("trova le 14 righe a passo regolare", () => {
    const r = findRows(words, h, 876);
    expect(r.ys).toHaveLength(14);
    expect(r.pitch).toBeCloseTo(40, 0);
    expect(r.ys[0]).toBeCloseTo(275.5, 0);
  });
  it("una riga tagliata dal bordo dell'immagine non si prende", () => {
    expect(findRows(words, h, 690).ys).toHaveLength(10);    // la riga 11 (centro 675) è tagliata a 690
  });
  it("una riga letta male in mezzo non interrompe la tabella", () => {
    const holes = words.filter((w) => !(w.y0 === 268 + 6 * 40));   // riga 7 senza testo
    expect(findRows(holes, h, 876).ys).toHaveLength(14);
  });
  it("le scritte a fianco della tabella non diventano righe", () => {
    expect(findRows(words, h, 876).ys.every((y) => y > 250)).toBe(true);
  });
});

describe("cellBoxes", () => {
  const h = findHeader(words)!;
  const b = cellBoxes(h, 275, 40);
  it("il nome parte dopo bandiera, logo e simbolo della piattaforma", () => {
    expect(b.drv[0]).toBeGreaterThan(676);   // simbolo della piattaforma: 655-680
    expect(b.drv[0]).toBeLessThan(684);      // il nome inizia a 682-685
    expect(b.drv[2]).toBeLessThan(906);      // prima della scuderia
  });
  it("la scuderia salta la barretta colorata", () => {
    expect(b.team[0]).toBeGreaterThan(911);
    expect(b.team[0]).toBeLessThan(918);
  });
  it("le celle non si sovrappongono e stanno nella riga", () => {
    const order = [b.pos, b.drv, b.team, b.grid, b.pit, b.best, b.time, b.pts];
    for (let i = 1; i < order.length; i++) expect(order[i][0]).toBeGreaterThanOrEqual(order[i - 1][2] - 1);
    for (const c of order) { expect(c[1]).toBeGreaterThan(255); expect(c[3]).toBeLessThan(295); }
  });
});

describe("nameStart", () => {
  const h = findHeader(words)!;
  // profilo di una riga: simbolo della piattaforma da 655 a 680 (chiaro), spazio, nome da 683 (chiaro)
  const profile = (iconEnd: number, nameAt: number, bright = 240, dark = 40) => (x: number) =>
    (x >= 655 && x <= iconEnd) || x >= nameAt ? bright : dark;
  it("trova lo spazio tra il simbolo e il nome", () => {
    expect(nameStart(h, 40, profile(680, 683))).toBe(681);
    expect(nameStart(h, 40, profile(684, 688))).toBe(685);
  });
  it("funziona anche con colori spenti (cattura del video)", () => {
    expect(nameStart(h, 40, profile(680, 683, 140, 60))).toBe(681);
  });
  it("senza contrasto usa la misura standard", () => {
    expect(nameStart(h, 40, () => 50)).toBeCloseTo(578 + 40 * 2.6);
  });
});

describe("parseTitle", () => {
  const h = findHeader(words)!;
  it("Gara e Formula 1; il pulsante 'Direttore di gara' non conta", () => {
    expect(parseTitle(words, h)).toEqual({ kind: "race", series: "F1", gp: "AZE" });
    expect(parseTitle([...side, ...header], h).kind).toBeNull();
  });
  it("Sprint", () => {
    const sprint = [W("FORMULA", 56, 103, 422, 151), W("2", 435, 104, 472, 150), W("SPRINT", 483, 159, 563, 178), ...header];
    expect(parseTitle(sprint, h)).toEqual({ kind: "sprint", series: "F2", gp: null });
  });
});

describe("assignPositions", () => {
  it("posizioni consecutive anche se qualche numero è letto male o manca", () => {
    expect(assignPositions(["1", "2", "", "4", "5"])).toEqual([1, 2, 3, 4, 5]);
    expect(assignPositions(["9", "10", "11", "17", "13"])).toEqual([9, 10, 11, 12, 13]);
  });
  it("seconda schermata: parte dalla posizione giusta", () => {
    expect(assignPositions(["", "10", "11", "12"])).toEqual([9, 10, 11, 12]);
  });
  it("nessun numero letto: si parte da 1", () => {
    expect(assignPositions(["", ""])).toEqual([1, 2]);
  });
});

describe("pulizia dei testi", () => {
  it("cleanTime porta le scritte del gioco nella forma del database", () => {
    expect(cleanTime("48:49,319", true)).toBe("48:49,319");
    expect(cleanTime("+1,984", false)).toBe("+1,984");
    expect(cleanTime("414,229", false)).toBe("+14,229");      // "+" letto come "4"
    expect(cleanTime("+1 giro", false)).toBe("+1 Lap");
    expect(cleanTime("+2 giri", false)).toBe("+2 Lap");
    expect(cleanTime("RIT", false)).toBe("DNF");
    expect(cleanTime("SQ", false)).toBe("DSQ");
    expect(cleanTime("NP", false)).toBe("DNP");
    expect(cleanTime("", false)).toBe("");
  });
  it("okTime e okLap riconoscono le letture da rifare", () => {
    expect(okTime("+14,2350", false)).toBe(false);
    expect(okTime("+14,230", false)).toBe(true);
    expect(okTime("+1:27,979", false)).toBe(true);
    expect(okTime("48:49,319", true)).toBe(true);
    expect(okTime("1:02:33,511", true)).toBe(true);
    expect(okTime("+1 Lap", false)).toBe(true);
    expect(okLap("1:435,063")).toBe(false);
    expect(okLap("1:43,063")).toBe(true);
  });
  it("nomi e scuderie senza i segni dei simboli", () => {
    expect(cleanName("@) Harry mann0 |")).toBe("Harry mann0");
    expect(cleanName("OD xS0kk3r17")).toBe("OD xS0kk3r17");
    expect(cleanTeam("| McLaren")).toBe("McLaren");
    expect(cleanTeam("I Alpine")).toBe("Alpine");
    expect(cleanTeam("Oracle Red Bull Racing")).toBe("Oracle Red Bull Racing");
  });
  it("trimInvalidTail toglie solo le righe finali senza tempi validi", () => {
    const r = [{ best: "1:43,063", gap: "48:49,319", pos: 1 }, { best: "", gap: "DNF", pos: 2 }, { best: ",", gap: "", pos: 3 }];
    expect(trimInvalidTail(r)).toHaveLength(2);
  });
  it("parsePenalty: penalità del gioco al posto del distacco, nella forma del database", () => {
    expect(parsePenalty("x1 (+3 sec.)")).toBe("+3 Sec");
    expect(parsePenalty("4 x2 (+13 Sec.)")).toBe("+13 Sec");
    expect(parsePenalty("«ff X1 (+10 sec.)")).toBe("+10 Sec");
    expect(parsePenalty("+17,091")).toBe("");
    expect(parsePenalty("+1 giro")).toBe("");
    expect(parsePenalty("RIT")).toBe("");
  });
  it("trimInvalidTail tiene una riga finale con la penalità al posto del distacco", () => {
    expect(trimInvalidTail([{ best: "", gap: "", pos: 14, penalty: "+10 Sec" }])).toHaveLength(1);
  });
  it("isPurple: viola del giro veloce sì, bianco e fondo no", () => {
    expect(isPurple(128, 40, 150)).toBe(true);
    expect(isPurple(240, 240, 240)).toBe(false);
    expect(isPurple(32, 32, 48)).toBe(false);
    expect(isPurple(80, 80, 96)).toBe(false);
  });
});

describe("schermata di fine qualifiche (pole)", () => {
  const qTitle = [W("GRAND", 56, 159, 158, 178), W("PRIX", 167, 159, 230, 178), W("D'AZERBAIGIAN", 238, 159, 459, 178), W("-", 468, 168, 475, 172), W("QUALIFICHE", 483, 159, 650, 178)];
  const qHeader = [W("POS.", 501, 223, 547, 238), W("PILOTA", 578, 223, 653, 238), W("SCUDERIA", 906, 223, 1009, 238), W("MIGLIORE", 1196, 223, 1296, 238), W("DISTACCO", 1355, 223, 1470, 238), W("GIRI", 1600, 223, 1640, 238)];
  it("trova le colonne e capisce che è una schermata di qualifiche", () => {
    const q = findQualiHeader([...qTitle, ...qHeader])!;
    expect(q.best.t).toBe("MIGLIORE");
    expect(q.end).toBe(1355);                 // il tempo finisce dove inizia DISTACCO
    expect(isQualifyingTitle([...qTitle, ...qHeader], q.pos.y0)).toBe(true);
  });
  it("la schermata della gara non è scambiata per le qualifiche", () => {
    const q = findQualiHeader(words);           // la gara ha POS., PILOTA, SCUDERIA, MIGLIORE...
    expect(q).not.toBeNull();
    expect(isQualifyingTitle(words, q!.pos.y0)).toBe(false);   // ...ma il titolo dice GARA
  });
  it("il riquadro del tempo sta tra MIGLIORE e la colonna dopo", () => {
    const q = findQualiHeader([...qTitle, ...qHeader])!;
    const b = qualiCellBoxes(q, 275, 40);
    expect(b.best[0]).toBeLessThan(1196);
    expect(b.best[2]).toBeLessThan(1355);
    expect(b.drv[2]).toBeLessThan(906);
  });
});

describe("schermata dei premi", () => {
  const W = (t: string, x0: number, y0: number, w = t.length * 12, h = 20): import("./gameTable").Word => ({ t, x0, y0, x1: x0 + w, y1: y0 + h });
  const words = [
    W("VITTORIA", 60, 100), W("GIRO", 330, 100), W("PIÙ", 385, 100), W("VELOCE", 430, 100),
    W("PILOTA", 640, 100), W("DEL", 720, 100), W("GIORNO", 765, 100),
    W("MAGGIOR", 960, 100), W("NUMERO", 1060, 100), W("DI", 1145, 100), W("SORPASSI", 1175, 100),
    W("PILOTA", 1340, 100), W("PIÙ", 1420, 100), W("LEALE", 1465, 100),
    W("PILOTA_UNO", 50, 600), W("Scuderia", 60, 640), W("A", 170, 640),
    W("PILOTA_DUE", 340, 600), W("Scuderia", 350, 640), W("B", 460, 640),
    W("PILOTA_TRE", 660, 600), W("Scuderia", 670, 640), W("C", 780, 640),
    W("PILOTA_QUATTRO", 990, 600), W("PILOTA_CINQUE", 1360, 600),
  ];
  it("trova i riquadri e il nome sotto \"PILOTA DEL GIORNO\"", async () => {
    const { findAwardColumns, awardLines } = await import("./gameTable");
    const cols = findAwardColumns(words, 1600, 900)!;
    expect(cols.map((c) => c.key)).toEqual(["winner", "fastest", "dotd", "overtakes", "fair"]);
    const dotd = cols.find((c) => c.key === "dotd")!;
    expect(awardLines(words, dotd)).toEqual(["PILOTA_TRE", "Scuderia C"]);
    expect(awardLines(words, cols.find((c) => c.key === "winner")!)[0]).toBe("PILOTA_UNO");
    expect(awardLines(words, cols.find((c) => c.key === "fastest")!)[0]).toBe("PILOTA_DUE");
  });
  it("non scambia una classifica per la schermata dei premi", async () => {
    const { findAwardColumns } = await import("./gameTable");
    expect(findAwardColumns([W("POS.", 10, 10), W("PILOTA", 60, 10), W("SCUDERIA", 300, 10)], 1600, 900)).toBeNull();
    expect(findAwardColumns([W("PILOTA", 640, 100), W("DEL", 720, 100), W("GIORNO", 765, 100)], 1600, 900)).toBeNull();
  });
});

describe("premi senza titoli leggibili (catture dal telefono)", () => {
  const W = (t: string, x0: number, y0: number, w = t.length * 14, h = 22): import("./gameTable").Word => ({ t, x0, y0, x1: x0 + w, y1: y0 + h });
  // 5 riquadri larghi 385 px al centro di un'immagine 2688×1216; si leggono solo alcune scuderie (quinto riquadro perso)
  const words = [
    W("ALPINE", 516, 870), W("+", 611, 871, 22), W("ALPINE", 900, 870), W("+4", 995, 871, 22),
    W("SGUDERIA", 1200, 862), W("FERRARI", 1320, 870), W("HP", 1422, 866, 36),
    W("SGUDERIA", 1585, 862), W("FERRARI", 1704, 870),
    W("FERRARI", 544, 930), W("VCARB", 2095, 930),
    W("Continua", 2191, 1160),
  ];
  it("trova i 5 riquadri nell'ordine del gioco", async () => {
    const { findAwardPanels } = await import("./gameTable");
    const p = findAwardPanels(words, 2688, 1216)!;
    expect(p.map((c) => c.key)).toEqual(["winner", "fastest", "dotd", "overtakes", "fair"]);
    const dotd = p[2].box;
    // il riquadro "Pilota del giorno" va da circa 1155 a 1530 px
    expect(dotd[0]).toBeGreaterThan(1100); expect(dotd[0]).toBeLessThan(1200);
    expect(dotd[2]).toBeGreaterThan(1500); expect(dotd[2]).toBeLessThan(1600);
  });
  it("non scambia una classifica (scuderie in minuscolo) per i premi", async () => {
    const { findAwardPanels } = await import("./gameTable");
    const table = [W("Alpine", 1368, 700), W("McLaren", 1368, 740), W("Scuderia", 1368, 780), W("Ferrari", 1480, 780)];
    expect(findAwardPanels(table, 2688, 1216)).toBeNull();
    expect(findAwardPanels([W("ALPINE", 516, 870)], 2688, 1216)).toBeNull();
  });
});

describe("controlli incrociati", () => {
  it("trova il distacco con una cifra letta male", async () => {
    const { gapOutliers, gapBounds } = await import("./gameTable");
    const gaps = ["42:34,350", "+0,511", "+4,098", "+19,199", "+18,768", "+19,096", "+1 Lap", "DNF"];
    const pos = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(gapOutliers(gaps, pos)).toEqual([3]);
    expect(gapBounds(gaps, pos, 3, [3])).toEqual([4098, 18768]);
    expect(gapOutliers(["+3,460", "+4,098", "+14,199"], [4, 5, 6])).toEqual([]);
  });
  it("corregge la griglia solo se torna completa", async () => {
    const { fixGrid } = await import("./gameTable");
    // 5 piloti: "15" è il 5 (unico mancante che ci finisce)
    expect(fixGrid(["2", "1", "15", "3", "4"])).toEqual({ grids: ["2", "1", "5", "3", "4"], fixed: [2], doubtful: [] });
    // "13" per 3 piloti: unico mancante 3
    expect(fixGrid(["1", "2", "13"]).grids).toEqual(["1", "2", "3"]);
    // classifica a metà (un solo PNG): non si tocca nulla
    expect(fixGrid(["10", "3", "14", "15"])).toEqual({ grids: ["10", "3", "14", "15"], fixed: [], doubtful: [] });
    // numero ripetuto che non si può correggere: da controllare
    expect(fixGrid(["1", "1", "3"]).doubtful).toEqual([0, 1]);
  });
});
