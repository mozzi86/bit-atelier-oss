// moebelMass.js — own size of a placed piece of furniture (Musterhaus review 15.12.2026, item 9).
//
// A placed piece may carry its own width b and depth t in metres (a shelf of 1,15 × 0,30 instead of the catalogue 1,00 × 0,40);
// without them — or with an unusable value — the catalogue size of its type counts. Helper types like "eigen-regal-115x30" are no
// longer needed. ONE pure module, no imports: the office catalogue (@designer/lib/moebel.js), the resolved furniture of the exposé
// and the sheet (exposeMoebel.js) and the import all apply the same rule.
//
// In: a placed piece {b?, t?} and its type {b, t}. Out: the size in metres and which own values were not usable.

/** Smallest / largest own size of a placed piece in metres. [ASSUMED] 0,10 m (a slim shelf) to 10 m (a long kitchen run). */
export const MOEBEL_MASS_MIN_M = 0.1;
export const MOEBEL_MASS_MAX_M = 10;

/**
 * An own size value of a placed piece, or null when it is missing or out of MOEBEL_MASS_MIN_M … MOEBEL_MASS_MAX_M (an unusable value
 * never reaches the drawing — the catalogue size is used instead). A string with a decimal comma counts ("1,15").
 * @param {unknown} v
 * @returns {number|null} metres, rounded to millimetres
 */
export function eigenesMass(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.trim().replace(",", ".")) : Number.NaN;
  return Number.isFinite(n) && n >= MOEBEL_MASS_MIN_M && n <= MOEBEL_MASS_MAX_M ? Math.round(n * 1000) / 1000 : null;
}

/**
 * Width and depth of a placed piece: its own b / t where usable, else the size of its type.
 * @param {{b?: unknown, t?: unknown}|null|undefined} item
 * @param {{b: number, t: number}|null|undefined} typ
 * @returns {{b: number, t: number, eigen: boolean, ungueltig: Array<"b"|"t">}|null} eigen = at least one own value is used;
 *   ungueltig = the fields that carry a value which is not usable; null without a type
 */
export function masseMit(item, typ) {
  if (!typ) return null;
  const b = eigenesMass(item?.b), t = eigenesMass(item?.t);
  /** @type {Array<"b"|"t">} */
  const ungueltig = [];
  if (item?.b != null && item.b !== "" && b == null) ungueltig.push("b");
  if (item?.t != null && item.t !== "" && t == null) ungueltig.push("t");
  return { b: b ?? Number(typ.b), t: t ?? Number(typ.t), eigen: b != null || t != null, ungueltig };
}
