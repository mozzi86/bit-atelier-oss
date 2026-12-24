// Wall runs in plan (Musterhaus review 15.12.2026): walls WITHOUT a build-up (thickness only — verschneidung.js rule 1 leaves them as
// rectangles) are drawn as joined runs instead of one rectangle each. Before, an L corner of two 11.5 cm walls meeting on their centre
// lines kept a notch of d/2 at the outer corner, and at a T or X joint the outline of one wall ran through the other.
//
// Rule (documented, fixed):
//  1. Joint: an end of wall W within FANG_M of an end of another wall P of the same group (L joint; also three or more walls meeting)
//     joins P; of several candidates the most perpendicular one wins. A collinear neighbour (|sin| < PARALLEL_SIN) is no joint. Ends
//     on the axis or face of a wall (T joint) need no extension: the union below closes them.
//  2. At a joint the end of W is extended along its axis and clipped at the FAR face of P (the face of P away from W's body). With two
//     perpendicular walls this gives exactly the outer corner of both outer faces, for any two thicknesses (24/11.5 included — the 3D
//     corner filler, a square of the thickest wall, would stand out of the thin wall there); oblique corners close on P's far face.
//  3. The extended bodies are made disjoint in input order (each minus the ones before, convex half-plane cuts of formGeometrie.js) —
//     the FILL pieces per wall, no double area (a translucent look would otherwise show the overlap) — and the pieces of one group are
//     merged into outline rings by edge cancellation (randRinge below: an edge two pieces share drops out, the rest is chained into
//     rings — a closed run such as the hull of a house gives its outer AND its inner ring; verschneidung.umrisse cannot make a hole and
//     left the last wall of a closed run as a ring of its own, with a line across the poché at both its ends). Groups never merge: the caller puts walls of a different look (status,
//     appearance, rule colour) into different groups, so the line between existing and new walls stays.
//
// In: entries {schluessel, wand, gruppe} (wall records in m with a, b, thickness/composite, refLine; level is ignored — pass one storey).
// Out: {koerper: Map schluessel → the extended body (one convex polygon per wall, bodies of a joint overlap — for drawing one fill per
// wall), flaechen: Map schluessel → disjoint convex pieces (areas), ringe: [{gruppe, pts}]}. Pure, no I/O, node-testable.

import { wandGeometrie } from "./referenz.js";
import { halbebenenVon, PARALLEL_SIN } from "./wandEbenen.js";
import { inKonvex, ohneKonvex, flaecheSigniert } from "../formGeometrie.js";

/** Capture distance of an L joint in m. [ASSUMED] 0.3 m = the corner filler tolerance (referenz.js eckfueller). */
export const FANG_M = 0.3;

/** @typedef {{x: number, z: number}} P */
/** @typedef {{schluessel: string, wand: any, gruppe?: string}} Eintrag */

/** @param {P} a @param {P} b */
const abstand = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** @param {number} v */
const rund = (v) => Math.round(v * 1e9) / 1e9 + 0; // + 0: no −0 in the output

/**
 * Body of a wall with its joined ends extended and clipped (rule 2) — one convex polygon.
 * @param {Eintrag} e
 * @param {Eintrag[]} gruppe the entries of its group
 * @returns {P[]}
 */
