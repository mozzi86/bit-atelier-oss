// W-1118-07: the chimney (Kaminschacht) as ONE continuous building element — from the lowest storey up through the roof, in plan,
// 3D, section and IFC. Before, the chimney existed only as the exposé picture's head above the roof (`expose_layer.kamin`,
// exposeSzene.js, commit 0487bcbf) and as a room per storey. The record stays where it is: `expose_layer.kamin` is the ONE chimney
// of the model (no second store field, no second editor — ExposePanel edits it); this module derives the element from it.
//
// Record `expose_layer.kamin` (all lengths in m, plan coordinates of the BIM studio):
//   {x, z, b_m, t_m, ueber_first_m, material?}   as before (exposé picture)
//   von_level   storey the shaft starts on (new, optional; absent = the lowest storey of the model, i.e. the basement when there is one)
//   zuege       number of flues side by side along x (new, optional; absent = 1)
//   zug_m       clear size of one square flue (new, optional; absent = KAMIN_STANDARD.zug_m)
//
// Heights (absolute, m above ±0.00): lower edge = elevation of `von_level`; top = ridge (eaves + rise of the global roof) +
// `ueber_first_m`; without a pitched roof the building height + `ueber_first_m`.
//
// In:  the record, the built model (storeys, totalHeight), the storey table, the global roof (dachBerechnen / globalesDach result).
// Out: kaminElement (normalised element), kaminImGeschoss, kaminGrundriss (plan rectangles), kaminImSchnitt (section boxes),
//      kaminPruefung (mouth height check). Pure, no three.js, no React.

import { elevationOf } from "./hoehen.js";
import { schnittRahmen } from "./schnittRahmen.js"; // 115-08: moved / turned-round section

/**
 * Defaults in m. [ASSUMED] values of a usual single-flue system chimney of a one-family house (outer 0.40 × 0.40 m like the exposé
 * default, flue 0.20 m for a wood stove; the real flue size comes from the flue calculation DIN EN 13384-1); 0.80 m above the ridge
 * as the exposé picture had it.
 */
export const KAMIN_STANDARD = Object.freeze({ b_m: 0.4, t_m: 0.4, zug_m: 0.2, ueber_first_m: 0.8 });

/**
 * Least height of the chimney mouth above the ridge, m. CITED MFeuV § 9 Abs. 1 Nr. 1 (Muster-Feuerungsverordnung; Bavaria: FeuV
 * § 9 with the same wording): the mouths of flue systems must overtop the ridge by at least 0.40 m (roofs steeper than 20°). The
 * alternative of the rule (1 m distance from the roof surface) is not checked here.
 */
export const KAMIN_UEBER_FIRST_MIN_M = 0.4;

const zahl = (/** @type {unknown} */ v, /** @type {number} */ d) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * @typedef {{x: number, z: number, b_m: number, t_m: number, zug_m: number, zuege: number, ueber_first_m: number,
 *   von_level: number, ebenen: number[], unterkante_m: number, oberkante_m: number, first_m: number|null, material: string}} KaminElement
 *   x/z centre in plan, m; b along x, t along z, m; ebenen = the storey levels the shaft passes; heights absolute in m; first_m = ridge
 *   height the top refers to (null without a pitched roof: the building height then)
 */

/**
 * The chimney element from the record (see file head), or null when there is none or its position is not a number.
 * @param {any} rec `expose_layer.kamin`
 * @param {{model?: any, geschosse?: import("./hoehen.js").Geschosse, dach?: any}} [kontext]
 *   model: built model (storeys [{level}], totalHeight in m); geschosse: storey table or one height; dach: dachBerechnen/globalesDach result
 * @returns {KaminElement|null}
 */
export function kaminElement(rec, kontext = {}) {
  if (!rec || typeof rec !== "object" || !Number.isFinite(Number(rec.x)) || !Number.isFinite(Number(rec.z))) return null;
  const { model = null, geschosse = undefined, dach = null } = kontext;
  const levels = (Array.isArray(model?.storeys) ? model.storeys : []).map((s) => Math.round(Number(s?.level))).filter(Number.isFinite);
  const alle = levels.length ? [...new Set(levels)].sort((a, b) => a - b) : [0];
  const unten = alle[0];
  const von = Math.max(unten, Math.min(alle[alle.length - 1], Math.round(zahl(rec.von_level, unten))));
  const b = Math.max(0.1, zahl(rec.b_m, KAMIN_STANDARD.b_m)), t = Math.max(0.1, zahl(rec.t_m, KAMIN_STANDARD.t_m));
  const zuege = Math.max(1, Math.min(4, Math.round(zahl(rec.zuege, 1))));
  // a flue never eats the shell: at least 0.05 m wall on every side [ASSUMED drawing limit, not the fire-safety wall thickness]
  const zug = Math.max(0.05, Math.min(zahl(rec.zug_m, KAMIN_STANDARD.zug_m), t - 0.1, (b - 0.05 * (zuege + 1)) / zuege));
  const ueber = Math.max(0, zahl(rec.ueber_first_m, KAMIN_STANDARD.ueber_first_m));
  const first = dach && dach.ok && dach.form !== "flach" && Number.isFinite(dach.traufhoehe_m) && Number.isFinite(dach.anstieg_m)
    ? dach.traufhoehe_m + dach.anstieg_m : null;
  const gebaeude = Number.isFinite(Number(model?.totalHeight)) ? Number(model.totalHeight) : elevationOf(alle[alle.length - 1] + 1, geschosse);
  const unterkante = elevationOf(von, geschosse);
  const oberkante = Math.max(unterkante + 0.5, (first ?? gebaeude) + ueber);
  return {
    x: Number(rec.x), z: Number(rec.z), b_m: b, t_m: t, zug_m: zug, zuege, ueber_first_m: ueber, von_level: von,
    ebenen: alle.filter((l) => l >= von && elevationOf(l, geschosse) < oberkante - 1e-9),
    unterkante_m: unterkante, oberkante_m: oberkante, first_m: first, material: rec.material === "blech" ? "blech" : "putz",
  };
}

