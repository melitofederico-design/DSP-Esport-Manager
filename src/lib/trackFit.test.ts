import { describe, expect, it } from "vitest";
import { closeTrack, findTrack, fitTrack } from "./trackOutlines";

describe("sagoma dei circuiti: riempie il riquadro", () => {
  it("ritaglia attorno al disegno", () => expect(fitTrack("M 10 20 L 60 20 L 60 50 Z")).toEqual({ viewBox: "10 20 50 30", turned: false }));
  it("la pista è sempre un anello chiuso", () => expect([closeTrack("M 0 0 L 1 1"), closeTrack("M 0 0 L 1 1 Z")]).toEqual(["M 0 0 L 1 1 Z", "M 0 0 L 1 1 Z"]));
  it("un circuito alto e stretto si gira in orizzontale", () => {
    expect(fitTrack("M 10 20 L 20 20 L 20 80 Z")).toEqual({ viewBox: "-80 10 60 10", turned: true });
    expect(fitTrack(findTrack("Indianapolis")!.d).turned).toBe(true);
  });
});
