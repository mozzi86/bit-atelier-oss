// kantenMasse.js — dimension labels on every edge of a massing outline (12.12.2026, PLAN-10X stage 2 / V6): length on the edge,
// placed just outside the body and turned along the edge so it reads left to right, plus the inner angle at the start corner when it
// is not a right angle. Before, the studio showed length and angle only while hovering or dragging one edge.
//
// In:  the outline in m ({x, y}, plan y down). Out: kantenMasse(). Pure — the studio maps the points to the canvas.

import { kantenLaenge, kantenNormale } from '@core/lib/polygonKante';

/**
 * @typedef {object} KantenMass
 * @property {number} idx edge index (from corner idx to idx + 1)
 * @property {{x: number, y: number}} pos label position in m, `abstand_m` outside the edge midpoint
 * @property {number} laenge_m edge length
 * @property {number} drehung_grad text rotation along the edge, within (−90, 90] so the label never stands on its head
 * @property {number|null} innenwinkel_grad inner angle at corner idx (reflex corners > 180°), null when it is (about) 90° or 270°
 */

/**
 * @param {Array<{x: number, y: number}>} poly outline in m
 * @param {{abstand_m?: number, min_laenge_m?: number, rechtwinklig_tol_grad?: number}} [opt]
 *   abstand_m label distance outside the edge; min_laenge_m shorter edges get no label (they would overlap); a corner within
 *   rechtwinklig_tol_grad of 90° shows no angle
 * @returns {KantenMass[]}
 */
export function kantenMasse(poly, { abstand_m = 1.2, min_laenge_m = 0.5, rechtwinklig_tol_grad = 0.5 } = {}) {
  if (!Array.isArray(poly) || poly.length < 3) return [];
  /** @type {KantenMass[]} */
  const aus = [];
  for (let i = 0; i < poly.length; i++) {
    const laenge = kantenLaenge(poly, i);
    if (!(laenge >= min_laenge_m)) continue;
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const n = kantenNormale(poly, i);
    let dreh = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (dreh > 90) dreh -= 180;
    if (dreh <= -90) dreh += 180;
    const v = poly[(i - 1 + poly.length) % poly.length];
    const w1 = { x: v.x - a.x, y: v.y - a.y }, w2 = { x: b.x - a.x, y: b.y - a.y };
    const cos = (w1.x * w2.x + w1.y * w2.y) / ((Math.hypot(w1.x, w1.y) * Math.hypot(w2.x, w2.y)) || 1);
    let winkel = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    // reflex corner: the probe 0.2 m into the bisector lies outside → inner angle is 360 − angle
    const bx = (w1.x / (Math.hypot(w1.x, w1.y) || 1) + w2.x / (Math.hypot(w2.x, w2.y) || 1)), by = (w1.y / (Math.hypot(w1.x, w1.y) || 1) + w2.y / (Math.hypot(w2.x, w2.y) || 1));
    const bl = Math.hypot(bx, by);
    if (bl > 1e-9 && !innen(poly, a.x + (bx / bl) * 0.2, a.y + (by / bl) * 0.2)) winkel = 360 - winkel;
    aus.push({
      idx: i,
      pos: { x: (a.x + b.x) / 2 + n.nx * abstand_m, y: (a.y + b.y) / 2 + n.ny * abstand_m },
      laenge_m: Math.round(laenge * 100) / 100,
      drehung_grad: Math.round(dreh * 10) / 10,
      innenwinkel_grad: Math.abs(winkel - 90) <= rechtwinklig_tol_grad || Math.abs(winkel - 270) <= rechtwinklig_tol_grad ? null : Math.round(winkel),
    });
  }
  return aus;
}

/** Point in polygon (even-odd). @param {Array<{x: number, y: number}>} p @param {number} x @param {number} y */
function innen(p, x, y) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i].y > y) !== (p[j].y > y) && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) r = !r;
  }
  return r;
}