function verlaengerterKoerper(e, gruppe) {
  const w = e.wand, g = wandGeometrie(w);
  /** @type {Array<{nx: number, nz: number, c: number}>} */
  const schnitte = [];
  let a = w.a, b = w.b;
  for (const ende of /** @type {const} */ (["a", "b"])) {
    const p = w[ende], anders = ende === "a" ? w.b : w.a;
    let best = null, bestSin = PARALLEL_SIN;
    for (const o of gruppe) {
      if (o === e || !o.wand?.a || !o.wand?.b) continue;
      if (abstand(p, o.wand.a) > FANG_M && abstand(p, o.wand.b) > FANG_M) continue;
      const go = wandGeometrie(o.wand);
      const sin = Math.abs(g.richtung.x * go.richtung.z - g.richtung.z * go.richtung.x);
      if (sin > bestSin + 1e-9) { best = go; bestSin = sin; }
    }
    if (!best) continue;
    // far face of the partner: W's body (its other end, shifted by the offset) lies on side s of the partner's body centre line
    const n = best.normale, m = best.koerperMitte;
    const seite = (anders.x + g.normale.x * g.versatz_m - m.x) * n.x + (anders.z + g.normale.z * g.versatz_m - m.z) * n.z;
    const s = seite >= 0 ? 1 : -1;
    schnitte.push({ nx: -s * n.x, nz: -s * n.z, c: best.dicke_m / 2 - s * (n.x * m.x + n.z * m.z) });
    // long enough to reach the far face at any angle above PARALLEL_SIN, then clipped there
    const lang = best.dicke_m / bestSin + FANG_M + g.dicke_m;
    const d = ende === "a" ? -1 : 1;
    const q = { x: p.x + g.richtung.x * lang * d, z: p.z + g.richtung.z * lang * d };
    if (ende === "a") a = q; else b = q;
  }
  const poly = wandGeometrie({ ...w, a, b }).polygon;
  if (!schnitte.length) return poly;
  return inKonvex(poly, schnitte)[0] || poly;
}

/** Same point within this distance (m) — far below drawing precision, above the 1e-9 rounding of the pieces. */
const EPS_M = 1e-7;

/**
 * Outline rings of disjoint convex pieces (rule 3): every edge is split at the corners of other pieces lying on it, an edge that two
 * pieces share (opposite directions, the pieces oriented alike) drops out, the remaining edges are chained into rings and collinear
 * corners removed.
 * @param {P[][]} teile
 * @returns {P[][]}
 */
export function randRinge(teile) {
  const stuecke = teile.filter((t) => t.length >= 3).map((t) => (flaecheSigniert(t) >= 0 ? t : [...t].reverse()));
  const ecken = stuecke.flat();
  const key = (/** @type {P} */ p) => `${Math.round(p.x / EPS_M)},${Math.round(p.z / EPS_M)}`;
  /** @type {Map<string, P>} */
  const punktVon = new Map();
  /** @type {Map<string, number>} directed edge "a>b" → count */
  const kanten = new Map();
  for (const t of stuecke) {
    for (let i = 0; i < t.length; i += 1) {
      const a = t[i], b = t[(i + 1) % t.length];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      if (l2 < EPS_M * EPS_M) continue;
      // corners of other pieces on this edge (strictly between a and b)
      const auf = ecken.map((p) => ({ p, u: ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2 }))
        .filter(({ p, u }) => u > 1e-9 && u < 1 - 1e-9 && Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / Math.sqrt(l2) < EPS_M)
        .sort((x, y) => x.u - y.u).map((x) => x.p);
      const kette = [a, ...auf, b];
      for (let k = 0; k < kette.length - 1; k += 1) {
        const ka = key(kette[k]), kb = key(kette[k + 1]);
        if (ka === kb) continue;
        punktVon.set(ka, kette[k]); punktVon.set(kb, kette[k + 1]);
        const rueck = `${kb}>${ka}`;
        if (kanten.get(rueck)) kanten.set(rueck, /** @type {number} */ (kanten.get(rueck)) - 1);
        else kanten.set(`${ka}>${kb}`, (kanten.get(`${ka}>${kb}`) || 0) + 1);
      }
    }
  }
  /** @type {Map<string, string[]>} start → ends */
  const weiter = new Map();
  for (const [k, n] of kanten) for (let i = 0; i < n; i += 1) {
    const [a, b] = k.split(">");
    if (!weiter.has(a)) weiter.set(a, []);
    /** @type {string[]} */ (weiter.get(a)).push(b);
  }
  /** @type {P[][]} */
  const ringe = [];
  for (const start of [...weiter.keys()]) {
    while ((weiter.get(start) || []).length) {
      const ring = [start];
      let akt = /** @type {string} */ (/** @type {string[]} */ (weiter.get(start)).pop());
      for (let schritte = 0; akt !== start && schritte < 100000; schritte += 1) {
        ring.push(akt);
        const n = weiter.get(akt);
        if (!n?.length) break; // open chain: cannot happen for disjoint closed pieces; kept as drawn
        akt = /** @type {string} */ (n.pop());
      }
      const pts = ring.map((k) => /** @type {P} */ (punktVon.get(k)));
      // drop collinear corners
      for (let geaendert = true; geaendert && pts.length > 3;) {
        geaendert = false;
        for (let i = 0; i < pts.length && pts.length > 3; i += 1) {
          const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
          const kreuz = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x), l = Math.hypot(c.x - a.x, c.z - a.z) || 1;
          if (Math.abs(kreuz) / l < EPS_M) { pts.splice(i, 1); geaendert = true; i -= 1; }
        }
      }
      if (pts.length >= 3) ringe.push(pts);
    }
  }
  return ringe;
}

