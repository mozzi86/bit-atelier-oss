// Glazing of windows — the ONE reader of glazing values (124-11, W-1118-20) and of the fall-protecting fixed lower glazing of the
// floor-to-ceiling window type (124-10, W-1118-04).
//
// 124-11: until now every WINDOW_TYPES entry carried a fixed Ug 1.1 / g 0.6 (double glazing) and the room climate read that type value.
// Now the values come in three layers, field by field:
//   1. the opening itself: `ug` (W/(m²·K)), `u_wert` (= Uw of the whole window, W/(m²·K); the existing data-sheet field of 107-08, so the
//      data sheet, the IFC Pset_WindowCommon and this reader share one value) and `g` (total solar energy transmittance, 0 … 1);
//   2. the project default: the optional model field `verglasung` = {ug?, uw?, g?} of the BIM record (written by the studio);
//   3. VERGLASUNG_STANDARD (triple glazing, [ASSUMED]).
// A value that is missing, not a number, not positive (or g above 1, a U-value above MAX_U_GLAS) falls through to the next layer.
// The `g`/`ug` of WINDOW_TYPES stay in the table (old records, the type list) but are no longer read for building physics.
//
// 124-10: the window type "raumhochFest" (buildingModel.js WINDOW_TYPES, `festUnten: true`) is a floor-to-ceiling element whose lower
// part is fixed glazing up to the fall-protection height; a transom (Riegel) separates it from the opening sash above. The height is a
// parameter per opening (`absturzhoehe`, m); without one it follows the fall height of the storey (absturzHoeheStandard).
//
// In:  opening records, fall heights in m. Out: plain numbers and objects; pure, no I/O, no React, no three.
import { windowTypeById } from "../buildingModel.js";

/**
 * Fall height in m up to which the lower fall-protection height applies.
 * Source: BayBO Art. 36 Abs. 4 (railings/parapets: at least 0.90 m, from 12 m fall height at least 1.10 m); the other state building
 * codes use the same 12 m step (MBO § 38 Abs. 4). [ASSUMED] Bavaria as the building code of the project (user decision 124-10).
 */
export const ABSTURZ_FALLHOEHE_GRENZE_M = 12;
/** Fall-protection height in m up to 12 m fall height (BayBO Art. 36 Abs. 4). [ASSUMED] default per window, editable per opening. */
export const ABSTURZ_HOEHE_BIS_12_M = 0.9;
/** Fall-protection height in m above 12 m fall height (BayBO Art. 36 Abs. 4). [ASSUMED] default per window, editable per opening. */
export const ABSTURZ_HOEHE_UEBER_12_M = 1.1;

/** Norm reference written into hint and IFC: fall-protecting glazing, category A (glazing without a load-bearing railing in front). */
export const ABSTURZ_NORM = "DIN 18008-4";

/** @param {any} v @returns {number|null} a positive finite number, else null */
const positiv = (v) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null; };

/**
 * Project default glazing when the project states none: triple insulating glazing.
 * [ASSUMED] Ug 0.6 W/(m²·K), Uw 0.8 W/(m²·K), g 0.50 — usual values of a triple glazing with warm edge (user decision 124-11: the client
 * wants triple glazing in the whole house; guide values, no product proof). Way to a proven value: the window manufacturer's declaration
 * of performance (Ug per EN 673, Uw per EN ISO 10077-1, g per EN 410).
 * @type {Readonly<{ug: number, uw: number, g: number}>}
 */
export const VERGLASUNG_STANDARD = Object.freeze({ ug: 0.6, uw: 0.8, g: 0.5 });

/** Upper bound in W/(m²·K) for a typed U-value (single glazing ~5.8; above is a typo) — same bound as SteckbriefFelder MAX_U_WERT. */
export const MAX_U_GLAS = 10;

/** @param {any} v @returns {number|null} a U-value in (0, MAX_U_GLAS] W/(m²·K), else null */
const uWert = (v) => { const n = positiv(v); return n != null && n <= MAX_U_GLAS ? n : null; };
/** @param {any} v @returns {number|null} a g-value in (0, 1], else null */
const gWert = (v) => { const n = positiv(v); return n != null && n <= 1 ? n : null; };

/**
 * @typedef {"oeffnung"|"projekt"|"standard"} VerglasungsQuelle  where a value came from
 * @typedef {{ug: number, uw: number, g: number, quelle: {ug: VerglasungsQuelle, uw: VerglasungsQuelle, g: VerglasungsQuelle}}} Verglasung
 */

/**
 * The project default of the glazing: the stored model field over VERGLASUNG_STANDARD, field by field.
 * @param {any} feld model field `verglasung` ({ug?, uw?} in W/(m²·K), {g?} as a fraction 0 … 1); anything else = none
 * @returns {Verglasung} Ug and Uw in W/(m²·K), g as a fraction, with the origin of each value
 */
export function projektVerglasung(feld) {
  const p = feld && typeof feld === "object" ? feld : {};
  const ug = uWert(p.ug), uw = uWert(p.uw), g = gWert(p.g);
  return {
    ug: ug ?? VERGLASUNG_STANDARD.ug, uw: uw ?? VERGLASUNG_STANDARD.uw, g: g ?? VERGLASUNG_STANDARD.g,
    quelle: { ug: ug != null ? "projekt" : "standard", uw: uw != null ? "projekt" : "standard", g: g != null ? "projekt" : "standard" },
  };
}

