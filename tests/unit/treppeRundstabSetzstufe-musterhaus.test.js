// Musterhaus 06.12.2026 evening: round stainless infill ("rundstab"), handrail look (`handlauf_material`) and the riser edges (`vorne`) of
// the stair prisms that treppenKoerperGeo puts into the walking-surface group, so the exposé tiles risers like the treads.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { treppeUBerechnen, treppeUKoerper, TREPPE_U } from "@core/lib/bauteil/treppeU.js";
import { treppeWBerechnen, treppeWKoerper, TREPPE_W } from "@core/lib/bauteil/treppeW.js";
import { gelaenderLinien, gelaenderStaebe, gelaenderFuellung, handlaufMaterial, GELAENDER_FUELLUNGEN, HANDLAUF_MATERIALIEN } from "@core/lib/bauteil/treppeGelaender.js";
import { treppenKoerperGeo } from "@designer/lib/treppenKoerperGeo.js";

const Musterhaus = { _idx: 83, level: 0, art: TREPPE_U, start: { x: -0.75, z: -1.8 }, richtung_grad: 270, breite_m: 1, steigungen: 16, steigungen_lauf1: 8, auftritt_m: 0.267, auge_m: 0.3, podest_tiefe_m: 1.03, wende: "rechts", gelaender: "rechts", gelaender_fuellung: "rundstab", handlauf_wand: "links", handlauf_material: "holz" };

describe("round stainless infill and handrail look", () => {
  it("rundstab is an allowed infill with the bar spacing of the square bars", () => {
    assert.ok(GELAENDER_FUELLUNGEN.includes("rundstab"));
    assert.equal(gelaenderFuellung(Musterhaus), "rundstab");
    const [g] = gelaenderLinien(Musterhaus, treppeUBerechnen(Musterhaus, 2.9));
    assert.ok(gelaenderStaebe(g).length > 10);
    assert.deepEqual(gelaenderStaebe(g), gelaenderStaebe({ ...g, fuellung: "staebe" }));
  });
  it("handrail look: the field, else steel; unknown values count as steel", () => {
    assert.deepEqual([...HANDLAUF_MATERIALIEN], ["stahl", "edelstahl", "holz"]);
    assert.equal(handlaufMaterial(Musterhaus), "holz");
    assert.equal(handlaufMaterial({ handlauf_material: "edelstahl" }), "edelstahl");
    assert.equal(handlaufMaterial({}), "stahl");
    assert.equal(handlaufMaterial({ handlauf_material: "gold" }), "stahl");
  });
  it("a rundstab railing without the field gets a stainless handrail; the field still wins (review 06.12.2026, finding 1)", () => {
    assert.equal(handlaufMaterial({ gelaender_fuellung: "rundstab" }), "edelstahl");
    assert.equal(handlaufMaterial({ gelaender_fuellung: "rundstab", handlauf_material: "gold" }), "edelstahl");
    assert.equal(handlaufMaterial({ gelaender_fuellung: "rundstab", handlauf_material: "stahl" }), "stahl");
    assert.equal(handlaufMaterial({ gelaender_fuellung: "flachstahl" }), "stahl");
  });
});

/** plan direction of the outward normal of ring edge i (positive or negative signed area handled) */
const kantenNormale = (/** @type {Array<{x: number, z: number}>} */ ring, /** @type {number} */ i) => {
  const n = ring.length, a = ring[i], b = ring[(i + 1) % n];
  const fl = ring.reduce((s, p, k) => { const q = ring[(k + 1) % n]; return s + p.x * q.z - q.x * p.z; }, 0);
  const sg = fl > 0 ? 1 : -1, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  return { x: (dz * sg) / l, z: (-dx * sg) / l };
};

