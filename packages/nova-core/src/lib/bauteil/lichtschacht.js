// W-1118-24 (work plan 2.5): the light well ("Lichtschacht") in front of a basement window, as PART OF THE OPENING. Before, the
// check "Öffnung unter Gelände" (massing/gelaendePruefung.js, 108-10) only told the planner that a light well was needed; there was no
// element. The well is stored on the opening record itself (no second element list, no second editor — the opening inspector edits it):
//
//   opening.lichtschacht = { tiefe_m?, breite_m?, rost? }   (optional; absent = no well, every output exactly as before)
//     tiefe_m   clear depth in front of the outer face of the wall, m (absent = LICHTSCHACHT_STANDARD.tiefe_m)
//     breite_m  clear width along the wall, m (absent = opening width + 2 × LICHTSCHACHT_STANDARD.seitlich_m)
//     rost      grating: "maschen" (mesh grating, pedestrian) | "begehbar" (walk-on, anti-lift) | "befahrbar" (drive-over)
//
// Heights (m relative to ±0,00): bottom of the clear well = sill − LICHTSCHACHT_STANDARD.unter_bruestung_m; top of the grating = the
// governing terrain (new ground, else existing — the caller passes it as a height function, which already carries the heights per
// building corner of 108-10b, gelaendeEcken.js) at the outer edge of the well, the HIGHEST of the read points (on a slope surface water
// must not run into the well). Without terrain the top is the head of the opening [ASSUMED: the well then at least frees the window].
//
// In:  the opening record, its host wall (a, b, thickness, body offset of oeffnungen.WirtWand), sizes on the wall, footprint, terrain.
// Out: lichtschachtVon (normalised record), lichtschachtKoerper (plan rings + heights), lichtschachtImSchnitt (section strips),
//      kellerfensterPruefung (warning: sill below the ground without a well). Pure, no three.js, no React.

import { aussenNormale, UNTER_GELAENDE_TOL_M } from "../massing/gelaendePruefung.js";
import { schnittRahmen } from "./schnittRahmen.js"; // 115-08: moved / turned-round section

/**
 * Defaults in m. [ASSUMED] values of a usual prefabricated light well of a one-family house (GRP or concrete, e.g. 100 × 40 cm or
 * 125 × 40 cm catalogue sizes): clear depth 0.40 m, 0.10 m wider than the window on each side, its floor 0.15 m below the sill
 * (drainage and splash water below the frame), wall and floor 0.08 m. No norm value — the real well comes from the product.
 */
export const LICHTSCHACHT_STANDARD = Object.freeze({ tiefe_m: 0.4, seitlich_m: 0.1, unter_bruestung_m: 0.15, wand_m: 0.08, rost: "maschen" });

/** Grating kinds (stored key → German label; the UI translates the label). */
export const LICHTSCHACHT_ROSTE = Object.freeze({ maschen: "Maschenrost", begehbar: "Gitterrost begehbar, abhebegesichert", befahrbar: "Gitterrost befahrbar" });

/**
 * Height above which a well is noted as deep, m. [ASSUMED] prefabricated wells reach about 1.0–1.3 m with one extension piece; deeper
 * wells need a cast-in-place shaft or an excavation — a hint for the planner, not a rule.
 */
export const LICHTSCHACHT_TIEF_M = 1.3;

