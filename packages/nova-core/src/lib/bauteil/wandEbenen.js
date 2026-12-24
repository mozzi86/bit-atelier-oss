// Shared geometry for wall runs, rooms and the optional solid model.
import { flaecheSigniert } from "../formGeometrie.js";
/** @typedef {{x:number,z:number}} P */
/** @typedef {{nx:number,nz:number,c:number}} Halbebene */
/** |sin| of the angle below which two walls count as collinear (no joint). [ASSUMED] 0.1 ≈ 5.7°, the value of eckfueller(). */
export const PARALLEL_SIN = 0.1;
/**
 * Half-planes of a convex polygon (any orientation): the inside is n·p ≤ c for every edge.
 * @param {P[]} poly convex polygon in m
 * @returns {Halbebene[]}
 */
export function halbebenenVon(poly) {
  const s = flaecheSigniert(poly) >= 0 ? 1 : -1;
  /** @type {Halbebene[]} */
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q.x - p.x, ez = q.z - p.z;
    const l = Math.hypot(ex, ez);
    if (l < 1e-12) continue;
    // positive shoelace sum in x/z: the inside lies left of an edge, (−ez, ex); outward normal (ez, −ex)
    const nx = (s * ez) / l, nz = (-s * ex) / l;
    out.push({ nx, nz, c: nx * p.x + nz * p.z });
  }
  return out;
}
