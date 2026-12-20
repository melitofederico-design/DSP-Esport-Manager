import { describe, expect, it } from "vitest";
import { findTrack, GENERIC_TRACK } from "./trackOutlines";

describe("findTrack", () => {
  it("riconosce i circuiti di Le Mans Ultimate", () => {
    expect(findTrack("6 Hours Watkins Glen")?.label).toContain("Watkins Glen");
    expect(findTrack("Sebring")?.label).toContain("Sebring");
    expect(findTrack("10 Hours of Road Atlanta")?.label).toContain("Road Atlanta");
    expect(findTrack("Fuji")?.label).toContain("Fuji");
    expect(findTrack("24 Hours of Le Mans")?.label).toContain("Le Mans");
    expect(findTrack("4 Hours of Le Castellet")?.label).toContain("Paul Ricard");
  });
  it("riconosce i circuiti della Season 2", () => {
    for (const [n, l] of [["Imola", "Imola"], ["Barcellona", "Barcelona"], ["Montreal", "Villeneuve"], ["Spielberg", "Red Bull"], ["Marina Bay", "Marina Bay"], ["Budapest", "Hungaroring"], ["Las Vegas", "Las Vegas"], ["Austin", "Americas"]]) {
      expect(findTrack(n)?.label, n).toContain(l);
    }
  });
  it("riconosce tutti i 18 circuiti ufficiali di Le Mans Ultimate, anche quelli dei DLC", () => {
    const ufficiali = ["Bahrain International Circuit", "Circuit de Barcelona-Catalunya", "Circuit de la Sarthe", "Circuit Paul Ricard", "Circuit of the Americas", "Daytona International Speedway", "Fuji Speedway", "Autodromo Enzo e Dino Ferrari (Imola)", "Autodromo Jose Carlos Pace (Interlagos)", "Lusail International Circuit", "Michelin Raceway Road Atlanta", "Autodromo Nazionale Monza", "Autodromo Internacional do Algarve", "Sebring International Raceway", "Silverstone Circuit", "Circuit de Spa-Francorchamps", "Streets of Long Beach", "WeatherTech Raceway Laguna Seca", "Watkins Glen International", "Indianapolis Motor Speedway"];
    for (const n of ufficiali) expect(findTrack(n), n).not.toBeNull();
    expect(findTrack("Daytona")?.label).toContain("Daytona");
    expect(findTrack("Laguna Seca")?.label).toContain("Laguna Seca");
    expect(findTrack("Long Beach")?.label).toContain("Long Beach");
    expect(findTrack("Indianapolis")?.label).toContain("Indianapolis");
  });
  it("parole intere: Spain non è Spa", () => {
    expect(findTrack("Spain")).toBeNull();
    expect(findTrack("Spain", "Barcellona")?.label).toContain("Barcelona");
    expect(findTrack("Spa-Francorchamps")?.label).toContain("Spa-Francorchamps");
  });
  it("circuito sconosciuto: nessuna sagoma (il disegno generico lo sceglie il componente)", () => {
    expect(findTrack("Pista inventata")).toBeNull();
    expect(GENERIC_TRACK.d).toMatch(/^M/);
  });
  it("tutte le sagome stanno dentro il riquadro 200×120", () => {
    for (const n of ["Watkins Glen", "Sebring", "Road Atlanta", "Fuji", "Le Mans", "Imola", "Monza", "Suzuka", "Daytona", "Laguna Seca", "Long Beach", "Indianapolis"]) {
      const t = findTrack(n)!;
      for (const m of t.d.matchAll(/([\d.]+) ([\d.]+)/g)) {
        expect(Number(m[1])).toBeGreaterThanOrEqual(0); expect(Number(m[1])).toBeLessThanOrEqual(200);
        expect(Number(m[2])).toBeGreaterThanOrEqual(0); expect(Number(m[2])).toBeLessThanOrEqual(120);
      }
    }
  });
});
