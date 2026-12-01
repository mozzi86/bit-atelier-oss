// 115-08 (W-1115-08): the position and the viewing direction of the sections A-A and B-B — ONE source for the floor-plan section
// line (screen, PDF/DXF, tracing underlay), the screen section, the section sheet, the plan set and the underlay of the section.
//
// Before 115-08 the section lay fixed through the plan origin: A-A (achse "x") on the line z = 0, B-B (achse "z") on x = 0, every
// projection reading s (position along the line) and q (across it; the seen side is q < 0) by its own `achse === "z"` switch. A
// section frame keeps that rule and adds the stored position and direction:
//   s(p) = σ · (B ? p.z : p.x)          q(p) = σ · ((B ? −p.x : p.z) − q0)      q0 = B ? −lage_m : lage_m,   σ = umgekehrt ? −1 : +1
// i.e. the plane moves to z = lage_m (A-A) or x = lage_m (B-B), and a turned-round view is the 180° rotation (s, q) → (−s, −q) — a
// rotation, no mirror, so the winding of footprints and the side of the hull reference line stay as they are. The standard frame
// (lage 0, not turned round) uses EXACTLY the old functions, so every section without the new field stays byte-identical.
//
// Stored field (BimModel record, optional, written once the line was moved or turned): `schnittLinien` =
//   { x?: { lage_m?: number (m, plan z of A-A), umgekehrt?: boolean }, z?: { lage_m?: number (m, plan x of B-B), umgekehrt?: boolean } }
// Missing = the old section through the origin, looking towards q < 0 (A-A towards −z, B-B towards +x).
//
// In: section axis, stored field, footprint (m). Out: frame objects (pure functions), the plan line with its view arrows (m).

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {{lage_m?: number, umgekehrt?: boolean}} SchnittLinieFeld  stored per axis: plane position (m) and turned-round view
 * @typedef {{x?: SchnittLinieFeld|null, z?: SchnittLinieFeld|null}} SchnittLinienFeld  model field `schnittLinien`
 * @typedef {object} SchnittRahmen
 * @property {"x"|"z"} achse  "x" = A-A (line along x), "z" = B-B (line along z)
 * @property {number} lage_m  plan coordinate of the plane across the line, m (A-A: z, B-B: x)
 * @property {boolean} umgekehrt  view turned round (looks towards the other side)
 * @property {boolean} standard  lage 0 and not turned round: the section of before 115-08
 * @property {(p: {x: number, z: number}) => number} s  position along the section line, m (left → right in the section drawing)
 * @property {(p: {x: number, z: number}) => number} q  distance from the plane, m; < 0 = the seen side behind the cut
 * @property {(s: number) => PktXZ} punkt  plan point on the section line at the position s, m
 */

/** Names of the two sections (plan label and sheet title). */
export const SCHNITT_NAMEN = Object.freeze({ x: "A-A", z: "B-B" });

/** Letter of a section at the ends of its plan line (DIN 1356-1: the same capital at both ends). */
export const SCHNITT_BUCHSTABE = Object.freeze({ x: "A", z: "B" });

/** Largest stored position, m — a guard against broken records, far beyond any building. */
const LAGE_GRENZE_M = 10000;

/**
 * True for a frame object (made by schnittRahmen) instead of a bare axis.
 * @param {any} v
 * @returns {v is SchnittRahmen}
 */
export function istSchnittRahmen(v) {
  return !!v && typeof v === "object" && typeof v.s === "function" && typeof v.q === "function";
}

/**
 * The stored line of one axis, cleaned: a finite position within ±10 km (else 0), a boolean direction.
 * @param {SchnittLinienFeld|null|undefined} feld model field `schnittLinien`
 * @param {"x"|"z"|null|undefined} achse
 * @returns {{lage_m: number, umgekehrt: boolean}}
 */
export function schnittLinieAus(feld, achse) {
  const e = feld && typeof feld === "object" ? feld[achse === "z" ? "z" : "x"] : null;
  const l = Number(e?.lage_m);
  return { lage_m: Number.isFinite(l) && Math.abs(l) <= LAGE_GRENZE_M ? l : 0, umgekehrt: e?.umgekehrt === true };
}

/**
 * The section frame of an axis at a position. A frame passed in is returned as it is, so every projection can take either the bare
 * axis of before ("x" / "z" / null) or a frame.
 * @param {"x"|"z"|null|undefined|SchnittRahmen} achse section axis, or a frame
 * @param {{lage_m?: number, umgekehrt?: boolean}|null} [linie] position (m) and direction; null = the standard section
 * @returns {SchnittRahmen}
 */
