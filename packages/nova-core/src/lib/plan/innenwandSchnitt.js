// Musterhaus review 15.12.2026 ("die geschnittene Mittelwand fehlt"): the drawn walls (customWalls) in the 2D section — ONE projection for
// the screen section (BimPlan2D `Schnitt`) and the sheet (vektorPlan.schnittGrafik), the pattern of treppeSchnitt.js. Before, the
// section drew only the hull walls; an inner wall did not appear at all, neither cut nor seen.
//
// The section line is q = 0 of the section frame (schnittRahmen: A-A / B-B, moved or turned round). Every wall body (wandGeometrie, the
// rectangle plan, 3D and IFC use) between its lower edge (hoehen.unterkante: storey elevation + offset) and its top (+ wandHoehe) is
//   - CUT where its plan rectangle crosses q = 0: the cut interval in s × the height range (poché). A wall lying ON the line (the Musterhaus
//     centre wall between the flights, y 5.59–5.71 with B-B at 5.70) is cut over its whole length. Openings (customWindows with
//     wallIdx; hole = oeffnungen.lochImWand, the rule of 3D and IFC) that the line passes through are left out of the poché between
//     their sill and head. Sizes come from oeffnungsMasse (own size, else the type; a sill stated from the floor slab is converted to
//     the wall bottom) — an opening set by a click stores no size of its own (finding A-3);
//   - SEEN when it lies wholly behind the line (q < 0 — the viewing side of treppeSchnitt.js): its outline in view weight, with the
//     outlines of its openings;
//   - left out when it lies wholly in front of the line.
//
// In: walls, openings, storey table, section frame, slabs (for sills stated from the floor). Out: {geschnitten: [{wand, s0, s1, h0, h1}], ansicht: [{wand, s0, s1, h0, h1,
// oeffnungen: [{s0, s1, h0, h1}]}]} in m (s along the section, h absolute). Pure, no I/O, node-testable.

import { wandGeometrie } from "../bauteil/referenz.js";
import { unterkante, wandHoehe } from "../bauteil/hoehen.js";
import { ankerFuerWand, lochImWand, oeffnungsMasse } from "../bauteil/oeffnungen.js";
import { schnittRahmen } from "../bauteil/schnittRahmen.js";

const EPS = 1e-6;
/** @param {number} v */
const r3 = (v) => Math.round(v * 1000) / 1000 + 0;

/**
 * s-interval where a convex plan polygon crosses q = 0, or null.
 * @param {Array<{x: number, z: number}>} poly
 * @param {(p: {x: number, z: number}) => number} sv
 * @param {(p: {x: number, z: number}) => number} qv
 * @returns {[number, number]|null}
 */
function schnittIntervall(poly, sv, qv) {
  const qs = poly.map(qv), ss = poly.map(sv);
  if (!(Math.min(...qs) < -EPS && Math.max(...qs) > EPS)) {
    // lying exactly on the line with one face: counts as cut when the body touches q = 0 with an edge (rare, kept simple: no)
    return null;
  }
  /** @type {number[]} */
  const t = [];
  for (let j = 0; j < poly.length; j += 1) {
    const jb = (j + 1) % poly.length;
    const qa = qs[j], qb = qs[jb];
    if (Math.abs(qa) <= EPS) t.push(ss[j]);
    else if (qa * qb < 0) t.push(ss[j] + ((ss[jb] - ss[j]) * qa) / (qa - qb));
  }
  if (t.length < 2) return null;
  const a = Math.min(...t), b = Math.max(...t);
  return b - a > 1e-4 ? [a, b] : null;
}

/**
 * Axis-parallel rectangle minus rectangles (s × h), as disjoint rectangles.
 * @param {{s0: number, s1: number, h0: number, h1: number}} r
 * @param {Array<{s0: number, s1: number, h0: number, h1: number}>} loecher
 */
function ohneRechtecke(r, loecher) {
  let teile = [r];
  for (const l of loecher) {
    /** @type {typeof teile} */
    const neu = [];
    for (const p of teile) {
      const s0 = Math.max(p.s0, l.s0), s1 = Math.min(p.s1, l.s1), h0 = Math.max(p.h0, l.h0), h1 = Math.min(p.h1, l.h1);
      if (s1 - s0 <= 1e-6 || h1 - h0 <= 1e-6) { neu.push(p); continue; }
      if (s0 > p.s0) neu.push({ ...p, s1: s0 });
      if (s1 < p.s1) neu.push({ ...p, s0: s1 });
      if (h0 > p.h0) neu.push({ s0, s1, h0: p.h0, h1: h0 });
      if (h1 < p.h1) neu.push({ s0, s1, h0: h1, h1: p.h1 });
    }
    teile = neu;
  }
  return teile;
}

