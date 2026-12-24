// exposeFliesenboden-musterhaus.test.js — Musterhaus 08.12.2026, the "Diagonale" in the exposé stair picture: the tiled floor of a stairwell room
// whose stair opening (the L of a U-stair with landing) covers almost the whole room. Before, the opening was a hole clipped to 3 mm
// inside the room, and the triangulation laid sliver triangles across the well (a thin dark diagonal over the basement wall). Now the
// floor is the room minus the opening as convex pieces without holes (exposeSzene ohneKonvex): no tile triangle inside the opening, no
// sliver, and the tiled area is the room minus the opening.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { exposeSzeneBauen } from "@designer/lib/exposeSzene.js";
import { mitTreppenLoechern } from "@core/lib/bauteil/treppe.js";
import { efhModell, EFH_108 } from "./fixtures/efh-108.js";

// the U-stair with landing of the Musterhaus stairwell (dimensions only), here from the basement to the ground floor
const TREPPE = { level: -1, art: "podest_u", start: { x: -0.75, z: -1.8 }, richtung_grad: 270, breite_m: 1, steigungen: 16, steigungen_lauf1: 8,
  auftritt_m: 0.267, auge_m: 0.3, podest_tiefe_m: 1.03, wende: "rechts", gelaender: "rechts", loch_voll: false, _idx: 83 }; // headroom opening: the L
const RAUM = { level: 0, name: "Treppenraum", boden: "fliese", points: [{ x: 1.1, z: -4.7 }, { x: 1.1, z: -1.8 }, { x: -1.3, z: -1.8 }, { x: -1.3, z: -4.7 }] };

/** @param {{x: number, z: number}} p @param {Array<{x: number, z: number}>} P @returns {boolean} */
function innen(p, P) {
  let drin = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i, i += 1) {
    const a = P[i], b = P[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
  }
  return drin;
}
/** @param {Array<{x: number, z: number}>} P @returns {number} m² */
const flaeche = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p.x * q.z - q.x * p.z; }, 0) / 2);

describe("Musterhaus 08.12.2026 — tiled stairwell floor around an L-shaped stair opening", () => {
  const model = efhModell();
  const gs = EFH_108.geschosse;
  const mat = new Proxy({}, { get: (_, k) => ({ map: null, schluessel: String(k) }) });
  const b = exposeSzeneBauen({ model, dach: null, gs, hoehe: () => -1.2, mat: /** @type {any} */ (mat), customStairs: [TREPPE], customZones: [RAUM] });
  const fliese = b.gruppe.children.find((/** @type {any} */ m) => m.material?.schluessel === "fliese");
  const pos = /** @type {any} */ (fliese)?.geometry.attributes.position;
  /** @type {Array<Array<{x: number, z: number}>>} */
  const dreiecke = [];
  for (let i = 0; pos && i < pos.count; i += 3) dreiecke.push([0, 1, 2].map((k) => ({ x: pos.getX(i + k), z: pos.getZ(i + k) })));
  const loch = mitTreppenLoechern(model, [TREPPE], gs).loecher.find((/** @type {any} */ h) => h.level === -1)?.points;

  it("the opening is the L of the U-stair (not convex) and the room keeps a tiled part", () => {
    assert.ok(loch && loch.length > 4, "L-shaped opening");
    assert.ok(dreiecke.length > 0, "tile triangles exist");
  });

  it("no tile triangle lies in the opening, none is a sliver", () => {
    for (const d of dreiecke) {
      // flaeche() emits every triangle as quad(A, B, C, C): its zero-area twin is not drawn (no fragments) and is skipped here
      if (flaeche(d) < 1e-9) continue;
      const m = { x: (d[0].x + d[1].x + d[2].x) / 3, z: (d[0].z + d[1].z + d[2].z) / 3 };
      assert.equal(innen(m, /** @type {any} */ (loch)), false, `triangle centre ${m.x.toFixed(3)} / ${m.z.toFixed(3)} inside the opening`);
      const a = flaeche(d), lang = Math.max(...d.map((p, i) => Math.hypot(p.x - d[(i + 1) % 3].x, p.z - d[(i + 1) % 3].z)));
      assert.ok(!(lang > 0.3 && a / lang < 0.002), `sliver: ${lang.toFixed(3)} m long, ${(a / lang * 1000).toFixed(2)} mm high`);
    }
  });

  it("tiled area = room minus the opening (within 2 %)", () => {
    const fliesen = dreiecke.reduce((s, d) => s + flaeche(d), 0);
    // the room minus the opening by sampling (5 mm raster): the opening is snapped to the walls in the picture, so ±2 %
    let frei = 0, n = 0;
    for (let x = -1.3 + 0.0025; x < 1.1; x += 0.005) for (let z = -4.7 + 0.0025; z < -1.8; z += 0.005) { n += 1; if (!innen({ x, z }, /** @type {any} */ (loch))) frei += 1; }
    const soll = (frei / n) * flaeche(RAUM.points);
    assert.ok(soll > 0.1, `room keeps a tiled part (${soll.toFixed(3)} m²)`);
    assert.ok(Math.abs(fliesen - soll) / soll < 0.02, `tiled ${fliesen.toFixed(3)} m², expected ${soll.toFixed(3)} m²`);
  });
});
