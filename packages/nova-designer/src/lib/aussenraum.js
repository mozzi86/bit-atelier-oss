// aussenraum.js — noise, sun and wind on the open areas around a building (Plan 2030 D4): three quick maps for the early design, no expert
// report. Every number here is a guide value.
//
// Noise, simplified after RLS-19: emission per road class (cars, two lorry classes), roads as pieces, distance, air, ground, diffraction
// over the highest single body. Left out: reflections, diffraction round the sides, gradients, junctions, road surface, noise barriers,
// terrain, rail and industry. Reflections would raise the level, so between buildings the map reads too low.
// Sun: hours on one day from the app's one solar formula (sonnenstand.js). Wind: shelter behind and speed-up at the corners of a body for
// ONE wind direction, as a factor of the undisturbed wind [ASSUMED rule of thumb, no flow simulation].
//
// Frame: {x, z} in m, z down on the plan, like fassadenBesonnung. In: points, bodies {fp, h}, roads {pts, kind}. Out: values per point. Pure.

import { punktImPolygon } from "@designer/lib/moebel";
import { imSchatten, MIN_ELEVATION_GRAD, planAzimut, sonnenrichtung, sunPosition } from "@designer/lib/sonnenstand";

/** @typedef {{x: number, z: number}} P */
/** @typedef {{fp: P[], h: number}} Koerper  footprint in m, height above ground in m */

/** Height of receiver and source above ground, m (RLS-19: outdoor living area 2 m, road 0.5 m). */
const H_EMPFANG = 2, H_QUELLE = 0.5;

/**
 * Road classes of OpenStreetMap: vehicles per day, speed km/h, lorry shares in percent (class 1 / class 2, day), share of the daily traffic
 * per hour by day and night. Shares follow RLS-19 table 2 by road type [ASSUMED: from memory, to be checked against the text]; the
 * vehicles per day are pure guesses [ASSUMED] and belong replaced by the traffic count of the municipality.
 */
export const STRASSEN_KLASSEN = Object.freeze({
  motorway: { label: "Autobahn", dtv: 50000, v: 120, p: [3, 11], pn: [10, 25], m: [0.0555, 0.014] },
  trunk: { label: "Schnellstraße", dtv: 20000, v: 100, p: [3, 7], pn: [7, 13], m: [0.0575, 0.01] },
  primary: { label: "Bundesstraße", dtv: 12000, v: 50, p: [3, 7], pn: [7, 13], m: [0.0575, 0.01] },
  secondary: { label: "Landesstraße", dtv: 7000, v: 50, p: [3, 5], pn: [5, 6], m: [0.0575, 0.01] },
  tertiary: { label: "Kreisstraße", dtv: 3500, v: 50, p: [3, 5], pn: [5, 6], m: [0.0575, 0.01] },
  unclassified: { label: "Gemeindestraße", dtv: 1000, v: 50, p: [3, 4], pn: [3, 4], m: [0.0575, 0.01] },
  residential: { label: "Wohnstraße", dtv: 500, v: 30, p: [3, 4], pn: [3, 4], m: [0.0575, 0.01] },
  living_street: { label: "Verkehrsberuhigter Bereich", dtv: 200, v: 30, p: [0, 0], pn: [0, 0], m: [0.0575, 0.01] },
  service: { label: "Zufahrt", dtv: 100, v: 30, p: [0, 0], pn: [0, 0], m: [0.0575, 0.01] },
});

/** Basic sound power per vehicle: A, B, C of RLS-19 table 3 for car, lorry class 1 and 2 [ASSUMED: from memory]. */
const FAHRZEUG = [[88, 20, 3.06], [100.3, 40, 4.33], [105.4, 50, 4.88]];

/**
 * Length-related sound power level of a road.
 * @param {string} kind OSM highway class @param {number|null|undefined} dtv vehicles per day (null = class value) @param {"tag"|"nacht"} [zeit]
 * @returns {number|null} dB(A) per metre; null for an unknown class or no traffic
 */