/**
 * Union outline of convex pieces that may overlap: each piece minus the ones before (convex half-plane cuts), then randRinge.
 * Also used for the stair silhouettes of the section (plan/treppeSchnitt.js, Musterhaus review 15.12.2026).
 * @param {P[][]} teile convex polygons
 * @returns {P[][]} outline rings
 */
export function konvexeVereinigen(teile) {
  /** @type {P[][]} */
  const davor = [];
  /** @type {P[][]} */
  const alle = [];
  for (const t of teile) {
    if (!Array.isArray(t) || t.length < 3) continue;
    let rest = [t];
    for (const v of davor) rest = rest.flatMap((r) => ohneKonvex(r, halbebenenVon(v), 1e-9));
    alle.push(...rest);
    davor.push(t);
  }
  return randRinge(alle);
}

/**
 * Joined wall runs of one storey (see file head).
 * @param {Eintrag[]} eintraege
 * @returns {{koerper: Map<string, P[]>, flaechen: Map<string, P[][]>, ringe: Array<{gruppe: string, pts: P[]}>}}
 */
export function wandZuege(eintraege) {
  /** @type {Map<string, Eintrag[]>} */
  const gruppen = new Map();
  for (const e of eintraege || []) {
    if (!e?.wand?.a || !e?.wand?.b || abstand(e.wand.a, e.wand.b) < 1e-6) continue;
    const k = String(e.gruppe ?? "");
    if (!gruppen.has(k)) gruppen.set(k, []);
    /** @type {Eintrag[]} */ (gruppen.get(k)).push(e);
  }
  /** @type {Map<string, P[]>} */
  const koerperJe = new Map();
  /** @type {Map<string, P[][]>} */
  const flaechen = new Map();
  /** @type {Array<{gruppe: string, pts: P[]}>} */
  const ringe = [];
  for (const [k, liste] of gruppen) {
    /** @type {P[][]} */
    const davor = [];
    /** @type {P[][]} */
    const alleTeile = [];
    for (const e of liste) {
      // rounded to 1e-9 m: the extension and the clip leave float residue (−0.23000000000000043) in otherwise exact plan coordinates
      const koerper = verlaengerterKoerper(e, liste).map((p) => ({ x: rund(p.x), z: rund(p.z) }));
      koerperJe.set(e.schluessel, koerper);
      let teile = [koerper];
      // minimum area ~0: the default 0.01 m² of ohneKonvex would drop the small corner pieces of thin walls
      for (const v of davor) teile = teile.flatMap((t) => ohneKonvex(t, halbebenenVon(v), 1e-9));
      flaechen.set(e.schluessel, teile);
      alleTeile.push(...teile);
      davor.push(koerper);
    }
    for (const r of randRinge(alleTeile)) ringe.push({ gruppe: k, pts: r });
  }
  return { koerper: koerperJe, flaechen, ringe };
}