/**
 * The drawn walls in the section (see file head).
 * @param {any[]|null|undefined} waende customWalls ({_idx, a, b, level, thickness/composite, refLine, height, unterkante_versatz_m …})
 * @param {any[]|null|undefined} oeffnungen customWindows ({wallIdx, u, kind, typeId, width?, height?, sill?, bruestung_bezug?}), m
 * @param {import("../bauteil/hoehen.js").Geschosse|null|undefined} gs storey table
 * @param {"x"|"z"|null|undefined|import("../bauteil/schnittRahmen.js").SchnittRahmen} achse section axis or frame
 * @param {{huelle?: any[]|null, gezeichnet?: any[]|null}} [decken] hull slabs (model.slabs, raw model) and drawn slabs (customSlabs) — the
 *   floor under an opening whose sill is stated from it (bruestung_bezug okrd / okff), the same lookup as 3D and IFC
 * @returns {{geschnitten: Array<{wand: any, s0: number, s1: number, h0: number, h1: number}>, ansicht: Array<{wand: any, s0: number, s1: number, h0: number, h1: number, tiefe_m: number, oeffnungen: Array<{s0: number, s1: number, h0: number, h1: number}>}>}}
 *   tiefe_m: distance of the wall's nearest point behind the line (the renderer paints seen parts from far to near)
 */
export function innenwaendeImSchnitt(waende, oeffnungen, gs, achse, decken = {}) {
  const R = schnittRahmen(achse);
  const sv = R.s, qv = R.q;
  /** @type {ReturnType<typeof innenwaendeImSchnitt>} */
  const aus = { geschnitten: [], ansicht: [] };
  const geschosse = gs ?? undefined;
  for (const w of Array.isArray(waende) ? waende : []) {
    if (!w?.a || !w?.b) continue;
    const L = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    if (L < 1e-6) continue;
    const g = wandGeometrie(w);
    const h0 = unterkante(w, geschosse), H = wandHoehe(w, geschosse), h1 = h0 + H;
    if (!(H > 0)) continue;
    // openings of this wall as plan rectangles through the whole body, with their height range (absolute)
    const lochPlan = (Array.isArray(oeffnungen) ? oeffnungen : []).filter((o) => o?.wallIdx === w._idx).map((o) => {
      const u = o.u ?? L / 2;
      const punkt = { x: w.a.x + ((w.b.x - w.a.x) / L) * u, z: w.a.z + ((w.b.z - w.a.z) / L) * u };
      const anker = o.bruestung_bezug === "okrd" || o.bruestung_bezug === "okff"
        ? ankerFuerWand({ level: w.level || 0, unterkante_m: h0 }, /** @type {any} */ (geschosse), { huelle: decken.huelle || [], gezeichnet: decken.gezeichnet || [] }, punkt) : null;
      const loch = lochImWand(oeffnungsMasse(o, anker), o.u, L, H);
      if (!loch || !(loch.x1 > loch.x0) || !(loch.y1 > loch.y0)) return null;
      const p = (/** @type {number} */ u, /** @type {number} */ d) => ({ x: w.a.x + g.richtung.x * u + g.normale.x * d, z: w.a.z + g.richtung.z * u + g.normale.z * d });
      const d0 = g.versatz_m - g.dicke_m / 2 - 0.01, d1 = g.versatz_m + g.dicke_m / 2 + 0.01;
      return { poly: [p(loch.x0, d0), p(loch.x1, d0), p(loch.x1, d1), p(loch.x0, d1)], h0: h0 + loch.y0, h1: h0 + loch.y1 };
    }).filter((x) => x !== null);
    const iv = schnittIntervall(g.polygon, sv, qv);
    if (iv) {
      /** @type {Array<{s0: number, s1: number, h0: number, h1: number}>} */
      const loecher = [];
      for (const l of /** @type {any[]} */ (lochPlan)) {
        const li = schnittIntervall(l.poly, sv, qv);
        if (li) loecher.push({ s0: li[0], s1: li[1], h0: l.h0, h1: l.h1 });
      }
      for (const t of ohneRechtecke({ s0: iv[0], s1: iv[1], h0, h1 }, loecher)) aus.geschnitten.push({ wand: w, s0: r3(t.s0), s1: r3(t.s1), h0: r3(t.h0), h1: r3(t.h1) });
    } else if (Math.max(...g.polygon.map(qv)) <= EPS) {
      const ss = g.polygon.map(sv);
      const s0 = Math.min(...ss), s1 = Math.max(...ss);
      if (s1 - s0 < 1e-4) continue;
      const oe = /** @type {any[]} */ (lochPlan).map((l) => { const ls = l.poly.map(sv); return { s0: r3(Math.min(...ls)), s1: r3(Math.max(...ls)), h0: r3(l.h0), h1: r3(l.h1) }; })
        .filter((o) => o.s1 - o.s0 > 1e-3);
      aus.ansicht.push({ wand: w, s0: r3(s0), s1: r3(s1), h0: r3(h0), h1: r3(h1), tiefe_m: r3(Math.max(0, -Math.max(...g.polygon.map(qv)))), oeffnungen: oe });
    }
  }
  return aus;
}
