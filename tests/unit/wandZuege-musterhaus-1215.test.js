// Musterhaus review 15.12.2026: walls without a build-up are drawn as joined runs — an L corner of two 11.5 cm walls on centre lines has
// no notch, a T or X joint has no outline line inside the through wall (packages/nova-core/src/lib/bauteil/wandZuege.js).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { wandZuege } from "@core/lib/bauteil/wandZuege.js";
import { flaeche } from "@core/lib/formGeometrie.js";

const W = (/** @type {number} */ i, /** @type {[number, number]} */ a, /** @type {[number, number]} */ b, d = 0.115, extra = {}) =>
  ({ schluessel: `cw:${i}`, wand: { _idx: i, level: 0, a: { x: a[0], z: a[1] }, b: { x: b[0], z: b[1] }, thickness: d, ...extra }, gruppe: "g" });
const hat = (/** @type {Array<{x: number, z: number}>} */ ring, /** @type {number} */ x, /** @type {number} */ z) => ring.some((p) => Math.abs(p.x - x) < 1e-6 && Math.abs(p.z - z) < 1e-6);
const summe = (/** @type {Map<string, Array<Array<{x: number, z: number}>>>} */ m) => [...m.values()].flat().reduce((s, t) => s + flaeche(t), 0);
/** strictly inside an axis-parallel box (edges excluded) */
const innen = (/** @type {{x: number, z: number}} */ p, /** @type {number[]} */ [x0, x1, z0, z1]) => p.x > x0 + 1e-6 && p.x < x1 - 1e-6 && p.z > z0 + 1e-6 && p.z < z1 - 1e-6;

describe("wall runs of walls without a build-up", () => {
  it("L corner from the Musterhaus finding (shower walls DG): one ring, clean outer corner, no notch", () => {
    const { ringe, flaechen } = wandZuege([W(1, [3.75, 8.25], [5.2, 8.25]), W(2, [3.75, 8.25], [3.75, 10.35])]);
    assert.equal(ringe.length, 1);
    const r = ringe[0].pts;
    assert.equal(r.length, 6);
    assert.ok(hat(r, 3.6925, 8.1925), "outer corner of both outer faces");
    assert.ok(hat(r, 3.8075, 8.3075), "inner corner");
    // both rectangles plus the corner square, nothing twice: 1.45·0.115 + 2.1·0.115 + 0.0575·0.0575 + the two half-ends
    const erwartet = (5.2 - 3.6925) * 0.115 + (10.35 - 8.3075) * 0.115;
    assert.ok(Math.abs(flaeche(r) - erwartet) < 1e-9, `${flaeche(r)} vs ${erwartet}`);
    assert.ok(Math.abs(summe(flaechen) - erwartet) < 1e-9, "fill pieces cover the ring exactly once");
  });
  it("T joint: one ring, no corner of it inside the through wall", () => {
    const { ringe, flaechen } = wandZuege([W(3, [0, 0], [3, 0]), W(4, [1.5, 0], [1.5, 2])]);
    assert.equal(ringe.length, 1);
    assert.equal(ringe[0].pts.length, 8);
    for (const p of ringe[0].pts) assert.ok(!innen(p, [0, 3, -0.0575, 0.0575]), `corner ${p.x},${p.z} inside the through wall`);
    assert.ok(Math.abs(summe(flaechen) - (3 * 0.115 + (2 - 0.0575) * 0.115)) < 1e-9);
  });
  it("X joint: one ring of 12 corners", () => {
    const { ringe } = wandZuege([W(5, [-1, 0], [1, 0]), W(6, [0, -1], [0, 1])]);
    assert.equal(ringe.length, 1);
    assert.equal(ringe[0].pts.length, 12);
  });
  it("L of 24 / 11.5 cm: the outer faces meet without a step (the 3D square filler would stand out of the thin wall)", () => {
    const { ringe } = wandZuege([W(7, [0, 0], [3, 0], 0.24), W(8, [0, 0], [0, 2], 0.115)]);
    assert.equal(ringe.length, 1);
    assert.equal(ringe[0].pts.length, 6);
    assert.ok(hat(ringe[0].pts, -0.0575, -0.12));
  });
  it("oblique L (60°): one ring, no point beyond the outer faces", () => {
    const c = Math.cos(Math.PI / 3), s = Math.sin(Math.PI / 3);
    const { ringe } = wandZuege([W(9, [0, 0], [3, 0]), W(10, [0, 0], [2 * c, 2 * s])]);
    assert.equal(ringe.length, 1);
    // nothing below the outer face of the first wall (z ≥ −0.0575)
    for (const p of ringe[0].pts) assert.ok(p.z >= -0.0575 - 1e-9);
  });
  it("closed run (hull of a house, walls on the footprint): an outer and an inner ring, no wall left as a ring of its own", () => {
    const d = 0.3, h = d / 2;
    const { ringe } = wandZuege([W(20, [0, 0], [10, 0], d), W(21, [10, 0], [10, 8], d), W(22, [10, 8], [0, 8], d), W(23, [0, 8], [0, 0], d)]);
    assert.equal(ringe.length, 2);
    const [aussen, innenR] = [...ringe].sort((a, b) => Math.abs(flaeche(b.pts)) - Math.abs(flaeche(a.pts)));
    assert.equal(aussen.pts.length, 4); assert.equal(innenR.pts.length, 4);
    assert.ok(hat(aussen.pts, -h, -h) && hat(aussen.pts, 10 + h, 8 + h));
    assert.ok(hat(innenR.pts, h, h) && hat(innenR.pts, 10 - h, 8 - h));
  });
  it("ends further apart than the capture distance stay separate", () => {
    const { ringe } = wandZuege([W(11, [0, 0], [3, 0]), W(12, [-0.5, 0.5], [-0.5, 3])]);
    assert.equal(ringe.length, 2);
  });
  it("groups never merge (existing and new walls keep the line between them)", () => {
    const a = W(13, [3.75, 8.25], [5.2, 8.25]), b = { ...W(14, [3.75, 8.25], [3.75, 10.35]), gruppe: "neu" };
    const { ringe } = wandZuege([a, b]);
    assert.equal(ringe.length, 2);
  });
  it("reference line outside: the body beside the line still meets at the corner", () => {
    const { ringe } = wandZuege([W(15, [0, 0], [3, 0], 0.115, { refLine: "outside" }), W(16, [0, 2], [0, 0], 0.115, { refLine: "outside" })]);
    assert.equal(ringe.length, 1);
    assert.equal(ringe[0].pts.length, 6);
  });
});
