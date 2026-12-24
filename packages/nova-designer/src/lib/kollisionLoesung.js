// Plan 2030 D6 — solution proposals per clash finding: run the line lower (below a beam), lead it around the obstacle, or cut a
// penetration (the existing request, kollisionStatus.durchbruchAusKollision). Every geometric proposal is tried on a copy of the
// network and checked with the same clash test: it is offered only when the finding disappears, and it says how many new findings
// it would create. Nothing is written here.
//
// In:  a finding and the clash inputs (netz_layer, statik_layer, columns, walls in model metres). Out: loesungenFuer(). Pure.
import { kollisionenTragwerkTga, hindernisse, segmentImPolygon } from "./kollisionTragwerkTga.js";
import { durchbruchMoeglich } from "./kollisionStatus.js";

/** Free distance between a rerouted line and the obstacle, m [ASSUMED: fixing and insulation]. */
export const ABSTAND_M = 0.05;
/** Lowest underside of a line that still counts as usable, m [ASSUMED: clear height under installations in dwellings]. */
export const LICHT_MIN_M = 2.2;
/** A detour longer than this is not proposed, m [ASSUMED]. */
export const UMWEG_MAX_M = 8;

/** @typedef {{x: number, z: number}} Pt */

const abstand = (/** @type {Pt} */ a, /** @type {Pt} */ b) => Math.hypot(b.x - a.x, b.z - a.z);
const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/**
 * A convex quadrilateral pushed outwards by d on every edge.
 * @param {Pt[]} poly @param {number} d m
 * @returns {Pt[]}
 */
function weiten(poly, d) {
  let s = 0;
  poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; s += a.x * b.z - b.x * a.z; });
  const or = s >= 0 ? 1 : -1;
  const kanten = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], l = abstand(a, b) || 1;
    const nx = (or * (b.z - a.z)) / l, nz = (-or * (b.x - a.x)) / l; // outward normal
    return { p: { x: a.x + nx * d, z: a.z + nz * d }, r: { x: b.x - a.x, z: b.z - a.z } };
  });
  return kanten.map((k, i) => {
    const v = kanten[(i + kanten.length - 1) % kanten.length];
    const den = v.r.x * k.r.z - v.r.z * k.r.x;
    if (Math.abs(den) < 1e-12) return k.p;
    const t = ((k.p.x - v.p.x) * k.r.z - (k.p.z - v.p.z) * k.r.x) / den;
    return { x: v.p.x + v.r.x * t, z: v.p.z + v.r.z * t };
  });
}

/** Edge of the polygon a boundary point lies on. @param {Pt[]} poly @param {Pt} p */
function kanteVon(poly, p) {
  let best = 0, min = Infinity;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const d = abstand(a, p) + abstand(p, b) - abstand(a, b);
    if (d < min) { min = d; best = i; }
  });
  return best;
}

/** Shorter way along the outline from a to b. @param {Pt[]} poly @param {Pt} a @param {Pt} b @returns {Pt[]} */
function aussenherum(poly, a, b) {
  const n = poly.length, i = kanteVon(poly, a), j = kanteVon(poly, b);
  const vor = [a], zurueck = [a];
  for (let k = i; k !== j; k = (k + 1) % n) vor.push(poly[(k + 1) % n]);
  for (let k = i; k !== j; k = (k + n - 1) % n) zurueck.push(poly[k]);
  vor.push(b); zurueck.push(b);
  const lang = (/** @type {Pt[]} */ w) => w.reduce((s, p, k) => (k ? s + abstand(w[k - 1], p) : 0), 0);
  return lang(vor) <= lang(zurueck) ? vor : zurueck;
}

/**
 * The line led around an obstacle, or null when an end of the line lies at the obstacle itself.
 * @param {Pt[]} points line @param {Pt[]} poly obstacle, already widened
 * @returns {{points: Pt[], mehr_m: number}|null}
 */
export function umfahrung(points, poly) {
  /** @type {Pt[]} */
  const aus = [points[0]];
  let mehr = 0, getroffen = false;
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i], q = points[i + 1], st = segmentImPolygon(p, q, poly);
    if (st && abstand(st[0], st[1]) > 1e-6) {
      if (abstand(p, st[0]) < 1e-6 || abstand(q, st[1]) < 1e-6) return null;
      const weg = aussenherum(poly, st[0], st[1]);
      mehr += weg.reduce((s, w, k) => (k ? s + abstand(weg[k - 1], w) : 0), 0) - abstand(st[0], st[1]);
      aus.push(...weg.map((w) => ({ x: r3(w.x), z: r3(w.z) })));
      getroffen = true;
    }
    aus.push(q);
  }
  return getroffen ? { points: aus, mehr_m: Math.round(mehr * 100) / 100 } : null;
}

/**
 * @typedef {{art: "tiefer"|"umlegen"|"durchbruch", netz?: any, neu?: number, hoehe_m?: number, mehr_m?: number}} Loesung
 *   netz: the netz_layer with the change; neu: findings that would newly appear; hoehe_m: new axis height; mehr_m: extra length
 */

/**
 * @param {any} f finding of kollisionenTragwerkTga
 * @param {{netz: any, statik?: any, stuetzen?: any[], waende?: any[], geschosse?: import("@core/lib/bauteil/hoehen.js").Geschosse}} quelle the same inputs the finding came from
 * @returns {Loesung[]}
 */
export function loesungenFuer(f, quelle) {
  const kante = (quelle.netz?.kanten || []).find((/** @type {any} */ k) => String(k.id) === f.kanteId);
  const h = hindernisse({ statik: quelle.statik, stuetzen: quelle.stuetzen, waende: quelle.waende, level: f.level, geschosse: quelle.geschosse })
    .find((x) => x.gegen === f.gegen && x.id === f.gegenId);
  if (!kante || !h) return [];
  const radius = f.gewerk !== "elektro" && Number(f.dn) > 0 ? Number(f.dn) / 2000 : 0.01;
  const vorher = new Set(kollisionenTragwerkTga({ ...quelle, level: null }).map((x) => x.schluessel));
  /** @param {Loesung["art"]} art @param {Record<string, any>} aenderung @param {Partial<Loesung>} werte @returns {Loesung|null} */
  const probe = (art, aenderung, werte) => {
    const netz = { ...quelle.netz, kanten: quelle.netz.kanten.map((/** @type {any} */ k) => (String(k.id) === f.kanteId ? { ...k, ...aenderung } : k)) };
    const nach = kollisionenTragwerkTga({ ...quelle, netz, level: null });
    if (nach.some((x) => x.schluessel === f.schluessel)) return null;
    return { art, netz, neu: nach.filter((x) => !vorher.has(x.schluessel)).length, ...werte };
  };
  /** @type {Loesung[]} */
  const aus = [];
  if (h.unterkante_m != null) {
    const hoehe = Math.floor((h.unterkante_m - radius - 0.02) * 100) / 100;
    const l = hoehe - radius >= LICHT_MIN_M ? probe("tiefer", { hoehe_m: hoehe }, { hoehe_m: hoehe }) : null;
    if (l) aus.push(l);
  }
  const u = umfahrung(kante.points, weiten(h.poly, radius + ABSTAND_M));
  const l = u && u.mehr_m <= UMWEG_MAX_M ? probe("umlegen", { points: u.points }, { mehr_m: u.mehr_m }) : null;
  if (l) aus.push(l);
  if (durchbruchMoeglich(f)) aus.push({ art: "durchbruch" });
  return aus;
}
