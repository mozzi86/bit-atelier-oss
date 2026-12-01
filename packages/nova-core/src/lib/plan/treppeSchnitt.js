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
// Railings (bauteil/treppeGelaender.js) are drawn as the handrail line (nosing line + height) where the railing lies on the seen side or
// crosses the section line. Heights: absolute, from the floor the stair stands on (treppeRegeln.treppenBezug, 124-39).
//
// In:  stair records, built model (unturned), storey table, section axis. Out: {geschnitten, ansicht, handlauf} in (s_m, h_m).

import { geschosshoehe } from "../bauteil/hoehen.js";
import { treppenBezug, r3 } from "../bauteil/treppeRegeln.js";
import { gelaenderLinien } from "../bauteil/treppeGelaender.js";
import { treppeErgebnis, treppePrismen } from "./treppePlan.js";
import { schnittRahmen } from "../bauteil/schnittRahmen.js"; // 115-08: moved / turned-round section

/**
 * @typedef {{s_m: number, h_m: number}} SchnittPkt
 * @typedef {{treppe: number|string, ring: SchnittPkt[]}} SchnittFlaeche
 * @typedef {{treppe: number|string, punkte: SchnittPkt[]}} SchnittLinie
 */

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
    const rechteck = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ h0, /** @type {number} */ h1) =>
      [{ s_m: r3(s0), h_m: r3(boden + h0) }, { s_m: r3(s1), h_m: r3(boden + h0) }, { s_m: r3(s1), h_m: r3(boden + h1) }, { s_m: r3(s0), h_m: r3(boden + h1) }];
    for (const k of treppePrismen(t, erg)) {
      const qs = k.ring.map(qv), ss = k.ring.map(sv);
      if (Math.min(...qs) < -1e-6 && Math.max(...qs) > 1e-6) {
        // the cut interval: where the ring's edges cross q = 0 (convex rings: one interval)
        /** @type {number[]} */
        const schnitt = [];
        for (let j = 0; j < k.ring.length; j += 1) {
          const qa = qs[j], qb = qs[(j + 1) % qs.length], sa = ss[j], sb = ss[(j + 1) % ss.length];
          if (Math.abs(qa) <= 1e-6) schnitt.push(sa);
          else if (qa * qb < 0) schnitt.push(sa + ((sb - sa) * qa) / (qa - qb));
        }
        if (schnitt.length >= 2 && Math.max(...schnitt) - Math.min(...schnitt) > 1e-4) aus.geschnitten.push({ treppe: id, ring: rechteck(Math.min(...schnitt), Math.max(...schnitt), k.unten_m, k.oben_m) });
      } else if (Math.max(...qs) <= 1e-6) {
        aus.ansicht.push({ treppe: id, ring: rechteck(Math.min(...ss), Math.max(...ss), k.unten_m, k.oben_m) });
      }
    }
    for (const g of gelaenderLinien(t, erg)) {
      if (Math.min(...g.punkte.map(qv)) > 1e-6) continue; // wholly in front of the section line
      aus.handlauf.push({ treppe: id, punkte: g.punkte.map((p) => ({ s_m: r3(sv(p)), h_m: r3(boden + p.h + g.hoehe_m) })) });
    }
  });
  return aus;
}