export function emission(kind, dtv, zeit = "tag") {
  const k = /** @type {Record<string, typeof STRASSEN_KLASSEN.primary>} */ (/** @type {unknown} */ (STRASSEN_KLASSEN))[kind];
  const menge = (dtv ?? k?.dtv ?? 0) * (k?.m[zeit === "nacht" ? 1 : 0] ?? 0);
  if (!(menge > 0)) return null;
  const [p1, p2] = zeit === "nacht" ? k.pn : k.p;
  const summe = [100 - p1 - p2, p1, p2].reduce((s, p, i) => {
    const [a, b, c] = FAHRZEUG[i], v = i ? Math.min(k.v, 80) : k.v; // lorries: at most 80 km/h
    return s + ((p / 100) * 10 ** ((a + 10 * Math.log10(1 + (v / b) ** c)) / 10)) / v;
  }, 0);
  return 10 * Math.log10(menge) + 10 * Math.log10(summe) - 30;
}

/**
 * Roads as point sources; the pieces grow with the distance from the area.
 * @param {Array<{pts: P[], kind: string}>} strassen @param {{mitte: P, dtv?: Record<string, number>, zeit?: "tag"|"nacht", reichweite?: number}} o reichweite in m
 * @returns {Array<{x: number, z: number, lw: number}>} lw = sound power level of the piece, dB(A)
 */
export function strassenQuellen(strassen, { mitte, dtv = {}, zeit = "tag", reichweite = 300 }) {
  const out = [];
  for (const s of strassen || []) {
    const l = emission(s.kind, dtv[s.kind], zeit);
    if (l === null) continue;
    for (let i = 1; i < s.pts.length; i += 1) {
      const a = s.pts[i - 1], b = s.pts[i], len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.1) continue;
      const nah = Math.hypot((a.x + b.x) / 2 - mitte.x, (a.z + b.z) / 2 - mitte.z) - len / 2;
      const n = Math.ceil(len / Math.max(5, nah / 4));
      for (let k = 0; k < n; k += 1) {
        const t = (k + 0.5) / n, q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
        if (Math.hypot(q.x - mitte.x, q.z - mitte.z) <= reichweite) out.push({ ...q, lw: l + 10 * Math.log10(len / n) });
      }
    }
  }
  return out;
}

/** First and last crossing (0..1) of the line a → b with an outline, null without. */
function durchgang(/** @type {P[]} */ fp, /** @type {P} */ a, /** @type {P} */ b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  let t0 = 2, t1 = -1;
  for (let i = 0, j = fp.length - 1; i < fp.length; j = i, i += 1) {
    const c = fp[j], ex = fp[i].x - c.x, ez = fp[i].z - c.z, n = dx * ez - dz * ex;
    if (Math.abs(n) < 1e-12) continue;
    const t = ((c.x - a.x) * ez - (c.z - a.z) * ex) / n, u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / n;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  }
  return t1 < 0 ? null : [t0, t1];
}

/** Circle round an outline, to skip bodies quickly. @param {Koerper} k */
function mitKreis(k) {
  const x = k.fp.reduce((s, p) => s + p.x, 0) / k.fp.length, z = k.fp.reduce((s, p) => s + p.z, 0) / k.fp.length;
  return { ...k, x, z, r: Math.max(...k.fp.map((p) => Math.hypot(p.x - x, p.z - z))) };
}

/** Detour of the sound over a body, m (0 = free sight). @param {ReturnType<typeof mitKreis>} k */
function umweg(/** @type {P} */ q, /** @type {P} */ e, /** @type {number} */ d, k) {
  const t = Math.max(0, Math.min(1, ((k.x - q.x) * (e.x - q.x) + (k.z - q.z) * (e.z - q.z)) / (d * d || 1)));
  if (Math.hypot(q.x + (e.x - q.x) * t - k.x, q.z + (e.z - q.z) * t - k.z) > k.r) return 0;
  const s = durchgang(k.fp, q, e);
  if (!s) return 0;
  const sicht = (/** @type {number} */ u) => H_QUELLE + (H_EMPFANG - H_QUELLE) * u;
  if (k.h <= sicht(s[0]) && k.h <= sicht(s[1])) return 0;
  return Math.hypot(d * s[0], k.h - H_QUELLE) + d * (s[1] - s[0]) + Math.hypot(d * (1 - s[1]), k.h - H_EMPFANG) - Math.hypot(d, H_EMPFANG - H_QUELLE);
}

