// Musterhaus 06.12.2026: wall handrail (`handlauf_wand`, treppeGelaender.wandHandlaufLinien) and the slender flat steel infill
// ("flachstahl") of a stair railing — side convention, bracket spacing and direction, infill bars, rule warnings and import check.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { treppeUBerechnen, TREPPE_U } from "@core/lib/bauteil/treppeU.js";
import { treppeBerechnen } from "@core/lib/bauteil/treppe.js";
import { gelaenderLinien, gelaenderStaebe, gelaenderWarnungen, wandHandlaufLinien, gelaenderFuellung, GELAENDER_FUELLUNGEN, HALTER_ABSTAND_M } from "@core/lib/bauteil/treppeGelaender.js";

// the Musterhaus stair: two flights with landing, turning right (eye = right side), railing in the eye, handrail on the outer wall
const Musterhaus = { _idx: 83, level: 0, art: TREPPE_U, start: { x: -0.75, z: -1.8 }, richtung_grad: 270, breite_m: 1, steigungen: 16, steigungen_lauf1: 8, auftritt_m: 0.267, auge_m: 0.3, podest_tiefe_m: 1.03, wende: "rechts", gelaender: "rechts", gelaender_fuellung: "flachstahl", handlauf_wand: "links" };

describe("Musterhaus wall handrail", () => {
  const erg = treppeUBerechnen(Musterhaus, 2.9);
  it("no record field, 'keins' or an unknown side: no wall handrail", () => {
    assert.deepEqual(wandHandlaufLinien({ ...Musterhaus, handlauf_wand: undefined }, erg), []);
    assert.deepEqual(wandHandlaufLinien({ ...Musterhaus, handlauf_wand: "keins" }, erg), []);
    assert.deepEqual(wandHandlaufLinien({ ...Musterhaus, handlauf_wand: "oben" }, erg), []);
  });
  it("follows the outer edge = the railing line of that side, at the railing height", () => {
    const [w] = wandHandlaufLinien(Musterhaus, erg);
    const [aussen] = gelaenderLinien({ ...Musterhaus, gelaender: "links" }, erg);
    assert.equal(w.seite, "links");
    assert.deepEqual(w.punkte, aussen.punkte);
    assert.equal(w.hoehe_m, 0.9);
  });
  it("brackets at most HALTER_ABSTAND_M apart, all pointing away from the stair (towards the wall)", () => {
    const [w] = wandHandlaufLinien(Musterhaus, erg);
    assert.ok(w.halter.length >= 6);
    for (let i = 0; i < w.halter.length - 1; i += 1) {
      const a = w.halter[i], b = w.halter[i + 1];
      assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= HALTER_ABSTAND_M + 1e-6);
    }
    // outer flight 1 edge at x = -1.20 → wall to the west (-x); landing edge at z = -4.649 → wall to the north (-z)
    const westen = w.halter.find((h) => Math.abs(h.x + 1.2) < 1e-6 && h.z > -3.6);
    const norden = w.halter.find((h) => Math.abs(h.z + 4.649) < 1e-6 && h.x > -1 && h.x < 0.9);
    assert.deepEqual([westen?.nx, westen?.nz], [-1, 0]);
    assert.deepEqual([norden?.nx, norden?.nz], [0, -1]);
  });
  it("'beide' on a straight flight: two handrails, brackets on opposite sides", () => {
    const G = { level: 0, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, handlauf_wand: "beide" };
    const [l, r] = wandHandlaufLinien(G, treppeBerechnen(G, 2.8));
    assert.equal(l.seite, "links"); assert.equal(r.seite, "rechts");
    assert.ok(l.halter[0].nx * r.halter[0].nx + l.halter[0].nz * r.halter[0].nz < -0.99);
  });
});

describe("Musterhaus flat steel railing", () => {
  const erg = treppeUBerechnen(Musterhaus, 2.9);
  it("is an allowed infill and read back as such", () => {
    assert.ok(GELAENDER_FUELLUNGEN.includes("flachstahl"));
    assert.equal(gelaenderFuellung(Musterhaus), "flachstahl");
  });
  it("has infill bars like the square bars and no open-infill warning", () => {
    const [g] = gelaenderLinien(Musterhaus, erg);
    assert.equal(g.seite, "rechts");
    assert.deepEqual(gelaenderStaebe(g), gelaenderStaebe({ ...g, fuellung: "staebe" }));
    assert.deepEqual(gelaenderWarnungen(Musterhaus).map((x) => x.code), []);
  });
});

// review 06.12.2026: a wall handrail answers the handrail rule; guard rules stay the railing's
describe("wall handrail in the rule check", () => {
  const codes = (/** @type {any} */ t) => gelaenderWarnungen(t).map((x) => x.code);
  it("'keins' railing with a wall handrail: no missing-handrail warning", () => {
    assert.deepEqual(codes({ gelaender: "keins", handlauf_wand: "rechts" }), []);
  });
  it("'keins' railing and 'keins' wall handrail: still missing", () => {
    assert.deepEqual(codes({ gelaender: "keins", handlauf_wand: "keins" }), ["gelaender_fehlt"]);
  });
  it("wall handrail alone is checked against the handrail maximum, not against the guard height or infill", () => {
    assert.deepEqual(codes({ handlauf_wand: "links", gelaender_hoehe_m: 1.2 }), ["handlauf_hoch"]);
    assert.deepEqual(codes({ handlauf_wand: "links", gelaender_hoehe_m: 0.85, gelaender_fuellung: "keine" }), []);
  });
  it("an unknown wall handrail side counts as none", () => {
    assert.deepEqual(codes({ handlauf_wand: "oben" }), []);
    assert.deepEqual(codes({ gelaender: "keins", handlauf_wand: "oben" }), ["gelaender_fehlt"]);
  });
});