export function schnittRahmen(achse, linie = null) {
  if (istSchnittRahmen(achse)) return achse;
  const B = achse === "z";
  const l = Number(linie?.lage_m);
  const lage_m = Number.isFinite(l) ? l : 0;
  const umgekehrt = linie?.umgekehrt === true;
  const standard = lage_m === 0 && !umgekehrt;
  if (standard) {
    // the functions of before 115-08, unchanged (no "− 0", no "· 1": byte-identical numbers, no −0)
    return {
      achse: B ? "z" : "x", lage_m: 0, umgekehrt: false, standard: true,
      s: (p) => (B ? p.z : p.x), q: (p) => (B ? -p.x : p.z),
      punkt: (s) => (B ? { x: 0, z: s } : { x: s, z: 0 }),
    };
  }
  const sg = umgekehrt ? -1 : 1;
  const q0 = B ? -lage_m : lage_m;
  return {
    achse: B ? "z" : "x", lage_m, umgekehrt, standard: false,
    s: (p) => sg * (B ? p.z : p.x),
    q: (p) => sg * ((B ? -p.x : p.z) - q0),
    punkt: (s) => (B ? { x: lage_m, z: sg * s } : { x: sg * s, z: lage_m }),
  };
}

/**
 * The frame of an axis from the stored model field (the one reader of `schnittLinien` for section, sheet, plan set and underlay).
 * @param {"x"|"z"|null|undefined} achse
 * @param {SchnittLinienFeld|null|undefined} feld model field `schnittLinien`
 * @returns {SchnittRahmen}
 */
export function schnittRahmenAus(achse, feld) {
  return schnittRahmen(achse === "z" ? "z" : "x", schnittLinieAus(feld, achse));
}

/**
 * The field with one axis changed (immutable; the other axis stays as stored). A line back at the standard (0, not turned round) is
 * still written — the record says it was set.
 * @param {SchnittLinienFeld|null|undefined} feld
 * @param {"x"|"z"} achse
 * @param {{lage_m?: number, umgekehrt?: boolean}} patch position in m (plan coordinate across the line) and/or direction
 * @returns {SchnittLinienFeld}
 */
export function schnittLinieSetzen(feld, achse, patch) {
  const k = achse === "z" ? "z" : "x";
  const alt = schnittLinieAus(feld, k);
  const l = patch.lage_m !== undefined ? Number(patch.lage_m) : alt.lage_m;
  const neu = {
    lage_m: Number.isFinite(l) ? Math.round(l * 1000) / 1000 : alt.lage_m, // mm grid: no float noise in the record
    umgekehrt: patch.umgekehrt !== undefined ? patch.umgekehrt === true : alt.umgekehrt,
  };
  return { ...(feld && typeof feld === "object" ? feld : {}), [k]: neu };
}

/**
 * The range a section line may be moved in: across the footprint, `rand_m` inside its extent (a section beside the building cuts
 * nothing of it). [ASSUMED] 5 cm margin — a plane exactly on an outer face would cut the wall lengthwise.
 * @param {"x"|"z"} achse
 * @param {PktXZ[]} footprint m
 * @param {number} [rand_m] m
 * @returns {{von_m: number, bis_m: number}|null} null without a footprint
 */
export function schnittLageBereich(achse, footprint, rand_m = 0.05) {
  const fp = Array.isArray(footprint) ? footprint.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z)) : [];
  if (fp.length < 3) return null;
  const werte = fp.map((p) => (achse === "z" ? p.x : p.z));
  const a = Math.min(...werte) + rand_m, b = Math.max(...werte) - rand_m;
  return b > a ? { von_m: a, bis_m: b } : { von_m: (a + b) / 2, bis_m: (a + b) / 2 };
}

/**
 * A position clamped to schnittLageBereich.
 * @param {"x"|"z"} achse @param {number} lage_m m @param {PktXZ[]} footprint m
 * @returns {number} m
 */
export function schnittLageKlemmen(achse, lage_m, footprint) {
  const b = schnittLageBereich(achse, footprint);
  if (!b) return Number(lage_m) || 0;
  return Math.min(b.bis_m, Math.max(b.von_m, Number(lage_m) || 0));
}

/**
 * The section line in the floor plan after DIN 1356-1: the line across the footprint `ueberstand_m` beyond it on both sides, and the
 * view direction (unit vector in plan, the direction the section looks: towards the seen side q < 0). The drawers put the thick end
 * strokes, the arrows and the letters at the ends `a` and `b`.
 * @param {SchnittRahmen} rahmen
 * @param {PktXZ[]} footprint m
 * @param {number} [ueberstand_m] m beyond the footprint at both ends [ASSUMED 1,0 m: clear of the dimension chains at 0,7 m]
 * @returns {{a: PktXZ, b: PktXZ, blick: PktXZ, name: string, buchstabe: string}|null} m; null without a footprint
 */
