// Privileged border buildings (Grenzgaragen, carports, ancillary buildings) in the setback check of the site plan.
//
// Rule (verified 12.11.2026 on gesetze-bayern.de, BayBO Art. 6 Abs. 7, version in force since the 2025 amendment):
//   S. 1 Nr. 1: garages incl. their ancillary rooms, covered underground-garage ramps, lifts to underground garages and
//   buildings without habitable rooms and fireplaces are allowed IN setback areas and WITHOUT own setback areas — also
//   when not built on the border — with a mean wall height up to 3 m and a total length per plot border of 9 m
//   (roofs > 45° add a third, > 70° fully; gable faces ignored up to 45°).
//   S. 2: the length of such buildings that do not keep the setback depth towards the plot borders must not exceed
//   15 m on one plot in total.
//   Art. 6 Abs. 3 Nr. 3: setback areas may overlap buildings that are allowed in setback areas.
// Study, not proof: the wall height comes from the block (wandhoehe_m, else storeys × storey height); the roof addition
// of Nr. 1 is not modelled (blocks have no roof) — [ASSUMED] flat/low roof. B-Plan rules can override (Art. 6 Abs. 5 S. 2).
//
// In:  blocks (with `rolle`), their corners, their setback strips (with conflict against the plot), the plot polygon.
// Out: per privileged-role block {privilegiert, gruende, wandhoehe_m, laengeJeGrenze}, plus the sums.

/** Limits of BayBO Art. 6 Abs. 7 (m). */
export const BAYBO_ART6_ABS7 = Object.freeze({ wandhoeheMax_m: 3, jeGrenzeMax_m: 9, gesamtMax_m: 15, quelle: "BayBO Art. 6 Abs. 7" });

/** Block roles that may be privileged. Anything else (main building, empty) never is. */
export const PRIVILEG_ROLLEN = Object.freeze(["garage", "carport", "nebenanlage"]);

/** @param {any} rolle @returns {boolean} */
export const istPrivilegRolle = (rolle) => PRIVILEG_ROLLEN.includes(String(rolle || ""));

import { punktInPoly } from "./baurecht.js";

/** @typedef {{x: number, y: number}} P */

/**
 * Does this wall really not keep the setback depth? The strip check of baurecht.js counts a strip whose corner lies ON
 * the boundary as a conflict — the side walls of a garage built on the border would then count with their full length.
 * Here the far edge is tested 1 cm inside its ends: only a strip that reaches beyond the boundary counts.
 * @param {{pts: P[], conflict: boolean|null}} s strip [a, b, b', a']
 * @param {P[]} grenze
 */
function reichtUeberGrenze(s, grenze) {
  if (s.conflict !== true) return false;
  const [, , b2, a2] = s.pts;
  const l = Math.hypot(b2.x - a2.x, b2.y - a2.y) || 1, ux = (b2.x - a2.x) / l, uy = (b2.y - a2.y) / l, d = Math.min(0.01, l / 4);
  const proben = [{ x: a2.x + ux * d, y: a2.y + uy * d }, { x: b2.x - ux * d, y: b2.y - uy * d }, { x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2 }];
  return proben.some((p) => !punktInPoly(p, grenze));
}

/** Distance point → segment, m. */
function abstandZurStrecke(/** @type {P} */ p, /** @type {P} */ a, /** @type {P} */ b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * @typedef {{privilegiert: boolean|null, gruende: Array<"wandhoehe"|"jeGrenze"|"gesamt"|"ohneGrenze">, wandhoehe_m: number, laengeJeGrenze: Record<string, number>}} Privileg
 */

/**
 * Which privileged-role blocks qualify. Blocks are taken in the given order; a block that would push a sum over
 * a limit does not qualify (it keeps the normal setback check and is reported with its reason).
 * @param {{bloecke: Array<{id: string, geschosse: number, rolle?: string|null, wandhoehe?: number|null}>, streifen: Record<string, Array<{pts: P[], conflict: boolean|null}>>, grenze: P[]|null, geschossHoehe: number, grenzen?: typeof BAYBO_ART6_ABS7}} q
 * @returns {{je: Record<string, Privileg>, summeJeGrenze: Record<string, number>, gesamt_m: number}}
 */
export function grenzbebauungPruefen({ bloecke, streifen, grenze, geschossHoehe, grenzen = BAYBO_ART6_ABS7 }) {
  const pruefbar = Array.isArray(grenze) && grenze.length >= 3;
  /** @type {Record<string, Privileg>} */
  const je = {};
  /** @type {Record<string, number>} */
  const summeJeGrenze = {};
  let gesamt = 0;
  const eps = 1e-6;
  for (const k of bloecke) {
    if (!istPrivilegRolle(k.rolle)) continue;
    const wandhoehe_m = Number(k.wandhoehe) > 0 ? Number(k.wandhoehe) : Math.max(1, Number(k.geschosse) || 1) * geschossHoehe;
    if (!pruefbar) { je[k.id] = { privilegiert: null, gruende: ["ohneGrenze"], wandhoehe_m, laengeJeGrenze: {} }; continue; }
    /** @type {Record<string, number>} */
    const laengeJeGrenze = {};
    for (const s of streifen[k.id] || []) {
      if (!reichtUeberGrenze(s, /** @type {P[]} */ (grenze))) continue;
      const [a, b] = s.pts;
      const mitte = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      let beste = 0, bestD = Infinity;
      for (let i = 0; i < /** @type {P[]} */ (grenze).length; i++) {
        const g = /** @type {P[]} */ (grenze);
        const d = abstandZurStrecke(mitte, g[i], g[(i + 1) % g.length]);
        if (d < bestD) { bestD = d; beste = i; }
      }
      laengeJeGrenze[beste] = (laengeJeGrenze[beste] || 0) + Math.hypot(b.x - a.x, b.y - a.y);
    }
    /** @type {Privileg["gruende"]} */
    const gruende = [];
    if (wandhoehe_m > grenzen.wandhoeheMax_m + eps) gruende.push("wandhoehe");
    if (Object.entries(laengeJeGrenze).some(([e, l]) => (summeJeGrenze[e] || 0) + l > grenzen.jeGrenzeMax_m + eps)) gruende.push("jeGrenze");
    const summe = Object.values(laengeJeGrenze).reduce((s, l) => s + l, 0);
    if (gesamt + summe > grenzen.gesamtMax_m + eps) gruende.push("gesamt");
    const privilegiert = gruende.length === 0;
    if (privilegiert) {
      for (const [e, l] of Object.entries(laengeJeGrenze)) summeJeGrenze[e] = (summeJeGrenze[e] || 0) + l;
      gesamt += summe;
    }
    const r = (/** @type {number} */ v) => Math.round(v * 100) / 100;
    je[k.id] = { privilegiert, gruende, wandhoehe_m: r(wandhoehe_m), laengeJeGrenze: Object.fromEntries(Object.entries(laengeJeGrenze).map(([e, l]) => [e, r(l)])) };
  }
  return { je, summeJeGrenze, gesamt_m: Math.round(gesamt * 100) / 100 };
}
