// Musterhaus review 15.12.2026: the drawn walls in the section (packages/nova-core/src/lib/plan/innenwandSchnitt.js) — cut, on the line,
// behind, in front, openings, upper storey. Before, the section drew the hull walls only.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { innenwaendeImSchnitt } from "@core/lib/plan/innenwandSchnitt.js";
import { schnittRahmen } from "@core/lib/bauteil/schnittRahmen.js";
import { bodenLage, neueOeffnung, oeffnungsMasse } from "@core/lib/bauteil/oeffnungen.js";

const GS = 2.9; // one storey height for every level (number = uniform storeys)
const W = (/** @type {number} */ i, /** @type {[number, number]} */ a, /** @type {[number, number]} */ b, extra = {}) =>
  ({ _idx: i, level: 0, a: { x: a[0], z: a[1] }, b: { x: b[0], z: b[1] }, thickness: 0.115, ...extra });

describe("drawn walls in the section", () => {
  it("A-A (z = 0): a wall across the line is cut over its thickness and full height", () => {
    const r = innenwaendeImSchnitt([W(1, [2, -1], [2, 1])], [], GS, "x");
    assert.equal(r.geschnitten.length, 1);
    const g = r.geschnitten[0];
    assert.deepEqual([g.s0, g.s1, g.h0, g.h1], [1.943, 2.058, 0, 2.9]);
  });
  it("a wall lying ON the section line (the Musterhaus centre wall between the flights) is cut over its whole length", () => {
    // B-B at plan x = 5.70 through the wall y 5.59 … 5.71 (Musterhaus coordinates: the wall along z at x = 5.65, 0.12 thick)
    const R = schnittRahmen("z", { lage_m: 5.7, umgekehrt: false });
    const r = innenwaendeImSchnitt([W(2, [5.65, 1], [5.65, 4], { thickness: 0.12 })], [], GS, R);
    assert.equal(r.geschnitten.length, 1);
    assert.equal(r.geschnitten[0].s1 - r.geschnitten[0].s0, 3);
  });
  it("a wall wholly behind the line is seen (outline), one in front is left out", () => {
    const r = innenwaendeImSchnitt([W(3, [0, 2], [3, 2]), W(4, [0, -2], [3, -2])], [], GS, "x");
    // A-A looks towards −q: q = z, so the wall at z = −2 is behind, the one at z = 2 in front
    assert.equal(r.geschnitten.length, 0);
    assert.deepEqual(r.ansicht.map((a) => a.wand._idx), [4]);
    assert.deepEqual([r.ansicht[0].s0, r.ansicht[0].s1], [0, 3]);
  });
  it("turned round, the other side is seen", () => {
    const R = schnittRahmen("x", { lage_m: 0, umgekehrt: true });
    const r = innenwaendeImSchnitt([W(3, [0, 2], [3, 2]), W(4, [0, -2], [3, -2])], [], GS, R);
    assert.deepEqual(r.ansicht.map((a) => a.wand._idx), [3]);
  });
  it("a door on the line is left out of the cut wall between its sill and head", () => {
    // wall along the line z = 0 … slightly off so it is cut over its length; door 0.90 × 2.10 in the middle
    const wand = W(5, [0, 0.02], [4, 0.02]);
    const tuer = { wallIdx: 5, u: 2, width: 0.9, height: 2.1, sill: 0 };
    const r = innenwaendeImSchnitt([wand], [tuer], GS, "x");
    // left of the door, right of the door, the lintel above it and the 2 cm under the hole (lochImWand keeps a door hole 0.02 m above
    // the floor — the rule of 3D and IFC, so the section shows the same)
    assert.equal(r.geschnitten.length, 4);
    const sturz = r.geschnitten.find((g) => g.h0 > 1);
    assert.ok(sturz && Math.abs(sturz.h0 - 2.1) < 1e-3 && Math.abs(sturz.s0 - 1.55) < 0.02 && Math.abs(sturz.s1 - 2.45) < 0.02);
    // nothing of the poché inside the door opening (0.02 … 2.10 m)
    assert.ok(!r.geschnitten.some((g) => g.s0 < 2 && g.s1 > 2 && g.h1 > 0.02 + 1e-6 && g.h0 < 2.1 - 1e-6));
  });
  it("upper storey: the wall stands on its storey elevation", () => {
    const r = innenwaendeImSchnitt([W(6, [1, -1], [1, 1], { level: 1 })], [], GS, "x");
    assert.equal(r.geschnitten[0].h0, 2.9);
    assert.equal(r.geschnitten[0].h1, 5.8);
  });
});

// Finding A-3: a click stores no sizes (neueOeffnung without `masse`), the type states them — the section read the raw fields and
// drew the wall closed.
describe("openings set by a click", () => {
  const wand = W(7, [-3, 0.02], [3, 0.02], { height: 2.6 });
  const klick = (/** @type {"door"|"window"} */ kind, extra = {}) => ({ ...neueOeffnung({
    wirt: /** @type {any} */ ({ familie: "wand", ref: { wallIdx: 7 }, guid: "g7", wand: { level: 0, laenge_m: 6 } }), u: 3, kind, idx: 1 }).satz, ...extra });
  for (const kind of /** @type {Array<"door"|"window">} */ (["door", "window"])) {
    it(`${kind}: cut and seen with the size of the type`, () => {
      const o = klick(kind), m = oeffnungsMasse(o);
      assert.equal(o.width, undefined, "the record states no size");
      const cut = innenwaendeImSchnitt([wand], [o], GS, "x").geschnitten;
      const mitte = (m.sill + m.sturz) / 2;
      assert.equal(cut.length, 4);
      assert.ok(!cut.some((g) => g.s0 < 0 && g.s1 > 0 && g.h0 < mitte && g.h1 > mitte), "no poché in the opening");
      const hinten = innenwaendeImSchnitt([{ ...wand, a: { x: -3, z: -2 }, b: { x: 3, z: -2 } }], [o], GS, "x").ansicht[0].oeffnungen;
      assert.equal(hinten.length, 1);
      assert.ok(Math.abs(hinten[0].s1 - hinten[0].s0 - m.w) < 0.01 && Math.abs(hinten[0].h1 - m.sturz) < 0.03);
    });
  }
  it("a sill stated from the finished floor is converted to the wall bottom (as in 3D)", () => {
    const o = klick("window", { bruestung_bezug: "okff" });
    const boden = { level: -1, points: [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 5 }, { x: -5, z: 5 }], thickness: 0.2 };
    const versetzt = { ...wand, unterkante_versatz_m: -0.1 };
    const sill = (/** @type {any} */ decken) => innenwaendeImSchnitt([{ ...versetzt, a: { x: -3, z: -2 }, b: { x: 3, z: -2 } }], [o], GS, "x", decken).ansicht[0].oeffnungen[0].h0;
    const okff = bodenLage(0, GS, { gezeichnet: [boden] }, { x: 0, z: -2 }).okff_m;
    assert.ok(Math.abs(sill({ gezeichnet: [boden] }) - (okff + oeffnungsMasse(o).sill)) < 1e-3);
  });
});