/**
 * Does the shaft pass the storey `level` (drawn in its plan)?
 * @param {KaminElement|null|undefined} k
 * @param {number} level
 * @returns {boolean}
 */
export function kaminImGeschoss(k, level) {
  return !!k && k.ebenen.includes(Math.round(Number(level)));
}

/**
 * Plan rectangles of the chimney, m: the outer body and each flue (square, side by side along x, centred).
 * @param {KaminElement} k
 * @returns {{koerper: Array<{x: number, z: number}>, zuege: Array<Array<{x: number, z: number}>>}}
 */
export function kaminGrundriss(k) {
  const re = (/** @type {number} */ cx, /** @type {number} */ cz, /** @type {number} */ b, /** @type {number} */ t) => [
    { x: cx - b / 2, z: cz - t / 2 }, { x: cx + b / 2, z: cz - t / 2 }, { x: cx + b / 2, z: cz + t / 2 }, { x: cx - b / 2, z: cz + t / 2 }];
  // flues evenly spread: equal webs between them and to the outer faces
  const steg = (k.b_m - k.zuege * k.zug_m) / (k.zuege + 1);
  const zuege = Array.from({ length: k.zuege }, (_, i) => re(k.x - k.b_m / 2 + steg * (i + 1) + k.zug_m * (i + 0.5), k.z, k.zug_m, k.zug_m));
  return { koerper: re(k.x, k.z, k.b_m, k.t_m), zuege };
}

/**
 * The chimney in the section of referenz.modellImSchnitt (as vordachImSchnitt): A-A ("x" / null) is the plane z = 0 with s = x, B-B
 * ("z") the plane x = 0 with s = z (model turned by x' = z, z' = −x). `geschnitten` when the plane crosses the body; the flues then
 * come along as open strips. [ASSUMED] like the canopy, an uncut chimney is drawn in elevation whichever side of the plane it stands.
 * @param {KaminElement|null|undefined} k
 * @param {"x"|"z"|null|undefined|import("./schnittRahmen.js").SchnittRahmen} achse section axis, or the frame of a moved /
 *   turned-round section (115-08)
 * @returns {{geschnitten: boolean, s_von_m: number, s_bis_m: number, h_unten_m: number, h_oben_m: number, zuege: Array<{s_von_m: number, s_bis_m: number}>}|null}
 */
export function kaminImSchnitt(k, achse) {
  if (!k) return null;
  const R = schnittRahmen(achse);
  const g = kaminGrundriss(k);
  const s = R.s, quer = R.q;
  const span = (/** @type {Array<{x: number, z: number}>} */ r, /** @type {(p: {x: number, z: number}) => number} */ f) => [Math.min(...r.map(f)), Math.max(...r.map(f))];
  const [q0, q1] = span(g.koerper, quer);
  const geschnitten = q0 <= 1e-9 && q1 >= -1e-9;
  const [s0, s1] = span(g.koerper, s);
  const zuege = geschnitten ? g.zuege.filter((z) => { const [a, b] = span(z, quer); return a <= 1e-9 && b >= -1e-9; }).map((z) => { const [a, b] = span(z, s); return { s_von_m: a, s_bis_m: b }; }) : [];
  return { geschnitten, s_von_m: s0, s_bis_m: s1, h_unten_m: k.unterkante_m, h_oben_m: k.oberkante_m, zuege };
}

/**
 * Check of the chimney mouth: with a pitched roof the top must overtop the ridge by KAMIN_UEBER_FIRST_MIN_M. "warn", never "fail":
 * the planner may meet the rule by the other branch (1 m from the roof surface) or by an exemption of the district chimney sweep, which
 * this model does not know — the hint must not block a drawing (liability decision, see CLAUDE.md "Checks").
 * @param {KaminElement|null|undefined} k
 * @returns {{status: "pass"|"warn"|"offen", ueber_first_m: number|null, min_m: number, norm: string}}
 */
export function kaminPruefung(k) {
  const norm = "MFeuV § 9 Abs. 1";
  if (!k || k.first_m == null) return { status: "offen", ueber_first_m: null, min_m: KAMIN_UEBER_FIRST_MIN_M, norm };
  const ueber = k.oberkante_m - k.first_m;
  return { status: ueber + 1e-9 >= KAMIN_UEBER_FIRST_MIN_M ? "pass" : "warn", ueber_first_m: ueber, min_m: KAMIN_UEBER_FIRST_MIN_M, norm };
}
