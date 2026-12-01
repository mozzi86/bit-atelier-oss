// The building against the ground along its outline (W-1118-23, rest of 108-10; user 22.11.2026: "Geländelinie in den Ansichten,
// sichtbarer Kellersockel je Seite, daraus … Außentreppe und Stufenzahl"). Three questions of a house on a slope:
//   1. Where does the ground meet each facade? → the terrain line of an elevation (fassadenProfil).
//   2. How much of the basement / plinth shows on each side? → the visible plinth between the ground and ±0,00 (sockelJeSeite).
//   3. Does the entrance need an outside stair, and how many steps? → aussentreppeBedarf.
// The governing ground is passed as a height function in model metres (new ground where modelled, else existing — gelaendeEbenen.js),
// heights relative to ±0,00.
//
// Elevation frames: "sued" = the south facade, seen by a viewer standing south and looking north. s = position on the drawing from
// left to right (m), t = depth towards the viewer (m). Model axes: x east, z south.
//
// In: footprint, wall points, entrance sizes in m, height function. Out: plain numbers / point lists in m. Pure, no DOM.
import { aussenNormale } from "./gelaendePruefung.js";

/** @typedef {{x: number, z: number}} PktXZ */
/** @typedef {(p: PktXZ) => number} HoeheFn  terrain height at a model point, m relative to ±0,00 */
/** @typedef {"sued"|"ost"|"nord"|"west"} Richtung */

/** The four elevations in the order of a plan set (south first: usually the garden or street side of a German site plan). */
export const ANSICHT_RICHTUNGEN = /** @type {ReadonlyArray<Richtung>} */ (Object.freeze(["sued", "ost", "nord", "west"]));

/** Distance in front of the facade where the ground of the elevation is read, m [ASSUMED: just clear of the plaster base, closer than the 0,50 m of the opening check]. */
export const FASSADE_ABSTAND_M = 0.1;
/** Sampling step along a facade, m [ASSUMED: fine against a 1-m raster]. */
export const FASSADE_SCHRITT_M = 0.25;
/** Ground drawn beyond the building on both sides of an elevation, m (the 3 m of the section, vektorPlan.schnittGrafik). */
export const FASSADE_UEBERSTAND_M = 3;
/** Below this the ground counts as level with ±0,00 at a wall, m [ASSUMED: raster rounding; the same 1 cm as UNTER_GELAENDE_TOL_M]. */
export const SOCKEL_TOL_M = 0.01;
/**
 * Outside stair defaults, m — the values of the exposé picture (exposeSzene.js AUSSENTREPPE_STANDARD: 15 / 30 cm, landing 1,50 m;
 * DIN 18065 allows 14–19 / 26–37 cm for a building entrance; 2 · 15 + 30 = 60 cm meets the step rule 59–65 cm), so the drawing and
 * the picture count the same steps. Landing 1,50 m deep = the turning space in front of a door (DIN 18040-2). [ASSUMED] landing at
 * least 1,50 m wide and 0,40 m wider than the door on each side.
 */
export const AUSSENTREPPE = Object.freeze({ podest_tiefe_m: 1.5, steigung_m: 0.15, auftritt_m: 0.3, min_breite_m: 1.5, seitlich_m: 0.4 });
/** A threshold up to this height needs no step, m (DIN 18040-2 4.3.3.1: unavoidable thresholds at most 2 cm). */
export const SCHWELLE_OHNE_STUFE_M = 0.02;

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * The frame of an elevation: unit vector towards the viewer (d) and to the right on the drawing (r), both in plan.
 * @param {Richtung} richtung
 * @returns {{d: PktXZ, r: PktXZ, s: (p: PktXZ) => number, t: (p: PktXZ) => number, punkt: (s: number, t: number) => PktXZ}}
 */