export function schnittLinieImGrundriss(rahmen, footprint, ueberstand_m = 1) {
  const fp = Array.isArray(footprint) ? footprint.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z)) : [];
  if (fp.length < 3) return null;
  const B = rahmen.achse === "z";
  const entlang = fp.map((p) => (B ? p.z : p.x));
  const v0 = Math.min(...entlang) - ueberstand_m, v1 = Math.max(...entlang) + ueberstand_m;
  const l = rahmen.lage_m;
  const a = B ? { x: l, z: v0 } : { x: v0, z: l }, b = B ? { x: l, z: v1 } : { x: v1, z: l };
  const sg = rahmen.umgekehrt ? -1 : 1;
  // the seen side is q < 0: A-A q = σ·(z − l) → looks towards −σ·z; B-B q = σ·(l − x) → looks towards +σ·x
  const blick = B ? { x: sg, z: 0 } : { x: 0, z: -sg };
  return { a, b, blick, name: SCHNITT_NAMEN[B ? "z" : "x"], buchstabe: SCHNITT_BUCHSTABE[B ? "z" : "x"] };
}

/**
 * The plan shapes of a section line after DIN 1356-1 (one geometry for the screen plan and the PDF/DXF plan): the thin dash-dot line
 * through, the thick end strokes, an arrow at each end pointing in the view direction, the letter beside each arrow.
 * @param {SchnittRahmen} rahmen
 * @param {PktXZ[]} footprint m
 * @param {{ende_m?: number, pfeil_m?: number, ueberstand_m?: number}} [mass] lengths in m: thick end stroke (default 0,8), arrow (0,6),
 *   overhang beyond the footprint (1,0) [ASSUMED: sizes for 1:100, readable on screen and sheet]
 * @returns {{linie: [PktXZ, PktXZ], enden: Array<[PktXZ, PktXZ]>, pfeile: Array<PktXZ[]>, texte: Array<{p: PktXZ, text: string}>, blick: PktXZ,
 *   name: string}|null} m
 */
export function schnittLinieFormen(rahmen, footprint, mass = {}) {
  const g = schnittLinieImGrundriss(rahmen, footprint, mass.ueberstand_m ?? 1);
  if (!g) return null;
  const ende = mass.ende_m ?? 0.8, pfeil = mass.pfeil_m ?? 0.6;
  const len = Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z) || 1;
  const u = { x: (g.b.x - g.a.x) / len, z: (g.b.z - g.a.z) / len };
  const add = (/** @type {PktXZ} */ p, /** @type {PktXZ} */ d, /** @type {number} */ f) => ({ x: p.x + d.x * f, z: p.z + d.z * f });
  /** @type {Array<[PktXZ, PktXZ]>} */
  const enden = [[g.a, add(g.a, u, ende)], [g.b, add(g.b, u, -ende)]];
  // arrow: shaft from the line end in the view direction, closed head (filled triangle)
  const pfeile = [g.a, g.b].map((p) => {
    const spitze = add(p, g.blick, pfeil);
    const basis = add(p, g.blick, pfeil * 0.55);
    return [p, basis, add(basis, u, pfeil * 0.22), spitze, add(basis, u, -pfeil * 0.22), basis];
  });
  // letter beyond the line end, on the side of the arrow
  const texte = [
    { p: add(add(g.a, u, -0.45), g.blick, pfeil * 0.6), text: g.buchstabe },
    { p: add(add(g.b, u, 0.45), g.blick, pfeil * 0.6), text: g.buchstabe },
  ];
  return { linie: [g.a, g.b], enden, pfeile, texte, blick: g.blick, name: g.name };
}

/**
 * Cut layers of the studio's solid derivation (solidAbleitung.schnittFlaechen, x = WORLD x along an A-A line) in the frame: x becomes the
 * position s along the section. The standard frame returns the list itself.
 * @template {{ringe: Array<Array<{x: number, h: number}>>}} T
 * @param {T[]|null|undefined} flaechen
 * @param {SchnittRahmen} rahmen an A-A frame
 * @returns {T[]|null|undefined}
 */
export function schnittFlaechenImRahmen(flaechen, rahmen) {
  if (!Array.isArray(flaechen) || rahmen.standard) return flaechen;
  return flaechen.map((f) => ({ ...f, ringe: f.ringe.map((r) => r.map((p) => ({ ...p, x: rahmen.s({ x: p.x, z: rahmen.lage_m }) }))) }));
}