/**
 * Glazing values of one opening: its own `ug` / `u_wert` (Uw) / `g` first, then the project default, then VERGLASUNG_STANDARD.
 * The one reader for room climate, building physics and the IFC export (124-11).
 * @param {any} o opening record (customWindows / envOpenings / autoOpenings entry); null = the project default alone
 * @param {any} [projektFeld] model field `verglasung`
 * @returns {Verglasung} Ug and Uw in W/(m²·K), g as a fraction, with the origin of each value
 */
export function verglasungVon(o, projektFeld = null) {
  const p = projektVerglasung(projektFeld);
  const ug = uWert(o?.ug), uw = uWert(o?.u_wert), g = gWert(o?.g);
  return {
    ug: ug ?? p.ug, uw: uw ?? p.uw, g: g ?? p.g,
    quelle: { ug: ug != null ? "oeffnung" : p.quelle.ug, uw: uw != null ? "oeffnung" : p.quelle.uw, g: g != null ? "oeffnung" : p.quelle.g },
  };
}

/**
 * True when glazing values were stated anywhere (project field or the opening's own `ug` / `u_wert` / `g`). The IFC export writes its
 * glazing property set only then, so a model that never touched the glazing exports byte-identically (rule of 107-08: guide values
 * are not published as properties).
 * @param {any} o opening record
 * @param {any} [projektFeld] model field `verglasung`
 * @returns {boolean}
 */
export function verglasungGesetzt(o, projektFeld = null) {
  const q = verglasungVon(o, projektFeld).quelle;
  return q.ug !== "standard" || q.uw !== "standard" || q.g !== "standard";
}

/**
 * Default fall-protection height for a fall height (BayBO Art. 36 Abs. 4: 0.90 m, from 12 m fall height 1.10 m).
 * @param {number|null|undefined} fallhoehe_m fall height in m (height of the floor above the ground below the window); unknown = 0
 * @returns {number} m
 */
export function absturzHoeheStandard(fallhoehe_m) {
  const f = Number(fallhoehe_m);
  return Number.isFinite(f) && f > ABSTURZ_FALLHOEHE_GRENZE_M ? ABSTURZ_HOEHE_UEBER_12_M : ABSTURZ_HOEHE_BIS_12_M;
}

/**
 * True for a window of a type with fixed lower glazing (WINDOW_TYPES `festUnten`, 124-10). An unknown type id is not one (windowTypeById
 * would fall back to the first type).
 * @param {any} o opening record
 * @returns {boolean}
 */
export function istFestverglasungUnten(o) {
  if (o?.kind !== "window") return false;
  const ty = windowTypeById(o?.typeId);
  return ty.id === o?.typeId && /** @type {any} */ (ty).festUnten === true;
}

/**
 * @typedef {object} Festverglasung  fixed lower glazing of a floor-to-ceiling window
 * @property {number} absturzhoehe_m  fall-protection height in m above the bottom edge of the opening
 * @property {"oeffnung"|"standard"} quelle  own value of the opening or the default of the fall height
 * @property {number|null} riegel_m  height of the transom in m above the bottom edge of the opening; null = none (the transom would not
 *   lie inside the element with 5 cm frame at either end — the element is then fixed glazing over its whole height)
 * @property {number} fallhoehe_m  fall height the default was taken from, m
 * @property {string} norm  ABSTURZ_NORM
 */

/**
 * Fixed lower glazing of an opening (124-10): the fall-protection height (own `absturzhoehe`, else absturzHoeheStandard of the fall
 * height) and the transom height within the opening. [ASSUMED] the height is measured from the bottom edge of the opening (the type
 * stands on the floor, sill 0); with a floor build-up the user sets the sill anchor to OKFF (bruestung_bezug) so the opening bottom is
 * the finished floor. The caller passes the fall height: since 108-04 the floor level minus the lowest governing ground in front of the
 * window (gelaendePruefung.fallhoeheVorOeffnung — terrain per building corner, 108-10b, or the sandbox); without terrain, or for an
 * inner wall, [ASSUMED] the height of the wall bottom above ±0.00 (terrain at ±0.00).
 * @param {any} o opening record
 * @param {{h: number}} masse sizes of the opening (oeffnungsMasse; `h` height in m)
 * @param {number|null} [fallhoehe_m] fall height in m
 * @returns {Festverglasung|null} null for every other opening
 */
export function festverglasungUnten(o, masse, fallhoehe_m = 0) {
  if (!istFestverglasungUnten(o)) return null;
  const eigen = positiv(o?.absturzhoehe);
  const f = Number.isFinite(Number(fallhoehe_m)) ? Number(fallhoehe_m) : 0;
  const absturz = eigen ?? absturzHoeheStandard(f);
  const h = Number(masse?.h) || 0;
  // a transom only where it lies inside the element; a 5 cm frame at either end must stay free
  const riegel = absturz > 0.05 && absturz < h - 0.05 ? absturz : null;
  return { absturzhoehe_m: absturz, quelle: eigen != null ? "oeffnung" : "standard", riegel_m: riegel, fallhoehe_m: f, norm: ABSTURZ_NORM };
}