export function ansichtRahmen(richtung) {
  /** @type {Record<Richtung, PktXZ>} */
  const D = { sued: { x: 0, z: 1 }, nord: { x: 0, z: -1 }, ost: { x: 1, z: 0 }, west: { x: -1, z: 0 } };
  const d = D[richtung] || D.sued;
  // the viewer looks along f = −d; to their right lies r = (−f.z, f.x) = (d.z, −d.x): south view r = east, north view r = west,
  // east view r = north (−z), west view r = south (+z)
  const r = { x: d.z, z: -d.x };
  return {
    d, r,
    s: (p) => p.x * r.x + p.z * r.z,
    t: (p) => p.x * d.x + p.z * d.z,
    punkt: (s, t) => ({ x: r.x * s + d.x * t, z: r.z * s + d.z * t }),
  };
}

/**
 * Front-most depth of the outline at a drawing position s (the facade the viewer sees there), or null outside the outline.
 * @param {PktXZ[]} fp footprint @param {ReturnType<typeof ansichtRahmen>} R @param {number} s
 * @returns {number|null} t in m
 */
export function vorderkanteBei(fp, R, s) {
  let best = null;
  for (let i = 0; i < fp.length; i += 1) {
    const a = fp[i], b = fp[(i + 1) % fp.length];
    const sa = R.s(a), sb = R.s(b), ta = R.t(a), tb = R.t(b);
    if ((s < Math.min(sa, sb) - 1e-9) || (s > Math.max(sa, sb) + 1e-9)) continue;
    const t = Math.abs(sb - sa) < 1e-9 ? Math.max(ta, tb) : ta + ((tb - ta) * (s - sa)) / (sb - sa);
    if (best == null || t > best) best = t;
  }
  return best;
}

/**
 * Terrain line of an elevation: the ground just in front of the visible facade at every drawing position, continued
 * FASSADE_UEBERSTAND_M beyond the building along the front line of its outer corners.
 * @param {PktXZ[]} umriss footprint in model metres
 * @param {HoeheFn|null} hoeheFn terrain (null → empty)
 * @param {Richtung} richtung
 * @param {{ueberstand_m?: number, schritt_m?: number, abstand_m?: number}} [opt]
 * @returns {{punkte: Array<{s_m: number, h_m: number}>, von_m: number, bis_m: number}|null} s in m on the drawing, h m relative to ±0,00;
 *   von_m / bis_m = the building's extent on the drawing; null without outline or terrain
 */
export function fassadenProfil(umriss, hoeheFn, richtung, { ueberstand_m = FASSADE_UEBERSTAND_M, schritt_m = FASSADE_SCHRITT_M, abstand_m = FASSADE_ABSTAND_M } = {}) {
  if (!Array.isArray(umriss) || umriss.length < 3 || typeof hoeheFn !== "function") return null;
  const R = ansichtRahmen(richtung);
  const ss = umriss.map(R.s);
  const von = Math.min(...ss), bis = Math.max(...ss);
  const schritt = schritt_m > 0 ? schritt_m : FASSADE_SCHRITT_M;
  const stellen = new Set([von - ueberstand_m, bis + ueberstand_m, ...ss.map((v) => r2(v))]);
  for (let v = von - ueberstand_m; v < bis + ueberstand_m; v += schritt) stellen.add(Math.round(v * 1000) / 1000);
  const punkte = [...stellen].sort((a, b) => a - b).map((s) => {
    const sk = Math.min(bis - 1e-6, Math.max(von + 1e-6, s));
    const t = vorderkanteBei(umriss, R, sk) ?? 0;
    return { s_m: r2(s), h_m: r2(hoeheFn(R.punkt(s, t + abstand_m))) };
  });
  return { punkte, von_m: von, bis_m: bis };
}

/**
 * Compass side a facade faces (8 sectors), from its outward normal; x east, z south.
 * @param {PktXZ} n unit normal @returns {string} "N", "NO", "O", "SO", "S", "SW", "W", "NW"
 */
export function himmelsrichtung(n) {
  const grad = ((Math.atan2(n.x, -n.z) * 180) / Math.PI + 360) % 360;
  return ["N", "NO", "O", "SO", "S", "SW", "W", "NW"][Math.round(grad / 45) % 8];
}

