// 115-13 part 2: the floor-plan symbol of the quarter-turn winder stair (bauteil/treppeW.js) — the same primitives and drawing rules as the
// straight flight (treppeSymbol.js) and the two-flight stair (treppeUSymbol.js): outline in view weight, every riser fine (dashed above
// the section height), a break line across the riser the section plane cuts, walking line with a circle at the antritt and an arrow at
// the austritt, label "n Stg s/a", "auf" at the antritt; in the storey above the whole stair dashed with "ab" and the slab opening.
// "auf" / "ab" / "Stg" are German drawing abbreviations of the sheet, not UI strings.
//
// In:  treppeWBerechnen result, section height (m), view, opening polygon. Out: SymbolTeil[] (m).

import { treppeWText } from "../bauteil/treppeW.js";
import { TREPPEN_SCHNITT_M } from "./treppeSymbol.js";

/** Offset of "auf" / "ab" beyond the antritt / austritt along the walking line, m. [ASSUMED] 0.25 m as treppeUSymbol.js; drawing choice. */
const WORT_ABSTAND_M = 0.25;

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {import("./treppeSymbol.js").SymbolTeil} SymbolTeil
 */

/**
 * Stair symbol of a winder stair.
 * @param {import("../bauteil/treppeW.js").TreppeWErgebnis} erg treppeWBerechnen
 * @param {{schnitt_m?: number, ansicht?: "unten"|"oben", loch?: PktXZ[]|null}} [opt] schnitt_m: section height above the floor (m);
 *   ansicht: which storey; loch: the slab opening (treppeWLoch().points) for the "oben" view
 * @returns {SymbolTeil[]}
 */
export function treppeWSymbol(erg, opt = {}) {
  const schnitt = Number(opt?.schnitt_m) > 0 ? Number(opt.schnitt_m) : TREPPEN_SCHNITT_M;
  const oben = opt?.ansicht === "oben";
  /** @type {SymbolTeil[]} */
  const out = [];
  const strichOben = oben ? "gestrichelt" : "voll";
  out.push({ art: "poly", pts: erg.umriss, strich: strichOben, gewicht: oben ? "duenn" : "ansicht" });
  for (const s of erg.stufen) out.push({ art: "linie", pts: s.vorne, strich: oben || s.hoehe_m > schnitt + 1e-9 ? "gestrichelt" : "voll", gewicht: "duenn" });
  const ll = erg.lauflinie;
  const winkelAm = (/** @type {PktXZ} */ p, /** @type {PktXZ} */ q) => (Math.atan2(q.z - p.z, q.x - p.x) * 180) / Math.PI;
  if (!oben) {
    // break line: zigzag across the tread above the first riser over the section height ([ASSUMED] 0.3 m offset as treppeSymbol.js)
    const i = erg.stufen.findIndex((s) => s.hoehe_m > schnitt + 1e-9);
    if (i >= 0 && i < erg.n - 1) {
      const u = erg.stufen[i].abstand_m + erg.a_m / 2, v = Math.min(0.3, erg.a_m);
      const m = erg.lauflinienPunkt(u), r = erg.stufen[i].vorne;
      const innen = { x: (r[0].x + erg.stufen[i + 1].vorne[0].x) / 2, z: (r[0].z + erg.stufen[i + 1].vorne[0].z) / 2 };
      const aussen = { x: (r[1].x + erg.stufen[i + 1].vorne[1].x) / 2, z: (r[1].z + erg.stufen[i + 1].vorne[1].z) / 2 };
      const davor = erg.lauflinienPunkt(Math.max(0, u - v)), danach = erg.lauflinienPunkt(Math.min(erg.laufLaenge_m, u + v));
      const versatz = (/** @type {PktXZ} */ p, /** @type {PktXZ} */ von, /** @type {PktXZ} */ nach) => ({ x: p.x + (nach.x - von.x), z: p.z + (nach.z - von.z) });
      out.push({ art: "linie", pts: [versatz(aussen, m, davor), m], strich: "voll", gewicht: "duenn" });
      out.push({ art: "linie", pts: [m, versatz(innen, m, danach)], strich: "voll", gewicht: "duenn" });
    }
    out.push({ art: "kreis", pts: [ll[0]], radius_m: Math.min(0.12, erg.breite_m / 6), gewicht: "duenn" });
  }
  for (let i = 0; i < ll.length - 2; i += 1) out.push({ art: "linie", pts: [ll[i], ll[i + 1]], strich: strichOben, gewicht: "duenn" });
  out.push({ art: "pfeil", pts: [ll[ll.length - 2], ll[ll.length - 1]], strich: strichOben, gewicht: "duenn" });
  const w1 = winkelAm(ll[0], ll[1]);
  if (!oben) {
    // label in the middle of the longer leg on the walking line (clear of the circle and "auf")
    const u = erg.lauf2_m >= erg.lauf1_m ? erg.laufLaenge_m - erg.lauf2_m / 2 : erg.lauf1_m / 2;
    const p = erg.lauflinienPunkt(u), q = erg.lauflinienPunkt(Math.min(erg.laufLaenge_m, u + 0.01));
    out.push({ art: "text", pts: [p], text: treppeWText(erg), winkel_grad: winkelAm(p, q) });
    out.push({ art: "text", pts: [{ x: ll[0].x - erg.richtung.x * WORT_ABSTAND_M, z: ll[0].z - erg.richtung.z * WORT_ABSTAND_M }], text: "auf", winkel_grad: w1 });
  } else {
    const e = ll[ll.length - 1], v = ll[ll.length - 2], l = Math.hypot(e.x - v.x, e.z - v.z) || 1;
    out.push({ art: "text", pts: [{ x: e.x - ((e.x - v.x) / l) * WORT_ABSTAND_M * 2, z: e.z - ((e.z - v.z) / l) * WORT_ABSTAND_M * 2 }], text: "ab", winkel_grad: winkelAm(v, e) });
    if (Array.isArray(opt?.loch) && opt.loch.length >= 3) out.push({ art: "poly", pts: opt.loch, strich: "gestrichelt", gewicht: "ansicht" });
  }
  return out;
}