/**
 * Attenuation on the way (RLS-19: distance, air, ground or screen). Without a screen checked against the worked BASt test task "road with
 * free propagation" (Bartolomaeus/Schade, DAGA 2021); the screen term [ASSUMED: from memory].
 * @param {number} s distance m @param {number} hm mean height of the path above ground m @param {number} [z] detour over a screen m
 * @returns {number} dB
 */
export function daempfung(s, hm, z = 0) {
  const boden = Math.max(0, 4.8 - (hm / s) * (34 + 600 / s));
  const schirm = z > 0 ? 10 * Math.log10(3 + 80 * z) : 0; // without the weather term Kw (≈ 1 below 100 m)
  return 20 * Math.log10(s) + 10 * Math.log10(2 * Math.PI) + s / 200 + Math.max(boden, schirm);
}

/** Level of one piece at the receiver, dB(A). @param {number} lw @param {number} d ground distance m @param {number} z detour m */
const anteil = (lw, d, z) => lw - daempfung(Math.max(1, Math.hypot(d, H_EMPFANG - H_QUELLE)), (H_QUELLE + H_EMPFANG) / 2, z);

/**
 * Everything the neighbours decide, computed once; afterwards only the own bodies change (needed for hundreds of variants).
 * @param {{punkte: P[], quellen?: ReturnType<typeof strassenQuellen>, nachbarn?: Koerper[], lat?: number|null, nordwinkel?: number, tagImJahr?: number}} e
 *   lat in degrees, nordwinkel = geographic azimuth of plan-up, tagImJahr default 80 = 21 March
 */
export function umfeld({ punkte, quellen = [], nachbarn = [], lat = null, nordwinkel = 0, tagImJahr = 80 }) {
  const nb = nachbarn.filter((k) => k.fp.length >= 3 && k.h > 0).map(mitKreis);
  const sonnen = [];
  if (lat !== null) for (let h = 0.25; h < 24; h += 0.5) {
    const s = sunPosition(lat, 1, h, { tagImJahr });
    if (s.elevation >= MIN_ELEVATION_GRAD) sonnen.push({ elevation: s.elevation, azimuth: planAzimut(s.azimuth, nordwinkel) });
  }
  return {
    punkte, quellen, nachbarn: nb, nordwinkel, mitSonne: lat !== null,
    frei: punkte.map((p) => !nb.some((k) => punktImPolygon(p.x, p.z, k.fp))),
    z: punkte.map((p) => quellen.map((q) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return nb.reduce((m, k) => Math.max(m, umweg(q, p, d, k)), 0); })),
    sonnen: punkte.map((p) => sonnen.filter((s) => !nb.some((k) => imSchatten(p, k.fp, k.h, s)))),
  };
}

/** Wind factor at a point. @param {P} p @param {Array<ReturnType<typeof mitKreis>>} alle @param {P} u unit vector towards where the wind comes from */
function windFaktor(p, alle, u) {
  let schutz = 1, zug = 0;
  for (const k of alle) {
    const weit = 8 * k.h, s = durchgang(k.fp, p, { x: p.x + u.x * weit, z: p.z + u.z * weit });
    if (s) { schutz = Math.min(schutz, 0.35 + 0.65 * s[0]); continue; } // [ASSUMED] 35 % right behind, undisturbed after 8 heights
    const quer = k.fp.map((q) => ({ q, a: q.z * u.x - q.x * u.z })).sort((a, b) => a.a - b.a);
    const breite = quer[quer.length - 1].a - quer[0].a, r = Math.min(k.h, breite);
    const d = Math.min(...[quer[0], quer[quer.length - 1]].map(({ q }) => Math.hypot(q.x - p.x, q.z - p.z)));
    if (d < r) zug += 0.4 * Math.min(1, k.h / 25) * (1 - d / r); // [ASSUMED] corner flow grows with the height, +40 % from 25 m
  }
  return schutz < 1 ? schutz : 1 + Math.min(0.6, zug); // two corners facing each other (gap) add up
}

