// Musterhaus review 15.12.2026: the studio floor plan (BimPlan2D, SSR) draws plain walls as joined runs like the sheet — fills without an
// outline (data-wandzug-flaeche), one outline per run (data-wandzug): the L corner of the Musterhaus shower walls has no notch.

import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { jsxUmgebung } from "./helpers/jsxRender.mjs";
import { efhModell } from "./fixtures/efh-108.js";

const L = [
  // the Musterhaus shower walls (DG, 15.12.2026), shifted into the test house by (−6, −10)
  { _idx: 1, level: 0, a: { x: -2.25, z: -1.75 }, b: { x: -0.8, z: -1.75 }, thickness: 0.115 },
  { _idx: 2, level: 0, a: { x: -2.25, z: -1.75 }, b: { x: -2.25, z: 0.35 }, thickness: 0.115 },
];
const T = [
  { _idx: 3, level: 0, a: { x: 1, z: -2 }, b: { x: 4, z: -2 }, thickness: 0.115 },
  { _idx: 4, level: 0, a: { x: 2.5, z: -2 }, b: { x: 2.5, z: 0 }, thickness: 0.115 },
];

describe("Musterhaus review 15.12.2026: joined wall runs in the studio floor plan (BimPlan2D, SSR)", () => {
  /** @type {Awaited<ReturnType<typeof jsxUmgebung>>} */
  let u;
  /** @type {any} */
  let BimPlan2D;
  before(async () => {
    u = await jsxUmgebung();
    BimPlan2D = (await u.laden("/packages/nova-designer/src/components/BimPlan2D.jsx")).default;
  });
  after(async () => { await u?.schliessen(); });

  it("plain walls: a fill per wall without an outline, one outline per run (L, T and the hull of the test house)", () => {
    const svg = u.rendern(BimPlan2D, { model: efhModell(), mode: "grundriss", level: 0, storeyHeight: 2.9, height: 520, readOnly: true, elements: { customWalls: [...L, ...T] } });
    if (process.env.WANDZUEGE_SVG) fs.writeFileSync(process.env.WANDZUEGE_SVG, svg);
    assert.equal((svg.match(/data-wandzug-flaeche="1"/g) || []).length, 8, "one fill per wall: four drawn walls + four hull walls");
    // runs: the L, the T, and the hull of the test house (its own look: an outer and an inner ring)
    assert.match(svg, /data-wandzuege="4"/);
    assert.equal((svg.match(/data-wandzug="1"/g) || []).length, 4);
    // every wall keeps its own click target and data attribute
    for (const i of [1, 2, 3, 4]) assert.match(svg, new RegExp(`data-wand="${i}"`));
  });
});
