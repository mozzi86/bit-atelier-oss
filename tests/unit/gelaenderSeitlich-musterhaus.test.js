// gelaenderSeitlich-musterhaus.test.js — Musterhaus 08.12.2026 (user): the railing in the stair eye fixed to the side of the concrete flight, one plate
// per post, posts about every metre and at most 1.20 m apart, as few as possible. @core bauteil/treppeGelaender.js: gelaender_befestigung
// "seitlich", gelaenderLinien (railing plane outside the flight edge), gelaenderPfosten (distribution, plate side).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  gelaenderLinien, gelaenderPfosten, gelaenderBefestigung, PFOSTEN_ABSTAND_MAX_M, PFOSTEN_MIN_ABSTAND_M, SEITLICH_ABSTAND_M, GELAENDER_EINZUG_M,
} from "@core/lib/bauteil/treppeGelaender.js";
import { treppeUBerechnen } from "@core/lib/bauteil/treppeU.js";
import { treppeBerechnen } from "@core/lib/bauteil/treppe.js";
import { modellPruefen } from "@core/lib/bauteil/modellImport.js";

// the U-stair with landing of Musterhaus (dimensions only): flight 1 x −1.25…−0.25, eye 0.30 m, flight 2 x 0.05…1.05
const U = { level: 0, art: "podest_u", start: { x: -0.75, z: -1.8 }, richtung_grad: 270, breite_m: 1, steigungen: 16, steigungen_lauf1: 8,
  auftritt_m: 0.267, auge_m: 0.3, podest_tiefe_m: 1.03, wende: "rechts", gelaender: "rechts", gelaender_fuellung: "rundstab" };

/** @param {Array<{x: number, z: number}>} p @returns {number[]} plan distances between neighbours, m */
const abstaende = (p) => p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.z - p[i].z));

describe("side-mounted railing (gelaender_befestigung seitlich)", () => {
  it("default stays top-mounted: no field → aufgesetzt, railing set in on the treads as before", () => {
    assert.equal(gelaenderBefestigung({}), "aufgesetzt");
    assert.equal(gelaenderBefestigung({ gelaender_befestigung: "irgendwas" }), "aufgesetzt");
    const g = gelaenderLinien(U, treppeUBerechnen(U, 2.9))[0];
    assert.equal(g.befestigung, "aufgesetzt");
    assert.ok(Math.abs(g.punkte[0].x - (-0.25 - GELAENDER_EINZUG_M)) < 1e-9, "5 cm inside flight 1 (edge at −0.25)");
  });

  it("seitlich: the railing plane lies outside the flight edges, in the eye, and crosses the eye before the landing", () => {
    const t = { ...U, gelaender_befestigung: "seitlich" }, erg = treppeUBerechnen(t, 2.9);
    const g = gelaenderLinien(t, erg)[0];
    assert.equal(g.befestigung, "seitlich");
    assert.ok(Math.abs(g.punkte[0].x - (-0.25 + SEITLICH_ABSTAND_M)) < 1e-9, "flight 1: 4 cm outside its edge, into the eye");
    const xs = g.punkte.map((p) => p.x);
    assert.ok(Math.abs(Math.max(...xs) - (0.05 - SEITLICH_ABSTAND_M)) < 1e-9, "flight 2: 4 cm outside its edge, into the eye");
    assert.ok(g.punkte.every((p) => p.z >= -3.669 - 1e-9), "never on the landing (it starts at z −3.669)");
  });

  it("posts: start, end, ONE in the middle of the eye crossing (user: \"in der Mitte ist immer eine Platte\"); fields ≤ 1.20 m; as few as possible", () => {
    const t = { ...U, gelaender_befestigung: "seitlich" }, erg = treppeUBerechnen(t, 2.9);
    const g = gelaenderLinien(t, erg)[0];
    const p = gelaenderPfosten(g, erg);
    assert.deepEqual([p[0].x, p[0].z], [g.punkte[0].x, g.punkte[0].z], "first post at the start");
    const ende = g.punkte[g.punkte.length - 1];
    assert.deepEqual([p[p.length - 1].x, p[p.length - 1].z], [ende.x, ende.z], "last post at the end");
    for (const a of abstaende(p)) {
      assert.ok(a <= PFOSTEN_ABSTAND_MAX_M + 1e-9, `field ${a.toFixed(3)} m over 1.20 m`);
      assert.ok(a >= PFOSTEN_MIN_ABSTAND_M - 1e-9, `posts ${a.toFixed(3)} m apart`);
    }
    // a post in the middle of the eye (x between the flights −0.25 … 0.05), in front of the landing, its plate on the landing edge (−z)
    const mitte = p.find((q) => q.x > -0.2 && q.x < 0);
    assert.ok(mitte, JSON.stringify(p));
    assert.ok(Math.abs(/** @type {any} */ (mitte).x - -0.1) < 0.005, "in the middle of the eye (x −0.10)");
    assert.equal(/** @type {any} */ (mitte).nz, -1, "plate towards the landing");
    // flight 1 + half the eye (1.96 m) = 2 fields, half the eye + flight 2 (2.04 m) = 2 fields → 5 posts
    assert.equal(p.length, 5);
  });

  it("each post knows the flight side for its plate: towards flight 1 on flight 1, towards flight 2 on flight 2", () => {
    const t = { ...U, gelaender_befestigung: "seitlich" }, erg = treppeUBerechnen(t, 2.9);
    const p = gelaenderPfosten(gelaenderLinien(t, erg)[0], erg);
    for (const q of p) {
      assert.ok(Math.abs(Math.hypot(q.nx, q.nz) - 1) < 1e-3, "unit direction");
      if (q.x < -0.2) assert.equal(q.nx, -1, "post beside flight 1 → plate towards −x");
      else if (q.x > 0) assert.equal(q.nx, 1, "post beside flight 2 → plate towards +x");
    }
  });

  it("a straight flight of 3.5 m: ⌈3.5 / 1.2⌉ = 3 equal fields of 1.17 m — not 4 fields of 0.875 m", () => {
    const g0 = { art: "gerade", start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, steigungen: 14, auftritt_m: 0.27, gelaender: "links", gelaender_befestigung: "seitlich" };
    const erg = treppeBerechnen(g0, 2.6);
    const g = gelaenderLinien(g0, erg)[0];
    const l = abstaende(g.punkte)[0];
    const p = gelaenderPfosten(g, erg);
    assert.equal(p.length, Math.ceil(l / PFOSTEN_ABSTAND_MAX_M) + 1);
    for (const a of abstaende(p)) assert.ok(Math.abs(a - l / (p.length - 1)) < 1e-2, "equal fields");
  });

  it("the model import knows the field: a wrong value is a fault with its path", () => {
    const r = modellPruefen({ format: "bit-modell", version: 1, einheit: "m", achsen: "x-rechts-z-sued",
      programm: { footprintM: [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }], storeys: 1, storeyHeight: 2.8 },
      customStairs: [{ _idx: 1, ...U, gelaender_befestigung: "geschweisst" }] });
    assert.ok(r.fehler.some((/** @type {any} */ f) => /gelaender_befestigung/.test(f.pfad)), JSON.stringify(r.fehler.slice(0, 3)));
  });
});