/**
 * Noise, sun and wind at the points for given own bodies.
 * @param {ReturnType<typeof umfeld>} u @param {Koerper[]} koerper own bodies @param {{windAus_grad?: number}} [o] geographic wind direction, 240 = WSW [ASSUMED main wind]
 * @returns {Array<{laerm: number|null, sonne: number|null, wind: number}|null>} dB(A), hours, factor; null inside a building
 */
export function aussenraum(u, koerper, { windAus_grad = 240 } = {}) {
  const eigene = koerper.filter((k) => k.fp.length >= 3 && k.h > 0).map(mitKreis), alle = [...u.nachbarn, ...eigene];
  const w = sonnenrichtung(planAzimut(windAus_grad, u.nordwinkel));
  return u.punkte.map((p, i) => {
    if (!u.frei[i] || eigene.some((k) => punktImPolygon(p.x, p.z, k.fp))) return null;
    const energie = u.quellen.reduce((s, q, j) => {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      return s + 10 ** (anteil(q.lw, d, eigene.reduce((m, k) => Math.max(m, umweg(q, p, d, k)), u.z[i][j])) / 10);
    }, 0);
    return {
      laerm: energie > 0 ? 10 * Math.log10(energie) : null,
      sonne: u.mitSonne ? u.sonnen[i].filter((s) => !eigene.some((k) => imSchatten(p, k.fp, k.h, s))).length / 2 : null,
      wind: windFaktor(p, alle, w),
    };
  });
}

/**
 * Class limits, light → dark = little → much. Noise 55 dB(A) = orientation value for general residential areas by day (DIN 18005 suppl. 1);
 * sun 2 h on 21 March = BRE 209 for gardens; wind factors [ASSUMED].
 */
export const KARTEN = Object.freeze({
  laerm: { label: "Lärm", einheit: "dB(A)", grenzen: [50, 55, 60, 65] },
  sonne: { label: "Sonnenstunden", einheit: "h", grenzen: [1, 2, 4, 6] },
  wind: { label: "Wind", einheit: "× freier Wind", grenzen: [0.6, 0.8, 1.01, 1.2] },
});
/** Five steps of one blue, light → dark (checked with the ordinal test: lightness steps and contrast on white). */
export const KARTEN_FARBEN = Object.freeze(["#84b9f3", "#519ced", "#257de0", "#1757ac", "#0e3d7e"]);

/** Class 0..4 of a value. @param {keyof typeof KARTEN} art @param {number} wert */
export const klasse = (art, wert) => KARTEN[art].grenzen.filter((g) => wert >= g).length;

/**
 * Shares of the open area that decide: up to 55 dB(A), at least 2 h sun, faster than the undisturbed wind.
 * @param {ReturnType<typeof aussenraum>} werte
 * @returns {{laermAnteil: number|null, sonneAnteil: number|null, windAnteil: number|null}} percent; null without data
 */
export function kennwerteAussen(werte) {
  const frei = werte.flatMap((w) => w ?? []);
  const anteilVon = (/** @type {"laerm"|"sonne"|"wind"} */ k, /** @type {(v: number) => boolean} */ f) => {
    const v = frei.flatMap((w) => w[k] ?? []);
    return v.length ? Math.round((v.filter(f).length / v.length) * 100) : null;
  };
  return { laermAnteil: anteilVon("laerm", (v) => v <= 55), sonneAnteil: anteilVon("sonne", (v) => v >= 2), windAnteil: anteilVon("wind", (v) => v > 1.01) };
}

/**
 * Cell centres of an area.
 * @param {P[]} flaeche outline, m @param {number} [proSeite] cells along the longer side
 * @returns {{zelle: number, punkte: P[]}} zelle = cell size in m (at least 1)
 */
export function raster(flaeche, proSeite = 32) {
  const xs = flaeche.map((p) => p.x), zs = flaeche.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), b = Math.max(...xs) - x0, t = Math.max(...zs) - z0;
  const zelle = Math.max(1, Math.max(b, t) / proSeite), punkte = [];
  for (let z = z0 + zelle / 2; z < z0 + t; z += zelle) for (let x = x0 + zelle / 2; x < x0 + b; x += zelle) if (punktImPolygon(x, z, flaeche)) punkte.push({ x, z });
  return { zelle, punkte };
}
