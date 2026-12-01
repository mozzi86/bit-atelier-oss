// W-1118-08: pre-wall, installation wall, shelf wall (Vorwand / Installationswand / Ablage) — a drawn wall with its own low height
// (e.g. 1.20 m or 0.70 m). Checked at the code on 30.11.2026: the stored `height` (oberkante_bezug "absolut") already drives 3D,
// quantities (bimClassification, steckbrief via wandHoehe) and IFC; only the floor plans drew such a wall as CUT although its top
// lies below the cut plane. DIN 1356-1: what lies below the cut plane is seen from above — outline as a view line, no poché, no hatch.
// No new type and no new store field: the decision follows from the height alone.
//
// In:  wall record, storey source, cut height above the storey floor (m). Out: wandUnterSchnitt (boolean), wandOberkanteRelativ_m.

import { wandHoehe } from "./hoehen.js";

/**
 * Cut height of the floor plan above the storey floor, m. [ASSUMED] 1.10 m: the default of the BIM studio's "Schnitthöhe" field
 * (BitBimStudio cutHeight); usual practice is 1.00–1.20 m, DIN 1356-1 fixes no number.
 */
export const PLAN_SCHNITTHOEHE_M = 1.1;

const zahl = (/** @type {unknown} */ v, /** @type {number} */ d) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * Top edge of a wall above the floor of its own storey, m (lower-edge offset + height).
 * @param {any} w wall record (customWalls entry)
 * @param {import("./hoehen.js").Geschosse} [geschosse] storey table or one height in m
 * @returns {number} m
 */
export function wandOberkanteRelativ_m(w, geschosse) {
  return zahl(w?.unterkante_versatz_m, 0) + wandHoehe(w, geschosse);
}

/**
 * Does the wall end below the cut plane of the floor plan (drawn as a view line, not cut)?
 * @param {any} w wall record
 * @param {import("./hoehen.js").Geschosse} [geschosse]
 * @param {number} [schnitthoehe_m] cut height above the storey floor, m (default PLAN_SCHNITTHOEHE_M)
 * @returns {boolean}
 */
export function wandUnterSchnitt(w, geschosse, schnitthoehe_m = PLAN_SCHNITTHOEHE_M) {
  const h = zahl(schnitthoehe_m, PLAN_SCHNITTHOEHE_M);
  return wandOberkanteRelativ_m(w, geschosse) < h - 1e-9;
}