describe("riser edges of the stair prisms", () => {
  const erg = treppeUBerechnen(Musterhaus, 2.9);
  const k = treppeUKoerper(erg);
  const d = erg.laeufe[0].richtung;
  it("flight 1 risers face down the flight (against the walking direction), flight 2 risers face the other way", () => {
    for (const p of k.filter((x) => x.teil === "lauf1")) {
      assert.deepEqual(p.vorne, [3]);
      const n = kantenNormale(p.ring, 3);
      assert.ok(n.x * d.x + n.z * d.z < -0.99);
    }
    for (const p of k.filter((x) => x.teil === "lauf2")) {
      assert.deepEqual(p.vorne, [1]);
      const n = kantenNormale(p.ring, 1);
      assert.ok(n.x * d.x + n.z * d.z > 0.99);
    }
  });
  it("the landing has one riser edge, on the line where flight 1 arrives", () => {
    const p = /** @type {any} */ (k.find((x) => x.teil === "podest"));
    assert.equal(p.vorne.length, 1);
    const n = kantenNormale(p.ring, p.vorne[0]);
    assert.ok(n.x * d.x + n.z * d.z < -0.99);
  });
  it("winder treads: the front line (edge 0) is the riser", () => {
    const W = { level: 0, art: TREPPE_W, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, steigungen: 16, auftritt_m: 0.27, lauf1_m: 1.5, wende: "links" };
    for (const p of treppeWKoerper(treppeWBerechnen(W, 2.9))) assert.deepEqual(p.vorne, [0]);
  });
  // review 06.12.2026, finding 4: edge 0 must face the tread below (the riser), not the next tread up — guards a reordered ring
  for (const wende of ["links", "rechts"]) {
    it(`winder treads (${wende}): the riser edge faces the tread below, away from the tread above`, () => {
      const W = { level: 0, art: TREPPE_W, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, steigungen: 16, auftritt_m: 0.27, lauf1_m: 1.5, wende };
      const ks = treppeWKoerper(treppeWBerechnen(W, 2.9));
      const mitte = (/** @type {Array<{x: number, z: number}>} */ r) => ({ x: r.reduce((s, p) => s + p.x, 0) / r.length, z: r.reduce((s, p) => s + p.z, 0) / r.length });
      assert.ok(ks.length > 10);
      ks.forEach((p, i) => {
        const n = kantenNormale(p.ring, 0), a = p.ring[0], b = p.ring[1], m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        if (i > 0) { const c = mitte(ks[i - 1].ring); assert.ok(n.x * (c.x - m.x) + n.z * (c.z - m.z) > 0, `tread ${i + 1}: riser does not face tread ${i}`); }
        if (i < ks.length - 1) { const c = mitte(ks[i + 1].ring); assert.ok(n.x * (c.x - m.x) + n.z * (c.z - m.z) < 0, `tread ${i + 1}: riser faces tread ${i + 2}`); }
      });
    });
  }
});

describe("treppenKoerperGeo with riser edges", () => {
  const QUADRAT = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
  it("the riser side joins group 0; without riser edges group 0 is the top only", () => {
    const ohne = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(QUADRAT, 0.2, 0.4));
    const mit = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(QUADRAT, 0.2, 0.4, [3]));
    assert.equal(mit.groups[0].count, ohne.groups[0].count + 6);
    assert.equal(mit.groups[0].count + mit.groups[1].count, ohne.groups[0].count + ohne.groups[1].count);
    // the extra triangles of group 0 lie on the edge x = 0 (edge 3: (0,1) → (0,0))
    const p = mit.getAttribute("position");
    for (let i = ohne.groups[0].count; i < mit.groups[0].count; i += 1) assert.ok(Math.abs(p.getX(i)) < 1e-9);
  });
  it("out-of-range or non-integer edges are ignored", () => {
    const geo = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(QUADRAT, 0.2, 0.4, [7, -1, 1.5]));
    const ohne = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(QUADRAT, 0.2, 0.4));
    assert.equal(geo.groups[0].count, ohne.groups[0].count);
  });
});
