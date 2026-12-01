// D-115-44 (plan 115-10): the demolition line "x — x — x" — the ONE place that turns the outline of an element marked "Abbruch"
// (renovation status, 89-04 / statusDarstellung.js) into crosses along that outline. Before, demolition was only told apart by a
// dashed outline ("6 3") and its yellow colour; in black and white and for colour-blind readers the dash alone is ambiguous
// (slabs and roofs are dashed too, 117-07 contrast table: demolition 1.43 on the model ground). The convention of the German
// building-permit drawings (BauVorlV Anlage "Zeichen", common office practice) is a line with crosses [ASSUMED: the exact
// symbol per state regulation was not at hand; x on the outline at a regular pitch is the usual reading].
//
// The crosses are plain line segments in the SAME unit as the input points (metres in the plan), so every writer draws them the
// way it draws any other line: the screen plan (BimPlan2D, SVG), the vector PDF and the DXF (planGrafik / schnittGrafik primitives
// on the layer "abbruch", DXF A_ABBRUCH). The dashed outline itself stays (statusDarstellung `strich`), the crosses sit on it.
//
// In:  outline points {x, z} (metres), pitch and cross size (metres; or mm on paper plus the scale).
// Out: Array<[p, q]> line segments, two per cross. Pure, no I/O.

/**
 * Pitch and size of the crosses on paper in mm [ASSUMED: 8 mm pitch reads as "x — x — x" at arm's length and leaves room for the
 * dash "6 3" between two crosses; 1.6 mm arm length ≈ the text height series 1.8 of DIN EN ISO 3098 — clearly smaller than the
 * 2.5 mm labels, larger than a dash gap]. A short outline still gets one cross (never a demolished wall without its mark).
 * @type {Readonly<{abstand_mm: number, groesse_mm: number}>}
 */
export const ABBRUCH_KREUZ_MM = Object.freeze({ abstand_mm: 8, groesse_mm: 1.6 });

/** Renovation status that is drawn with crosses. */
export const ABBRUCH_STATUS = "abbruch";

/**
 * True when an element of this status gets the demolition line.
 * @param {string|null|undefined} status renovation status (statusDarstellung keys)
 * @returns {boolean}
 */
export function istAbbruch(status) {
  return status === ABBRUCH_STATUS;
}

/**
 * Crosses along a polyline or polygon, evenly spread over its length: n = max(1, round(length / pitch)) crosses at the middles of
 * n equal pieces, each cross turned 45° against the edge it sits on (so it reads as "x" on any wall direction).
 * @param {ReadonlyArray<{x: number, z: number}>} pts outline points, metres (any unit — the result has the same)
 * @param {{abstand: number, groesse: number, geschlossen?: boolean}} o abstand = pitch along the outline, groesse = length of one
 *   arm of the cross (both in the unit of the points, > 0); geschlossen (default true) = the last point connects back to the first
 * @returns {Array<[{x: number, z: number}, {x: number, z: number}]>} two segments per cross; [] for fewer than two points, a zero
 *   length or invalid sizes
 */
export function abbruchKreuze(pts, { abstand, groesse, geschlossen = true }) {
  if (!Array.isArray(pts) || pts.length < 2 || !(abstand > 0) || !(groesse > 0)) return [];
  /** @type {Array<{a: {x: number, z: number}, b: {x: number, z: number}, l: number}>} */
  const kanten = [];
  const n = pts.length;
  for (let i = 0; i < (geschlossen && n > 2 ? n : n - 1); i += 1) {
    const a = pts[i], b = pts[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l > 1e-9 && Number.isFinite(l)) kanten.push({ a, b, l });
  }
  const gesamt = kanten.reduce((s, k) => s + k.l, 0);
  if (!(gesamt > 0)) return [];
  const anzahl = Math.max(1, Math.round(gesamt / abstand));
  const schritt = gesamt / anzahl;
  const h = groesse / 2;
  /** @type {Array<[{x: number, z: number}, {x: number, z: number}]>} */
  const out = [];
  let ki = 0, vorher = 0; // edge index and the outline length before it
  for (let j = 0; j < anzahl; j += 1) {
    const s = (j + 0.5) * schritt;
    while (ki < kanten.length - 1 && vorher + kanten[ki].l < s) { vorher += kanten[ki].l; ki += 1; }
    const k = kanten[ki];
    const t = Math.min(1, Math.max(0, (s - vorher) / k.l));
    const p = { x: k.a.x + t * (k.b.x - k.a.x), z: k.a.z + t * (k.b.z - k.a.z) };
    const dx = (k.b.x - k.a.x) / k.l, dz = (k.b.z - k.a.z) / k.l; // along the edge
    const nx = -dz, nz = dx; // across the edge
    // the two arms: edge direction turned by +45° and -45° (unit vectors), half the arm length to each side
    const u = { x: (dx + nx) * Math.SQRT1_2 * h, z: (dz + nz) * Math.SQRT1_2 * h };
    const v = { x: (dx - nx) * Math.SQRT1_2 * h, z: (dz - nz) * Math.SQRT1_2 * h };
    out.push([{ x: p.x - u.x, z: p.z - u.z }, { x: p.x + u.x, z: p.z + u.z }]);
    out.push([{ x: p.x - v.x, z: p.z - v.z }, { x: p.x + v.x, z: p.z + v.z }]);
  }
  return out;
}

/**
 * Crosses for a drawing at a scale: pitch and size from ABBRUCH_KREUZ_MM (mm on paper) converted to metres in the model.
 * @param {ReadonlyArray<{x: number, z: number}>} pts outline points, metres
 * @param {number} massstab scale denominator (100 = 1:100); invalid → 100
 * @param {{geschlossen?: boolean}} [o]
 * @returns {Array<[{x: number, z: number}, {x: number, z: number}]>} segments in metres
 */
export function abbruchKreuzeImMassstab(pts, massstab, { geschlossen = true } = {}) {
  const m = Number(massstab) > 0 ? Number(massstab) : 100;
  const k = m / 1000; // metres in the model per mm on paper
  return abbruchKreuze(pts, { abstand: ABBRUCH_KREUZ_MM.abstand_mm * k, groesse: ABBRUCH_KREUZ_MM.groesse_mm * k, geschlossen });
}
