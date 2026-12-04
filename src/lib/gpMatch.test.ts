import { describe, expect, it } from "vitest";
import { checkGp, eventForGp, gpKeys, gpOfTitle } from "./gpMatch";

describe("riconoscimento del Gran Premio", () => {
  it("legge il GP dal titolo del gioco, in italiano o in inglese", () => {
    expect(gpOfTitle("FORMULA 1 GRAND PRIX D'AUSTRALIA - GARA")).toBe("AUS");
    expect(gpOfTitle("GRAN PREMIO DEL GIAPPONE - SPRINT")).toBe("JPN");
    expect(gpOfTitle("Grand Prix de l'Azerbaïdjan")).toBe("AZE");
    expect(gpOfTitle("RISULTATI GARA")).toBeNull();
  });
  it("non confonde Austria con Australia", () => {
    expect(gpKeys("GRAN PREMIO D'AUSTRIA")).toEqual(["AUT"]);
    expect(gpKeys("Australia Melbourne")).toEqual(["AUS"]);
  });
  it("riconosce la gara dal titolo inglese, dal paese italiano o dal circuito", () => {
    expect(gpKeys("Japan Suzuka Giappone")).toEqual(["JPN"]);
    expect(gpKeys("Netherlands Zandvoort Paesi Bassi")).toEqual(["NED"]);
    expect(gpKeys("Brazil Sao Paolo Brasile")).toEqual(["BRA"]);
    expect(gpKeys("Saudi Arabia Jeddah Arabia Saudita")).toEqual(["SAU"]);
  });
  it("blocca i PNG di un'altra gara", () => {
    expect(checkGp(["AUS"], "Japan Suzuka Giappone")).toEqual({ ok: false, reason: "other_event", png: "AUS", event: "JPN" });
    expect(checkGp(["AUS", null], "Australia Melbourne")).toEqual({ ok: true });
  });
  it("non blocca se il GP non si legge o la gara non ha un paese noto", () => {
    expect(checkGp([null], "Japan")).toEqual({ ok: true });
    expect(checkGp(["AUS"], "Gara di prova")).toEqual({ ok: true });
  });
  it("segnala due PNG di gare diverse", () => {
    expect(checkGp(["AUS", "JPN"], "Australia")).toEqual({ ok: false, reason: "mixed", pngs: ["AUS", "JPN"] });
  });
  it("trova la gara giusta tra quelle della categoria", () => {
    const evs = [{ id: 1, t: "Japan Suzuka" }, { id: 2, t: "Australia Melbourne" }];
    expect(eventForGp("AUS", evs, (e) => e.t)?.id).toBe(2);
    expect(eventForGp("ITA", evs, (e) => e.t)).toBeNull();
  });
});
