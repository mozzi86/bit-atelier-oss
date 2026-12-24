// achsgeometrie.js — reads the geometry of a route axis (Plan 2030 D3): horizontal and vertical segments as IFC 4.3 describes them →
// points, kinks, smallest radius, steepest gradient. Reading only: BIT-Atelier designs no routes.
//
// Horizontal segment: {typ, x, y, richtung, r0, r1, laenge}: start point m, start direction rad (from x, counter-clockwise), start/end
// radius m (0 = straight, + = to the left), length m. The curvature runs linearly from 1/r0 to 1/r1 — exact for LINE, CIRCULARARC and
// CLOTHOID; other transition curves (BLOSS, COSINE …) are approximated that way and reported.
// Vertical segment: {typ, s, laenge, h, g0, g1}: start station m, horizontal length m, start height m, gradients (rise/run).
//
// In: segments. Out: lagePunkt, achsPunkte, hoeheBeiStation, achsBefund. Pure.

/** @typedef {{typ: string, x: number, y: number, richtung: number, r0: number, r1: number, laenge: number}} LageElement */
/** @typedef {{typ: string, s: number, laenge: number, h: number, g0: number, g1: number}} HoehenElement */
/** @typedef {{name: string, lage: LageElement[], hoehe: HoehenElement[]}} Achse */

/** Horizontal types computed exactly. */
const EXAKT = new Set(["LINE", "CIRCULARARC", "CLOTHOID"]);
/** [ASSUMED] A jump between two segments above this is reported, m. */
export const SPRUNG_TOL_M = 0.01;
const kruemmung = (/** @type {number} */ r) => (r ? 1 / r : 0);

/**
 * Point and direction on a horizontal segment.
 * @param {LageElement} e @param {number} s distance from its start, m
 * @returns {{x: number, y: number, richtung: number}}
 */
export function lagePunkt(e, s) {
  const k0 = kruemmung(e.r0), k1 = e.laenge > 0 ? (kruemmung(e.r1) - k0) / e.laenge : 0;
  const winkel = (/** @type {number} */ u) => e.richtung + k0 * u + (k1 * u * u) / 2;
  // Simpson over steps of at most 0,1 rad turn and 10 m: below 0,1 mm for the radii of road and rail
  const n = 2 * Math.max(1, Math.ceil(s / 10), Math.ceil((Math.max(Math.abs(k0), Math.abs(k0 + k1 * s)) * s) / 0.1));
  const d = s / n;
  let x = 0, y = 0;
  for (let i = 0; i <= n; i += 1) {
    const g = i === 0 || i === n ? 1 : i % 2 ? 4 : 2, w = winkel(i * d);
    x += g * Math.cos(w); y += g * Math.sin(w);
  }
  return { x: e.x + (x * d) / 3, y: e.y + (y * d) / 3, richtung: winkel(s) };
}

/**
 * Height of the gradient line.
 * @param {HoehenElement[]} hoehe @param {number} s station, m
 * @returns {number|null} m; null outside the vertical alignment
 */
export function hoeheBeiStation(hoehe, s) {
  const e = hoehe.find((h) => s >= h.s - 1e-6 && s <= h.s + h.laenge + 1e-6);
  if (!e) return null;
  const x = s - e.s;
  if (e.typ === "CIRCULARARC" && Math.abs(e.g1 - e.g0) > 1e-9) {
    const s0 = Math.sin(Math.atan(e.g0)), s1 = Math.sin(Math.atan(e.g1)), r = e.laenge / (s1 - s0);
    return e.h + r * (Math.sqrt(1 - s0 * s0) - Math.sqrt(1 - (s0 + x / r) ** 2));
  }
  return e.h + e.g0 * x + (e.laenge > 0 ? ((e.g1 - e.g0) * x * x) / (2 * e.laenge) : 0);
}

/**
 * Points along the axis, at every segment boundary and at most `schritt` apart.
 * @param {Achse} a @param {number} [schritt] m
 * @returns {Array<{s: number, x: number, y: number, h: number|null}>} m
 */
export function achsPunkte(a, schritt = 5) {
  const out = [];
  let s0 = 0;
  for (const [i, e] of a.lage.entries()) {
    const n = e.typ === "LINE" && !a.hoehe.length ? 1 : Math.max(1, Math.ceil(e.laenge / schritt));
    for (let k = i ? 1 : 0; k <= n; k += 1) {
      const u = (e.laenge * k) / n, p = lagePunkt(e, u);
      out.push({ s: s0 + u, x: p.x, y: p.y, h: hoeheBeiStation(a.hoehe, s0 + u) });
    }
    s0 += e.laenge;
  }
  return out;
}

/**
 * Key figures and doubts of an axis.
 * @param {Achse} a
 * @returns {{laenge: number, minRadius: number|null, maxNeigung: number|null, hinweise: Array<{art: "genaehert"|"sprung"|"hoehe_kurz", s: number, wert: string}>}}
 *   laenge/minRadius/s in m, maxNeigung in percent, wert = type name or metres
 */
export function achsBefund(a) {
  /** @type {Array<{art: "genaehert"|"sprung"|"hoehe_kurz", s: number, wert: string}>} */
  const hinweise = [];
  let s = 0;
  for (const [i, e] of a.lage.entries()) {
    if (!EXAKT.has(e.typ)) hinweise.push({ art: "genaehert", s, wert: e.typ });
    s += e.laenge;
    const n = a.lage[i + 1];
    if (!n) continue;
    const p = lagePunkt(e, e.laenge), d = Math.hypot(p.x - n.x, p.y - n.y);
    if (d > SPRUNG_TOL_M) hinweise.push({ art: "sprung", s, wert: d.toFixed(3) });
  }
  const ende = a.hoehe.length ? Math.max(...a.hoehe.map((h) => h.s + h.laenge)) : null;
  if (ende !== null && ende < s - SPRUNG_TOL_M) hinweise.push({ art: "hoehe_kurz", s: ende, wert: (s - ende).toFixed(2) });
  const radien = a.lage.flatMap((e) => [e.r0, e.r1]).filter((r) => r).map(Math.abs);
  return {
    laenge: s, minRadius: radien.length ? Math.min(...radien) : null,
    maxNeigung: a.hoehe.length ? Math.max(...a.hoehe.flatMap((h) => [Math.abs(h.g0), Math.abs(h.g1)])) * 100 : null, hinweise,
  };
}
