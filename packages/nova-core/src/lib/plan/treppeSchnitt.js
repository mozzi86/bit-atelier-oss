// 115-13 part 2 / 108-07: the stairs in the 2D section — ONE projection for the screen section (BimPlan2D `Schnitt`) and the sheet
// (vektorPlan.schnittGrafik), pattern gauben.gaubeImSchnitt. Before, no stair appeared in the 2D section (115-13-SUMMARY "Offen").
//
// The section line is the line q = 0 of the (turned) model: A-A (achse "x"/null) cuts at plan z = 0 and reads s = x; B-B (achse "z") reads
// s = z, q = −x (the turn of referenz.modellImSchnitt). Every stair body (plan/treppePlan.treppePrismen: one vertical prism per tread,
// landing plate) is
//   - CUT where its plan ring crosses q = 0: the rectangle of the cut interval × its height range (filled poché on the sheet). The stack
//     of tread rectangles gives the saw-tooth profile of the cut flight with the sloped plate under it ([ASSUMED] simplified massive stair,
//     the prisms of 3D/IFC — no finish, no separate stringer);
//   - SEEN when it lies wholly behind the section line (q < 0, [ASSUMED] viewing direction: the side of the back wall whose windows the
//     section draws in elevation): the outline of its rectangle in view weight;
//   - left out when it lies wholly in front of the section line (removed with the cut-away part of the building).
// Musterhaus review 15.12.2026 ("so sieht der Treppenlauf aus?"): a body is no longer a box from its lowest point to its top. A tread with a
// sloped soffit (unten_ring_m, the flight plate under the steps) is cut along that soffit, a seen body is the outline of its corners
// (convex hull of the vertical prism), and the pieces of one flight / the landing are merged into ONE silhouette per part
// (wandZuege.konvexeVereinigen): steps on top, the smooth sloped underside of the plate below — instead of a stack of floating boxes.
// Railings (bauteil/treppeGelaender.js) are drawn as the handrail line (nosing line + height) where the railing lies on the seen side or
// crosses the section line. Heights: absolute, from the floor the stair stands on (treppeRegeln.treppenBezug, 124-39).
//
// In:  stair records, built model (unturned), storey table, section axis. Out: {geschnitten, ansicht, handlauf} in (s_m, h_m).

import { geschosshoehe } from "../bauteil/hoehen.js";
import { treppenBezug, r3 } from "../bauteil/treppeRegeln.js";
import { gelaenderLinien } from "../bauteil/treppeGelaender.js";
import { treppeErgebnis, treppePrismen } from "./treppePlan.js";
import { schnittRahmen } from "../bauteil/schnittRahmen.js"; // 115-08: moved / turned-round section
import { konvexeVereinigen } from "../bauteil/wandZuege.js"; // Musterhaus review 15.12.2026: one silhouette per flight / landing

/**
 * @typedef {{s_m: number, h_m: number}} SchnittPkt
 * @typedef {{treppe: number|string, ring: SchnittPkt[], tiefe_m?: number}} SchnittFlaeche  tiefe_m (seen parts): distance of their
 *   nearest point behind the section line, m — the renderer draws seen parts from the farthest to the nearest (Musterhaus review 15.12.2026)
 * @typedef {{treppe: number|string, punkte: SchnittPkt[]}} SchnittLinie
 */

/**
 * Convex hull (monotone chain, counter-clockwise) of points in (s, h) as {x, z}.
 * @param {Array<{x: number, z: number}>} pts
 * @returns {Array<{x: number, z: number}>}
 */
function huelle(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.z - b.z);
  const kreuz = (/** @type {any} */ o, /** @type {any} */ a, /** @type {any} */ b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  /** @type {Array<{x: number, z: number}>} */
  const unten = [];
  for (const q of p) { while (unten.length >= 2 && kreuz(unten[unten.length - 2], unten[unten.length - 1], q) <= 1e-12) unten.pop(); unten.push(q); }
  /** @type {Array<{x: number, z: number}>} */
  const oben = [];
  for (const q of [...p].reverse()) { while (oben.length >= 2 && kreuz(oben[oben.length - 2], oben[oben.length - 1], q) <= 1e-12) oben.pop(); oben.push(q); }
  return [...unten.slice(0, -1), ...oben.slice(0, -1)];
}

/**
 * Projection of the stairs onto the section (see file head).
 * @param {any[]|null|undefined} treppen customStairs
 * @param {any} model built model (createBuildingModel, NOT turned — the slabs give the floor of each stair)
 * @param {import("../bauteil/hoehen.js").Geschosse|null|undefined} gs storey table
 * @param {"x"|"z"|null|undefined|import("../bauteil/schnittRahmen.js").SchnittRahmen} achse section axis ("z" = B-B), or the frame of a
 *   moved / turned-round section (115-08)
 * @returns {{geschnitten: SchnittFlaeche[], ansicht: SchnittFlaeche[], handlauf: SchnittLinie[]}}
 */
