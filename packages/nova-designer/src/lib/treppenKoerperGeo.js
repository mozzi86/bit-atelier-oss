// One closed stair body (tread, landing plate, winder tread, straight-flight tread) as a three.js geometry with two groups:
// group 0 = the walking surface (top), group 1 = underside and sides. The studio draws it with one material (groups are ignored then,
// so the selection tint on `material.emissive` keeps working); the exposé gives the groups anti-slip tile and plaster (exposeBild).
// Review 06.12.2026: before, only the U-flight treads had the two groups — the landing, winder and straight treads were concrete.
// 06.12.2026 evening (Musterhaus "Setzstufen aus den gleichen Fliesen wie die Auftritte"): the side faces of the riser edges (`vorne`, from
// treppeUKoerper / treppeWKoerper / treppePrismen) belong to group 0 too, so the exposé tiles risers and treads alike.
//
// In: plan ring {x, z} (m, any orientation, may be concave), bottom height per ring corner, top height (m, absolute), riser edges.

import * as THREE from "three";

/**
 * @param {Array<{x: number, z: number}>} ring plan outline, at least 3 corners
 * @param {number[]|number} unten bottom height per corner (smooth sloped soffit) or one height for all, m
 * @param {number} oben top height (walking surface), m
 * @param {number[]} [vorne] ring edges (edge i = ring[i] → ring[i + 1]) whose side face is a riser and joins group 0
 * @returns {THREE.BufferGeometry|null} null for a degenerate ring
 */
export function treppenKoerperGeo(ring, unten, oben, vorne = []) {
  const n = Array.isArray(ring) ? ring.length : 0;
  if (n < 3) return null;
  const flaeche = ring.reduce((a, p, i) => { const q = ring[(i + 1) % n]; return a + p.x * q.z - q.x * p.z; }, 0) / 2;
  if (Math.abs(flaeche) < 1e-9) return null;
  const u = ring.map((p, i) => [p.x, Array.isArray(unten) ? Number(unten[i]) : Number(unten), p.z]);
  const o = ring.map((p) => [p.x, oben, p.z]);
  /** @type {number[]} */
  const pos = [];
  /** triangle a, b, c turned so that its normal points along `soll` (a direction vector) */
  const dreieck = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c, /** @type {number[]} */ soll) => {
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = v[1] * w[2] - v[2] * w[1], ny = v[2] * w[0] - v[0] * w[2], nz = v[0] * w[1] - v[1] * w[0];
    if (nx * soll[0] + ny * soll[1] + nz * soll[2] < 0) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  const tris = THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p.x, p.z)), []);
  // outward plan normal of edge i → j: (dz, −dx) for a ring with positive signed area in (x, z), mirrored otherwise
  const sg = flaeche > 0 ? 1 : -1;
  const seite = (/** @type {number} */ i) => {
    const j = (i + 1) % n, dx = ring[j].x - ring[i].x, dz = ring[j].z - ring[i].z;
    if (Math.hypot(dx, dz) < 1e-9) return;
    const aus = [dz * sg, 0, -dx * sg];
    dreieck(u[i], u[j], o[j], aus);
    dreieck(u[i], o[j], o[i], aus);
  };
  const riser = new Set((Array.isArray(vorne) ? vorne : []).filter((i) => Number.isInteger(i) && i >= 0 && i < n));
  for (const [a, b, c] of tris) dreieck(o[a], o[b], o[c], [0, 1, 0]);
  for (const i of riser) seite(i);
  const top = pos.length / 3;
  for (const [a, b, c] of tris) dreieck(u[a], u[b], u[c], [0, -1, 0]);
  for (let i = 0; i < n; i += 1) if (!riser.has(i)) seite(i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.addGroup(0, top, 0);
  geo.addGroup(top, pos.length / 3 - top, 1);
  geo.computeVertexNormals();
  return geo;
}