const zahl = (/** @type {unknown} */ v, /** @type {number|null} */ d) => (v !== null && v !== "" && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * @typedef {{tiefe_m: number, breite_m: number|null, rost: "maschen"|"begehbar"|"befahrbar"}} Lichtschacht
 *   normalised record; breite_m null = derived from the opening width
 */

/**
 * The light well of an opening record, normalised, or null when the opening has none. `lichtschacht: true` (a bare switch) is
 * accepted as "the default well".
 * @param {any} o opening record
 * @returns {Lichtschacht|null}
 */
export function lichtschachtVon(o) {
  const l = o?.lichtschacht;
  if (!l) return null;
  const rec = typeof l === "object" ? l : {};
  const rost = rec.rost === "begehbar" || rec.rost === "befahrbar" ? rec.rost : "maschen";
  const tiefe = zahl(rec.tiefe_m, LICHTSCHACHT_STANDARD.tiefe_m);
  const breite = zahl(rec.breite_m, null);
  return { tiefe_m: Math.max(0.2, Math.min(3, /** @type {number} */ (tiefe))), breite_m: breite != null && breite > 0.2 ? Math.min(6, breite) : null, rost };
}

/** @typedef {{x: number, z: number}} PktXZ */

/**
 * @typedef {object} LichtschachtKoerper   the well as built, model metres (heights relative to ±0,00)
 * @property {number} level           storey of the opening
 * @property {PktXZ[]} innen          clear well, 4 corners (wall side first: face-left, face-right, front-right, front-left)
 * @property {PktXZ[]} aussen         outer outline incl. the well walls, 4 corners in the same order (open towards the house wall)
 * @property {PktXZ} normale          unit normal out of the building
 * @property {PktXZ} richtung         unit direction of the wall a → b
 * @property {number} tiefe_m         clear depth, m
 * @property {number} breite_m        clear width, m
 * @property {number} wand_m          wall and floor thickness, m
 * @property {number} boden_m         top of the well floor (bottom of the clear well), m
 * @property {number} oben_m          top of the grating, m
 * @property {number} hoehe_m         clear height oben − boden, m
 * @property {number|null} gelaende_m governing ground at the outer edge (highest read point), m; null without terrain
 * @property {"gelaende"|"annahme"} quelle  top from the terrain, or the head of the opening (no terrain)
 * @property {"maschen"|"begehbar"|"befahrbar"} rost
 * @property {string} [schluessel]    key of the opening it belongs to (set by the caller: "env:<level>:<edge>:<_idx>"), for GUID and tests
 */

/**
 * The built light well of one opening.
 * @param {{wand: {a: PktXZ, b: PktXZ, dicke_m: number, versatz_m?: number, level?: number}, u: number, breite_m: number,
 *   bruestung_m: number, oben_m: number, umriss?: PktXZ[]|null, hoeheFn?: ((p: PktXZ) => number)|null, schacht: Lichtschacht|null}} q
 *   wand: host wall (axis a → b, thickness and body offset from the axis towards the left normal, m); u = middle of the opening along
 *   the wall from a, m; breite_m = opening width, m; bruestung_m / oben_m = sill / head of the opening, m relative to ±0,00;
 *   umriss = footprint (decides which side is outside); hoeheFn = governing terrain, m relative to ±0,00
 * @returns {LichtschachtKoerper|null} null without a well or a usable wall
 */
export function lichtschachtKoerper({ wand, u, breite_m, bruestung_m, oben_m, umriss = null, hoeheFn = null, schacht }) {
  if (!schacht || !wand?.a || !wand?.b || ![u, breite_m, bruestung_m, oben_m].every(Number.isFinite)) return null;
  const { a, b } = wand;
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  if (!(l > 1e-9)) return null;
  const e = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  const n = aussenNormale(a, b, Array.isArray(umriss) ? umriss : []);
  if (!n) return null;
  // outer face of the wall body: the body middle lies `versatz_m` along the LEFT normal (-ez, ex) of the axis (referenz.wandGeometrie)
  const links = { x: -e.z, z: e.x };
  const flucht = (links.x * n.x + links.z * n.z) * (Number(wand.versatz_m) || 0) + Math.max(0, Number(wand.dicke_m) || 0) / 2;
  const B = schacht.breite_m ?? Math.max(0.2, breite_m) + 2 * LICHTSCHACHT_STANDARD.seitlich_m;
  const T = schacht.tiefe_m, w = LICHTSCHACHT_STANDARD.wand_m;
  const p = (/** @type {number} */ s, /** @type {number} */ t) => ({ x: a.x + e.x * (u + s) + n.x * (flucht + t), z: a.z + e.z * (u + s) + n.z * (flucht + t) });
  const innen = [p(-B / 2, 0), p(B / 2, 0), p(B / 2, T), p(-B / 2, T)];
  const aussen = [p(-B / 2 - w, 0), p(B / 2 + w, 0), p(B / 2 + w, T + w), p(-B / 2 - w, T + w)];
  const boden = bruestung_m - LICHTSCHACHT_STANDARD.unter_bruestung_m;
  // ground read at the two front corners, the front middle and the two side corners at the wall (the highest counts, see file head)
  const gelaende = typeof hoeheFn === "function"
    ? Math.max(...[aussen[0], aussen[1], aussen[2], aussen[3], p(0, T + w)].map((q) => Number(hoeheFn(q))).filter(Number.isFinite))
    : NaN;
  const mitGelaende = Number.isFinite(gelaende);
  // the grating never lies below the well floor plus 0.20 m [ASSUMED drawing limit for a window clear of the ground]
  const oben = Math.max(boden + 0.2, mitGelaende ? gelaende : oben_m);
  return {
    level: Math.round(Number(wand.level) || 0), innen, aussen, normale: n, richtung: e, tiefe_m: T, breite_m: B, wand_m: w,
    boden_m: r2(boden), oben_m: r2(oben), hoehe_m: r2(oben - boden), gelaende_m: mitGelaende ? r2(gelaende) : null,
    quelle: mitGelaende ? "gelaende" : "annahme", rost: schacht.rost,
  };
}

/** Spacing of the grating bars drawn in plan, m [ASSUMED drawing spacing, not the bar pitch of the product]. */
export const ROST_STRICH_M = 0.1;

/**
 * Plan of the well, model metres: the U-shaped body of its three walls (one simple ring, open towards the house wall), the clear well
 * and the grating as bars perpendicular to the wall every ROST_STRICH_M. Screen plan and sheet draw the same primitives.
 * @param {LichtschachtKoerper} k
 * @returns {{koerper: PktXZ[], innen: PktXZ[], rost: Array<[PktXZ, PktXZ]>}}
 */
export function lichtschachtGrundriss(k) {
  const [a0, a1, a2, a3] = k.aussen, [i0, i1, i2, i3] = k.innen;
  /** @type {Array<[PktXZ, PktXZ]>} */
  const rost = [];
  const n = Math.max(0, Math.floor(k.breite_m / ROST_STRICH_M - 1e-9));
  for (let j = 1; j <= n; j += 1) {
    const s = (k.breite_m * j) / (n + 1);
    const p = { x: i0.x + k.richtung.x * s, z: i0.z + k.richtung.z * s };
    rost.push([p, { x: p.x + k.normale.x * k.tiefe_m, z: p.z + k.normale.z * k.tiefe_m }]);
  }
  return { koerper: [a0, i0, i3, i2, i1, a1, a2, a3], innen: [i0, i1, i2, i3], rost };
}

/**
 * The light well in the section of referenz.modellImSchnitt (the rule of kaminImSchnitt): A-A ("x" / null) is the plane z = 0 with
 * s = x, B-B ("z") the plane x = 0 with s = z. Only a well the plane crosses is returned (an uncut well lies in the ground and is
 * hidden by the earth [ASSUMED]). `aussen` is the cut body (walls + floor plate below `boden_m`), `innen` the open clear well.
 * @param {LichtschachtKoerper|null|undefined} k
 * @param {"x"|"z"|null|undefined|import("./schnittRahmen.js").SchnittRahmen} achse section axis, or the frame of a moved /
 *   turned-round section (115-08)
 * @returns {{aussen: {s_von_m: number, s_bis_m: number}, innen: {s_von_m: number, s_bis_m: number}|null, h_unten_m: number,
 *   boden_m: number, oben_m: number}|null}
 */
export function lichtschachtImSchnitt(k, achse) {
  if (!k) return null;
  const R = schnittRahmen(achse);
  const quer = R.q, s = R.s;
  /** The s-interval where the plane quer = 0 crosses a convex ring, or null. */
  const spanne = (/** @type {PktXZ[]} */ ring) => {
    /** @type {number[]} */
    const treffer = [];
    for (let i = 0; i < ring.length; i += 1) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const a = quer(p), b = quer(q);
      if (Math.abs(a) < 1e-9) treffer.push(s(p));
      if ((a < -1e-9 && b > 1e-9) || (a > 1e-9 && b < -1e-9)) treffer.push(s(p) + ((s(q) - s(p)) * a) / (a - b));
    }
    return treffer.length >= 2 ? { s_von_m: Math.min(...treffer), s_bis_m: Math.max(...treffer) } : null;
  };
  const aussen = spanne(k.aussen);
  if (!aussen || aussen.s_bis_m - aussen.s_von_m < 1e-6) return null;
  const innen = spanne(k.innen);
  return { aussen, innen: innen && innen.s_bis_m - innen.s_von_m > 1e-6 ? innen : null, h_unten_m: r2(k.boden_m - k.wand_m), boden_m: k.boden_m, oben_m: k.oben_m };
}

