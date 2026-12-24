// Musterhaus 06.12.2026: a wall end that butts against the face of another wall is a butt joint, not a corner (eckfueller, referenz.js).
// In: two drawn walls of one storey. Out: the corner fillers eckfueller derives.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { eckfueller } from "@core/lib/bauteil/referenz.js";

describe("Musterhaus eckfueller: butt joint near a wall end", () => {
  it("a 0.40 m low wall butting against a 0.115 m wall 0.20 m from its end makes no corner pillar", () => {
    const duenn = { a: { x: 0.4, z: 7.05 }, b: { x: 5.3, z: 7.05 }, level: 1, thickness: 0.115, _idx: 1 };
    const ablage = { a: { x: 0.6, z: 7.1075 }, b: { x: 0.6, z: 10.95 }, level: 1, thickness: 0.4, height: 0.7, _idx: 2 };
    assert.deepEqual(eckfueller([duenn, ablage]), []);
  });
  it("a real L corner (line ends meet) keeps its pillar", () => {
    const a = { a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, level: 0, thickness: 0.2, _idx: 1 };
    const b = { a: { x: 0, z: 0 }, b: { x: 0, z: 3 }, level: 0, thickness: 0.2, _idx: 2 };
    const f = eckfueller([a, b]);
    assert.equal(f.length, 1);
    assert.equal(f[0].dicke_m, 0.2);
  });
});
