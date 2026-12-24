// fassadenBesonnung.js — sun and shade hours per facade of a massing body on the reference days 21.03., 21.06. and 21.12.
// (13.12.2026, PLAN-10X stage 4 / V7). Uses the app's ONE solar formula (sunPosition in ./sonnenstand.js, 75-08 MSB-1) and its
// shadow test (imSchatten) — no second formula, no dependency.
//
// A facade counts as sunlit in a time step when the sun is at least MIN_ELEVATION_GRAD high, lies in front of the facade (less than
// 90° between the facade's outward direction and the sun azimuth) and the facade midpoint is not in the shadow of a neighbouring
// building. Shade hours = daylight hours (sun above the horizon) − sunlit hours. The body does not shade its own convex facades;
// for a concave body the other wings are tested as a neighbour of full height.
//
// In:  outline in plan metres ({x, y}, y down = south at north angle 0), height m, latitude, north angle (geographic azimuth of
//      plan-up), neighbours [{points: [{x, y}], height}] in the same frame. Out: fassadenBesonnung(), STICHTAGE. Pure.
//
// [ASSUMED] 15-minute steps, true local solar time, facade judged at its midpoint 0.1 m in front of the wall and 1.5 m above the
// ground only through the shadow length (the shadow test is 2D: a point is shaded when the neighbour's shadow covers it).

import { sunPosition, imSchatten, MIN_ELEVATION_GRAD, SONNEN_PRESETS } from "@designer/lib/sonnenstand";

/** Reference days of the table (equinox, summer and winter solstice), from SONNEN_PRESETS. */
export const STICHTAGE = SONNEN_PRESETS.tage;

const SCHRITT_H = 0.25;
const RAD = Math.PI / 180;
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

/** Compass name (8 sectors) of a geographic azimuth. @param {number} az */
function richtung(az) {
  return ["N", "NO", "O", "SO", "S", "SW", "W", "NW"][Math.round((((az % 360) + 360) % 360) / 45) % 8];
}

/** Even-odd point in polygon on {x, y}. @param {Array<{x: number, y: number}>} p @param {number} x @param {number} y */
function innen(p, x, y) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i].y > y) !== (p[j].y > y) && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) r = !r;
  }
  return r;
}

/**
 * @typedef {object} FassadenZeile
 * @property {number} idx edge index of the outline
 * @property {string} richtung compass direction the facade faces (N, NO, … geographic)
 * @property {number} azimut_grad geographic azimuth of the outward normal
 * @property {number} laenge_m
 * @property {Record<string, {tag_h: number, sonne_h: number, schatten_h: number}>} tage per STICHTAGE key (21-03, 21-06, 21-12)
 */

/**
 * Sun and shade hours of every facade on the reference days.
 * @param {{poly: Array<{x: number, y: number}>, hoehe_m: number, lat: number, nordwinkel?: number,
 *          nachbarn?: Array<{points: Array<{x: number, y: number}>, height?: number}>}} e
 * @returns {FassadenZeile[]}
 */
export function fassadenBesonnung({ poly, hoehe_m, lat, nordwinkel = 0, nachbarn = [] }) {
  if (!Array.isArray(poly) || poly.length < 3) return [];
  const n = Number(nordwinkel) || 0;
  const fp = poly.map((p) => ({ x: p.x, z: p.y }));
  const schatter = (nachbarn || []).filter((b) => Array.isArray(b?.points) && b.points.length >= 3)
    .map((b) => ({ fp: b.points.map((p) => ({ x: p.x, z: p.y })), h: Number(b.height) > 0 ? Number(b.height) : 9 })); // [ASSUMED] 9 m without OSM height
  /** @type {FassadenZeile[]} */
  const zeilen = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.5) continue;
    // outward normal in plan (x right, y down): flip when the probe lies inside
    let nx = (b.y - a.y) / len, ny = -(b.x - a.x) / len;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (innen(poly, mx + nx * 0.2, my + ny * 0.2)) { nx = -nx; ny = -ny; }
    // plan azimuth of the normal (0 = plan-up, clockwise), geographic = plan + north angle
    const planAz = ((Math.atan2(nx, -ny) / RAD) + 360) % 360;
    const geoAz = (planAz + n) % 360;
    const punkt = { x: mx + nx * 0.1, z: my + ny * 0.1 };
    // the other wings of a concave body as a shading neighbour: the body without this edge's side would be complex — the whole
    // body is used; the probe lies outside it, so the body shades the point only where another wing stands between it and the sun
    const eigen = { fp, h: Number(hoehe_m) || 0 };
    /** @type {Record<string, {tag_h: number, sonne_h: number, schatten_h: number}>} */
    const tage = {};
    for (const s of STICHTAGE) {
      let tag = 0, sonne = 0;
      for (let t = 0; t < 24; t += SCHRITT_H) {
        const pos = sunPosition(lat, s.monat, t + SCHRITT_H / 2, { tagImJahr: s.tagImJahr });
        if (pos.elevation <= 0) continue;
        tag += SCHRITT_H;
        if (pos.elevation < MIN_ELEVATION_GRAD) continue;
        const diff = Math.abs((((pos.azimuth - geoAz) % 360) + 540) % 360 - 180);
        if (diff >= 90) continue;
        // imSchatten works in geographic plan axes (x east, z south): turn the sun into plan azimuth for the shadow ray
        const sPlan = { elevation: pos.elevation, azimuth: ((pos.azimuth - n) % 360 + 360) % 360 };
        if ([eigen, ...schatter].some((q) => imSchatten(punkt, q.fp, q.h, sPlan))) continue;
        sonne += SCHRITT_H;
      }
      tage[s.key] = { tag_h: r1(tag), sonne_h: r1(sonne), schatten_h: r1(tag - sonne) };
    }
    zeilen.push({ idx: i, richtung: richtung(geoAz), azimut_grad: Math.round(geoAz), laenge_m: Math.round(len * 100) / 100, tage });
  }
  return zeilen;
}