/**
 * Check of a basement window against the ground: a sill below the governing ground WITHOUT a light well is a warning; with a well a
 * very deep well is a note. "warn", never "fail": an area well, an excavation or a sealed fixed light are lawful alternatives the model
 * does not know (liability decision, see CLAUDE.md "Checks"). The ground comparison itself is gelaendePruefung.oeffnungGegenGelaende.
 * @param {{unter_m: number|null|undefined, schacht: LichtschachtKoerper|null|undefined}} q unter_m = how far the sill lies below the
 *   ground, m (≤ 0: clear); schacht = the built well of this opening
 * @returns {{status: "pass"|"warn"|"hinweis", code: "frei"|"ohne_schacht"|"mit_schacht"|"schacht_tief", unter_m: number|null}}
 */
export function kellerfensterPruefung({ unter_m, schacht }) {
  const u = Number.isFinite(Number(unter_m)) && unter_m != null ? Number(unter_m) : null;
  if (schacht) {
    if (schacht.hoehe_m > LICHTSCHACHT_TIEF_M + 1e-9) return { status: "hinweis", code: "schacht_tief", unter_m: u };
    return { status: "pass", code: "mit_schacht", unter_m: u };
  }
  if (u != null && u > UNTER_GELAENDE_TOL_M) return { status: "warn", code: "ohne_schacht", unter_m: u };
  return { status: "pass", code: "frei", unter_m: u };
}
