// Review 06.12.2026: every stair body (tread, landing, winder, straight tread) is one closed solid with group 0 = walking surface and
// group 1 = underside and sides (treppenKoerperGeo), so the exposé tiles the landing like the flights instead of drawing concrete.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { treppenKoerperGeo } from "@designer/lib/treppenKoerperGeo.js";

/** face normals of the triangles in a group, as [nx, ny, nz] */
const normalen = (/** @type {THREE.BufferGeometry} */ geo, /** @type {number} */ gruppe) => {
  const g = geo.groups[gruppe], p = geo.getAttribute("position"), out = [];
  for (let i = g.start; i < g.start + g.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    out.push({ n, m: a.clone().add(b).add(c).multiplyScalar(1 / 3) });
  }
  return out;
};

const QUADRAT = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];

describe("treppenKoerperGeo", () => {
  it("degenerate rings give null", () => {
    assert.equal(treppenKoerperGeo([{ x: 0, z: 0 }, { x: 1, z: 0 }], 0, 1), null);
    assert.equal(treppenKoerperGeo([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }], 0, 1), null);
  });
  for (const [name, ring] of /** @type {Array<[string, Array<{x: number, z: number}>]>} */ ([["counter-clockwise", QUADRAT], ["clockwise", [...QUADRAT].reverse()]])) {
    it(`${name} ring: two groups, top faces up, the rest faces down or outwards`, () => {
      const geo = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(ring, 0.2, 0.4));
      assert.equal(geo.groups.length, 2);
      assert.equal(geo.groups[0].materialIndex, 0);
      assert.equal(geo.groups[1].materialIndex, 1);
      const oben = normalen(geo, 0);
      assert.equal(oben.length, 2);
      for (const { n, m } of oben) { assert.ok(n.y > 0.999); assert.ok(Math.abs(m.y - 0.4) < 1e-6); }
      const rest = normalen(geo, 1);
      assert.equal(rest.length, 2 + 4 * 2);
      for (const { n, m } of rest) {
        // away from the centre of the body (0.5, 0.3, 0.5)
        assert.ok(n.dot(new THREE.Vector3(m.x - 0.5, m.y - 0.3, m.z - 0.5)) > 0, `inward face at ${m.toArray()}`);
      }
    });
  }
  it("a sloped soffit per corner (U-flight tread)", () => {
    const geo = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(QUADRAT, [0, 0.1, 0.1, 0], 0.5));
    const unten = normalen(geo, 1).filter(({ n }) => n.y < -0.5);
    assert.equal(unten.length, 2);
    for (const { n } of unten) assert.ok(Math.abs(n.x) > 0.05); // tilted along x, not flat
  });
  it("a concave ring (L-shaped landing) is triangulated over its area", () => {
    const L = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 1, z: 1 }, { x: 1, z: 2 }, { x: 0, z: 2 }];
    const geo = /** @type {THREE.BufferGeometry} */ (treppenKoerperGeo(L, 0, 0.2));
    const p = geo.getAttribute("position"), g = geo.groups[0];
    let flaeche = 0;
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(p, i), b = new THREE.Vector3().fromBufferAttribute(p, i + 1), c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
      flaeche += new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;
    }
    assert.ok(Math.abs(flaeche - 3) < 1e-6);
    for (const { n } of normalen(geo, 0)) assert.ok(n.y > 0.999);
  });
});