export function treppenImSchnitt(treppen, model, gs, achse) {
  /** @type {ReturnType<typeof treppenImSchnitt>} */
  const aus = { geschnitten: [], ansicht: [], handlauf: [] };
  const R = schnittRahmen(achse);
  const sv = R.s, qv = R.q;
  (Array.isArray(treppen) ? treppen : []).forEach((t, i) => {
    if (!t?.start) return;
    const id = t._idx ?? i;
    const lvl = Math.round(Number(t.level) || 0);
    const erg = treppeErgebnis(t, geschosshoehe(lvl, gs ?? undefined));
    const boden = treppenBezug(model, lvl, gs ?? undefined).boden_m;
    /** @type {Map<string, Array<Array<{x: number, z: number}>>>} pieces per part and kind, in (s, h) as {x, z} */
    const gruppen = new Map();
    /** @type {Map<string, number>} nearest distance behind the line per group (seen parts) */
    const tiefe = new Map();
    const sammle = (/** @type {string} */ g, /** @type {Array<{x: number, z: number}>} */ poly) => {
      if (poly.length < 3) return;
      if (!gruppen.has(g)) gruppen.set(g, []);
      /** @type {Array<Array<{x: number, z: number}>>} */ (gruppen.get(g)).push(poly);
    };
    for (const k of treppePrismen(t, erg)) {
      const qs = k.ring.map(qv), ss = k.ring.map(sv);
      // bottom height per corner: the sloped soffit where the body has one, else its flat bottom
      const unten = k.ring.map((/** @type {any} */ _, /** @type {number} */ j) => (Array.isArray(k.unten_ring_m) && k.unten_ring_m.length === k.ring.length ? k.unten_ring_m[j] : k.unten_m));
      const teil = String(k.teil || "lauf1");
      if (Math.min(...qs) < -1e-6 && Math.max(...qs) > 1e-6) {
        // the cut interval: where the ring's edges cross q = 0 (convex rings: one interval), with the soffit height there
        /** @type {Array<{s: number, u: number}>} */
        const schnitt = [];
        for (let j = 0; j < k.ring.length; j += 1) {
          const jb = (j + 1) % qs.length;
          const qa = qs[j], qb = qs[jb], sa = ss[j], sb = ss[jb];
          if (Math.abs(qa) <= 1e-6) schnitt.push({ s: sa, u: unten[j] });
          else if (qa * qb < 0) { const w = qa / (qa - qb); schnitt.push({ s: sa + (sb - sa) * w, u: unten[j] + (unten[jb] - unten[j]) * w }); }
        }
        schnitt.sort((a, b) => a.s - b.s);
        const a = schnitt[0], b = schnitt[schnitt.length - 1];
        if (schnitt.length >= 2 && b.s - a.s > 1e-4) sammle(`g|${teil}`, [{ x: a.s, z: a.u }, { x: b.s, z: b.u }, { x: b.s, z: k.oben_m }, { x: a.s, z: k.oben_m }]);
      } else if (Math.max(...qs) <= 1e-6) {
        // seen: the outline of the vertical prism = convex hull of its corners at the bottom (soffit) and at the top
        tiefe.set(`a|${teil}`, Math.min(tiefe.get(`a|${teil}`) ?? Infinity, -Math.max(...qs)));
        sammle(`a|${teil}`, huelle([...ss.map((x, j) => ({ x, z: unten[j] })), ...ss.map((x) => ({ x, z: k.oben_m }))]));
      }
    }
    for (const [g, teile] of gruppen) {
      for (const ring of konvexeVereinigen(teile)) {
        const pts = ring.map((p) => ({ s_m: r3(p.x), h_m: r3(boden + p.z) }));
        if (g.startsWith("g|")) aus.geschnitten.push({ treppe: id, ring: pts });
        else aus.ansicht.push({ treppe: id, ring: pts, tiefe_m: r3(Math.max(0, tiefe.get(g) ?? 0)) });
      }
    }
    for (const g of gelaenderLinien(t, erg)) {
      if (Math.min(...g.punkte.map(qv)) > 1e-6) continue; // wholly in front of the section line
      aus.handlauf.push({ treppe: id, punkte: g.punkte.map((p) => ({ s_m: r3(sv(p)), h_m: r3(boden + p.h + g.hoehe_m) })) });
    }
  });
  return aus;
}
