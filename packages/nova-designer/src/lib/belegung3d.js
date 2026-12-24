// Plan 2030 A5 — dwelling occupancy of the main body in the 3D massing: every room of a workshop dwelling (tesselierung,
// marker " ·WT") becomes a coloured box on its storey, colour by dwelling type, live with every change of the model.
//
// In:  zones of the building model (model metres {x, z}, level), the model origin in site metres (bezug {x, y}), storey
//      height (m). Out: boxes in the shape of MassingView3D `riegel3d` ({profil in site metres {x, y}, basis, hoehe, farbe}).
// Type = number of rooms ("n-Zi") counted from living/bedroom rooms of the dwelling [ASSUMED: rooms named Wohnen, Schlafen,
// Kind or Zimmer count; kitchen, bath, hall, storage do not]. Pure, node-testable.

import { istWerkstattZone } from "@designer/lib/tesselierung";

const ZIMMER = /wohn|schlaf|kind|zimmer|arbeit/i;
/** Gap between storeys so the floors stay readable (as the bars, 98-09), m. */
export const BELEGUNG_FUGE_M = 0.15;

/**
 * Type label per dwelling ("1-Zi" … "4-Zi", more rooms capped at 4).
 * @param {any[]} zonen @returns {Map<string, string>} we → type
 */
export function weTypen(zonen) {
  /** @type {Map<string, number>} */
  const n = new Map();
  for (const z of Array.isArray(zonen) ? zonen : []) {
    if (!z?.we || !istWerkstattZone(z)) continue;
    const key = `${z.we}`;
    if (!n.has(key)) n.set(key, 0);
    if (ZIMMER.test(String(z.name || "")) && !/küche|kueche/i.test(String(z.name || ""))) n.set(key, /** @type {number} */ (n.get(key)) + 1);
  }
  return new Map([...n].map(([we, k]) => [we, `${Math.min(4, Math.max(1, k))}-Zi`]));
}

/**
 * Occupancy boxes of all storeys.
 * @param {any[]} zonen building-model zones
 * @param {{bezug?: {x: number, y: number}, geschosshoehe_m?: number}} opt
 * @returns {Array<{profil: Array<{x: number, y: number}>, basis: number, hoehe: number, farbe: string}>}
 */
export function belegung3d(zonen, { bezug = { x: 0, y: 0 }, geschosshoehe_m = 3 } = {}) {
  const typ = weTypen(zonen);
  const h = Number(geschosshoehe_m) > 0 ? Number(geschosshoehe_m) : 3;
  const out = [];
  for (const z of Array.isArray(zonen) ? zonen : []) {
    if (!z?.we || !istWerkstattZone(z) || !Array.isArray(z.points) || z.points.length < 3) continue;
    const lvl = Number(z.level) || 0;
    if (lvl < 0) continue;
    out.push({
      profil: z.points.map((p) => ({ x: Number(p.x) + (Number(bezug.x) || 0), y: Number(p.z) + (Number(bezug.y) || 0) })),
      basis: lvl * h, hoehe: h - BELEGUNG_FUGE_M, farbe: typ.get(String(z.we)) || "1-Zi",
    });
  }
  return out;
}