/**
 * Visible plinth per side of the outline: the ground in front of each outer wall against the ground floor level (±0,00, or `okff_m`).
 * Where the ground lies below it, the basement wall (or the foundation of a house without one) shows between the ground and ±0,00 —
 * the "Kellersockel"; where it lies above, the wall is buried (moisture protection, sealing up to 15 cm above ground — a hint).
 * @param {PktXZ[]} umriss footprint, m
 * @param {HoeheFn|null} hoeheFn governing terrain
 * @param {{okff_m?: number, abstand_m?: number, schritt_m?: number}} [opt] okff_m: level the plinth reaches up to, m (default 0 = ±0,00)
 * @returns {Array<{kante: number, himmel: string, laenge_m: number, gelaende_min_m: number, gelaende_max_m: number, sockel_min_m: number,
 *   sockel_max_m: number, ueberOkff_m: number}>} sockel_* = visible plinth height (≥ 0), m; ueberOkff_m = how far the ground rises above
 *   the level somewhere on this side (0 = nowhere), m; empty without outline or terrain
 */
export function sockelJeSeite(umriss, hoeheFn, { okff_m = 0, abstand_m = FASSADE_ABSTAND_M, schritt_m = 0.5 } = {}) {
  if (!Array.isArray(umriss) || umriss.length < 3 || typeof hoeheFn !== "function") return [];
  const out = [];
  for (let i = 0; i < umriss.length; i += 1) {
    const a = umriss[i], b = umriss[(i + 1) % umriss.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const n = aussenNormale(a, b, umriss);
    if (!n || !(l > 1e-6)) continue;
    const k = Math.max(1, Math.ceil(l / schritt_m));
    const h = [];
    for (let j = 0; j <= k; j += 1) {
      const t = j / k;
      h.push(hoeheFn({ x: a.x + (b.x - a.x) * t + n.x * abstand_m, z: a.z + (b.z - a.z) * t + n.z * abstand_m }));
    }
    const lo = Math.min(...h), hi = Math.max(...h);
    out.push({
      kante: i, himmel: himmelsrichtung(n), laenge_m: r2(l), gelaende_min_m: r2(lo), gelaende_max_m: r2(hi),
      sockel_min_m: r2(Math.max(0, okff_m - hi)), sockel_max_m: r2(Math.max(0, okff_m - lo)),
      ueberOkff_m: hi > okff_m + SOCKEL_TOL_M ? r2(hi - okff_m) : 0,
    });
  }
  return out;
}

/**
 * Risers of an outside stair from the height it climbs: whole risers of at most `steigung_m` (the rule of exposeSzene.aussentreppeStufen,
 * repeated here because @core must not import the picture module; both read the same AUSSENTREPPE values).
 * @param {number} hoehe_m landing top above the ground at the foot, m @param {number} [steigung_m]
 * @returns {{stufen: number, steigung_m: number}} risers (the last one is the landing edge), exact riser height, m
 */
export function treppenStufen(hoehe_m, steigung_m = AUSSENTREPPE.steigung_m) {
  const h = Math.max(0, Number(hoehe_m) || 0);
  const n = Math.max(1, Math.ceil(h / steigung_m - 1e-6));
  return { stufen: n, steigung_m: h > 0 ? h / n : steigung_m };
}

/**
 * @typedef {object} TreppenBedarf
 * @property {boolean} noetig            the threshold lies more than SCHWELLE_OHNE_STUFE_M above the ground in front of the door
 * @property {number} hoehe_m             landing top (threshold) above the ground at the foot of the stair, m (≤ 0: ground at or above)
 * @property {number} stufen              risers incl. the landing edge (0 when not needed)
 * @property {number} steigung_m          exact riser height, m
 * @property {number} auftritt_m          tread, m
 * @property {number} podest_tiefe_m      landing depth in front of the door, m
 * @property {number} lauf_m              run of the treads beyond the landing, m
 * @property {number} breite_m            width of landing and flight, m
 * @property {number} gelaendeFuss_m      ground at the foot, m relative to ±0,00
 * @property {number} ueberSchwelle_m     how far the ground in front of the door rises ABOVE the threshold (0 = not), m
 * @property {Array<{ecken: PktXZ[], unten_m: number, oben_m: number}>} koerper  landing and one block per tread, plan corners in m,
 *   bottom / top m relative to ±0,00 (for the elevation: each block projects to a rectangle)
 */

/**
 * Outside stair in front of an entrance door: the landing at threshold level, then treads outwards down to the ground. The foot is found
 * like the exposé does it: count risers from the ground at the landing edge, read the ground where that many treads end, count again.
 * @param {{a: PktXZ, b: PktXZ, u: number, breite_m: number, schwelle_m: number, umriss: PktXZ[], hoeheFn: HoeheFn}} q
 *   a/b = wall of the door, m; u = middle of the door along the wall from a, m; breite_m = door width, m; schwelle_m = threshold height, m
 *   relative to ±0,00
 * @returns {TreppenBedarf|null} null without a usable wall or terrain
 */
export function aussentreppeBedarf({ a, b, u, breite_m, schwelle_m, umriss, hoeheFn }) {
  const n = a && b ? aussenNormale(a, b, umriss) : null;
  if (!n || typeof hoeheFn !== "function" || ![u, breite_m, schwelle_m].every(Number.isFinite)) return null;
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  const e = { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
  const { podest_tiefe_m: pod, auftritt_m: auf, steigung_m: stMax } = AUSSENTREPPE;
  const breite = Math.max(AUSSENTREPPE.min_breite_m, breite_m + 2 * AUSSENTREPPE.seitlich_m);
  const xz = (/** @type {number} */ sv, /** @type {number} */ dv) => ({ x: a.x + e.x * sv + n.x * dv, z: a.z + e.z * sv + n.z * dv });
  // ground directly in front of the door (worst case of both jambs and the middle, as the opening check reads it)
  const vorTuer = Math.max(...[u - breite_m / 2, u, u + breite_m / 2].map((sv) => hoeheFn(xz(sv, FASSADE_ABSTAND_M))));
  let { stufen, steigung_m } = treppenStufen(schwelle_m - hoeheFn(xz(u, pod)), stMax);
  const fuss = hoeheFn(xz(u, pod + (stufen - 1) * auf));
  ({ stufen, steigung_m } = treppenStufen(schwelle_m - fuss, stMax));
  const hoehe = schwelle_m - fuss;
  const noetig = hoehe > SCHWELLE_OHNE_STUFE_M;
  const ueber = vorTuer > schwelle_m + SOCKEL_TOL_M ? r2(vorTuer - schwelle_m) : 0;
  /** @type {TreppenBedarf["koerper"]} */
  const koerper = [];
  if (noetig) {
    const u0 = u - breite / 2, u1 = u + breite / 2;
    const block = (/** @type {number} */ d0, /** @type {number} */ d1, /** @type {number} */ oben) =>
      koerper.push({ ecken: [xz(u0, d0), xz(u1, d0), xz(u1, d1), xz(u0, d1)], unten_m: r2(Math.min(fuss, oben) - 0.2), oben_m: r2(oben) });
    block(0, pod, schwelle_m);
    for (let i = 1; i < stufen; i += 1) block(pod + (i - 1) * auf, pod + i * auf, schwelle_m - i * steigung_m);
  }
  return {
    noetig, hoehe_m: r2(hoehe), stufen: noetig ? stufen : 0, steigung_m: Math.round(steigung_m * 1000) / 1000, auftritt_m: auf,
    podest_tiefe_m: pod, lauf_m: noetig ? r2((stufen - 1) * auf) : 0, breite_m: r2(breite), gelaendeFuss_m: r2(fuss), ueberSchwelle_m: ueber, koerper,
  };
}
