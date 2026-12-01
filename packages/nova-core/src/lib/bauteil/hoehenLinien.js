// 124-12 (W-1118-06, D-115-23): lines of clear height 1.00 m / 2.00 m in the attic floor plan and the living area after WoFlV per room
// of the building model — both from the SAME roof planes as the full-storey rule (vollgeschoss.js) and the workshop (dachschraegenAnteile).
//
// Attic (Dachgeschoss) = the top storey of the building model when it has a knee wall (`model.kniestock_m`, 108-02) under a pitched global
// roof (dachGeometrie.globalesDach). Its floor is the top of the structural slab below it = eaves − knee wall, the same frame as
// BitBimStudio vollgeschossDg [ASSUMED there: no floor build-up, clear height up to the roof PLANES, i.e. without the roof build-up].
//
// Height line h: where the lowest roof plane lies exactly h above the floor. The region "clear height ≥ h" is the intersection of one
// half-plane per roof face (lichteHoehe.js), so its border inside the floor polygon is made of straight pieces, one per face: the line
// of face i is clipped to the half-planes of all OTHER faces (there face i is the lowest) and to the floor polygon. Exact for every plane
// roof form (gable, hip, shed); no sampling.
//
// Dormers (gauben.js, read only through gaubeBerechnen): inside a dormer outline the main roof is replaced by the dormer, whose lowest
// point is the top of its front (y_front_m; the dormer roof rises inwards from there). The height lines are therefore interrupted inside
// every dormer outline (D-115-23), and for the areas a dormer outline counts as "height ≥ h" when its front top lies at least h above the
// floor. The cheeks are not modelled [ASSUMED: the dormer outline is entirely under the dormer roof — the cheek triangles only reach
// down to the main roof at the front line, so the error is the strip between the main roof and the cheek, small for usual dormers].
//
// Living area (WoFlV, Wohnflächenverordnung 2004):
//   § 4 Nr. 1–2: floor area with a clear height of at least 2 m counts in full, from 1 m to under 2 m by half, under 1 m not at all
//   (Nr. 3 unheated winter gardens etc. are not modelled), § 4 Nr. 4: balconies, loggias, roof gardens and terraces by a quarter as a
//   rule, at most by half. § 2 Abs. 3 Nr. 1: accessory rooms (cellars, boiler rooms) do not count. § 3 Abs. 3 Nr. 2: stairs with more
//   than three risers and their landings do not count.
// A calculation aid, no legal advice: the planner checks the result (warn, never block — the studio only shows the numbers).
//
// In:  built model (footprint, storeys, kniestock_m, traufhoehe_m), DachErgebnis of the global roof, dormer records, storey table;
//      floor polygons in m (x/z), roof planes. Out: segments in m, areas in m², WoFlV factors.

import { flaeche, flaecheSigniert, inKonvex, ohneKonvex, punktImPolygon } from "../formGeometrie.js";
import { flaecheAbHoehe } from "./lichteHoehe.js";
import { dachEbenen } from "./dachGeometrie.js";
import { gaubeBerechnen } from "./gauben.js";

const EPS = 1e-9;

/** Clear heights of the plan lines in m: the limits of WoFlV § 4 Nr. 1 and 2 (CITED; the same values as WOFLV_HOEHEN_M of the workshop). */
export const LICHTE_HOEHE_LINIEN_M = Object.freeze([1, 2]);

/** WoFlV § 4 factor of a balcony / loggia / roof terrace. [ASSUMED] 0.25 — "in der Regel zu einem Viertel"; up to 0.5 when the planner decides so. */
export const WOFLV_BALKON_FAKTOR = 0.25;

/**
 * @typedef {{x: number, z: number}} P
 * @typedef {{punkt: {x: number, y: number, z: number}, normale: {x: number, y: number, z: number}}} DachEbene
 * @typedef {{grundriss: P[], ab_m: number}} Aussparung  dormer outline in m and the clear height in m that holds everywhere inside it
 * @typedef {object} DachgeschossHoehen
 * @property {number} level                top storey level (the attic)
 * @property {number} boden_m              floor of the attic in m above ±0.00 (eaves − knee wall)
 * @property {DachEbene[]} ebenen          roof planes of the global roof
 * @property {P[]} grundriss               footprint of the building, m
 * @property {Aussparung[]} aussparungen   dormers of the attic
 */

/**
 * The attic of the building model and its roof, or null when there is none (no knee wall, flat or failed roof, no footprint).
 * @param {{model: any, dach: any, gauben?: any[]|null, geschosse?: any}} q model: built model; dach: globalesDach result; gauben: dormer
 *   records (read through gaubeBerechnen only); geschosse: storey table
 * @returns {DachgeschossHoehen|null}
 */
export function dachgeschossHoehen({ model, dach, gauben = [], geschosse = undefined }) {
  if (!model || model.kniestock_m == null || !Number.isFinite(Number(model.kniestock_m))) return null;
  if (!dach || !dach.ok || dach.form === "flach") return null;
  const fp = Array.isArray(model.footprint) ? model.footprint.map((/** @type {P} */ p) => ({ x: Number(p.x) || 0, z: Number(p.z) || 0 })) : [];
  if (fp.length < 3 || !(flaeche(fp) > 0)) return null;
  const ebenen = dachEbenen(dach);
  if (!ebenen.length) return null;
  const boden_m = Number(model.traufhoehe_m) - Number(model.kniestock_m);
  if (!Number.isFinite(boden_m)) return null;
  const level = Math.max(0, ...(model.storeys || []).map((/** @type {any} */ s) => Number(s.level)).filter((/** @type {number} */ l) => Number.isFinite(l) && l >= 0));
  /** @type {Aussparung[]} */
  const aussparungen = [];
  for (const g of Array.isArray(gauben) ? gauben : []) {
    const erg = /** @type {any} */ (gaubeBerechnen(g, model, dach, geschosse));
    if (!erg?.ok || !Array.isArray(erg.grundriss) || erg.grundriss.length < 3) continue;
    aussparungen.push({ grundriss: erg.grundriss, ab_m: Number(erg.y_front_m) - boden_m });
  }
  return { level, boden_m, ebenen, grundriss: fp, aussparungen };
}

/**
 * Half-planes n·p ≤ c of the region where every roof plane lies at least h above the floor (the rule of lichteHoehe.flaecheAbHoehe),
 * or null when a level face below the limit makes the region empty.
 * @param {DachEbene[]} ebenen
 * @param {number} h_m clear height, m
 * @param {number} boden_m floor height, m
 * @returns {Array<{nx: number, nz: number, c: number}>|null}
 */
function hoehenHalbebenen(ebenen, h_m, boden_m) {
  /** @type {Array<{nx: number, nz: number, c: number}>} */
  const out = [];
  for (const e of ebenen) {
    const n = e.normale, p = e.punkt;
    if (n.y <= EPS) continue;
    const c = n.y * (p.y - boden_m - h_m) + n.x * p.x + n.z * p.z;
    if (Math.abs(n.x) < EPS && Math.abs(n.z) < EPS) { if (c < -EPS) return null; continue; }
    out.push({ nx: n.x, nz: n.z, c });
  }
  return out;
}

/**
 * Half-planes of a convex polygon (inside: n·p ≤ c), the same rule as raeume.js / verschneidung.js halbebenenVon.
 * @param {P[]} poly convex polygon, m
 * @returns {Array<{nx: number, nz: number, c: number}>}
 */
function halbebenenVon(poly) {
  const sg = flaecheSigniert(poly) >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q.x - p.x, ez = q.z - p.z;
    const l = Math.hypot(ex, ez);
    if (l < 1e-12) continue;
    const nx = (sg * ez) / l, nz = (-sg * ex) / l;
    out.push({ nx, nz, c: nx * p.x + nz * p.z });
  }
  return out;
}

/**
 * Parameter intervals [t0, t1] where the line o + t·d lies inside a simple polygon (crossings with the edges, inside test at the
 * middle of each stretch).
 * @param {P} o point on the line, m
 * @param {P} d unit direction
 * @param {P[]} poly simple polygon, m
 * @returns {Array<[number, number]>}
 */
function linieImPolygon(o, d, poly) {
  /** @type {number[]} */
  const ts = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b.x - a.x, ez = b.z - a.z;
    const den = d.x * ez - d.z * ex;
    if (Math.abs(den) < 1e-12) continue; // parallel edge: its end points come from the neighbouring edges
    const t = ((a.x - o.x) * ez - (a.z - o.z) * ex) / den;
    const s = ((a.x - o.x) * d.z - (a.z - o.z) * d.x) / den;
    if (s >= -1e-9 && s <= 1 + 1e-9) ts.push(t);
  }
  ts.sort((u, v) => u - v);
  /** @type {Array<[number, number]>} */
  const out = [];
  for (let i = 0; i + 1 < ts.length; i += 1) {
    const t0 = ts[i], t1 = ts[i + 1];
    if (t1 - t0 < 1e-6) continue;
    const m = (t0 + t1) / 2;
    if (punktImPolygon(poly, o.x + d.x * m, o.z + d.z * m)) {
      const letzte = out[out.length - 1];
      if (letzte && Math.abs(letzte[1] - t0) < 1e-9) letzte[1] = t1; else out.push([t0, t1]);
    }
  }
  return out;
}

/**
 * Intervals minus intervals (both sorted, disjoint), dropping pieces shorter than 1 mm.
 * @param {Array<[number, number]>} a
 * @param {Array<[number, number]>} weg
 * @returns {Array<[number, number]>}
 */
function ohneIntervalle(a, weg) {
  let rest = a;
  for (const [w0, w1] of weg) {
    /** @type {Array<[number, number]>} */
    const neu = [];
    for (const [t0, t1] of rest) {
      if (w1 <= t0 || w0 >= t1) { neu.push([t0, t1]); continue; }
      if (w0 > t0) neu.push([t0, w0]);
      if (w1 < t1) neu.push([w1, t1]);
    }
    rest = neu;
  }
  return rest.filter(([t0, t1]) => t1 - t0 > 1e-3);
}

/**
 * Line of clear height h inside a floor polygon (see file head): straight pieces in m, interrupted inside the dormer outlines.
 * @param {P[]} grundriss floor polygon, m
 * @param {DachEbene[]} ebenen roof planes (upward normals)
 * @param {number} h_m clear height in m
 * @param {number} boden_m floor height in m (roof frame)
 * @param {Aussparung[]} [aussparungen] dormer outlines (the line is left out inside them)
 * @returns {Array<[P, P]>} segments, m (3 decimals)
 */
export function hoehenLinie(grundriss, ebenen, h_m, boden_m, aussparungen = []) {
  const poly = (Array.isArray(grundriss) ? grundriss : []).map((p) => ({ x: Number(p.x) || 0, z: Number(p.z) || 0 }));
  if (poly.length < 3) return [];
  const hp = hoehenHalbebenen(Array.isArray(ebenen) ? ebenen : [], h_m, boden_m);
  if (!hp || !hp.length) return [];
  const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0;
  /** @type {Array<[P, P]>} */
  const out = [];
  hp.forEach((e, i) => {
    const L = Math.hypot(e.nx, e.nz);
    const o = { x: (e.nx * e.c) / (L * L), z: (e.nz * e.c) / (L * L) };
    const d = { x: -e.nz / L, z: e.nx / L };
    // the stretch of the line where face i is the lowest: inside every other half-plane
    let t0 = -Infinity, t1 = Infinity;
    for (let j = 0; j < hp.length && t0 <= t1; j += 1) {
      if (j === i) continue;
      const f = hp[j];
      const a = f.nx * d.x + f.nz * d.z, b = f.c - (f.nx * o.x + f.nz * o.z); // a·t ≤ b
      if (Math.abs(a) < 1e-12) { if (b < -1e-9) t1 = -Infinity; continue; } // parallel face lower everywhere on this line
      if (a > 0) t1 = Math.min(t1, b / a); else t0 = Math.max(t0, b / a);
    }
    if (!(t1 - t0 > 1e-6)) return;
    let teile = linieImPolygon(o, d, poly).map(([u0, u1]) => /** @type {[number, number]} */ ([Math.max(u0, t0), Math.min(u1, t1)])).filter(([u0, u1]) => u1 - u0 > 1e-6);
    for (const a of aussparungen || []) {
      if (!Array.isArray(a?.grundriss) || a.grundriss.length < 3) continue;
      teile = ohneIntervalle(teile, linieImPolygon(o, d, a.grundriss));
    }
    for (const [u0, u1] of teile) {
      if (u1 - u0 < 1e-3) continue;
      out.push([{ x: r3(o.x + d.x * u0), z: r3(o.z + d.z * u0) }, { x: r3(o.x + d.x * u1), z: r3(o.z + d.z * u1) }]);
    }
  });
  return out;
}

/**
 * The height lines of the attic (LICHTE_HOEHE_LINIEN_M) over its footprint, interrupted at the dormers; empty without an attic.
 * @param {DachgeschossHoehen|null} dg dachgeschossHoehen()
 * @returns {Array<{hoehe_m: number, segmente: Array<[P, P]>}>} one entry per height that has at least one segment
 */
export function dachgeschossHoehenLinien(dg) {
  if (!dg) return [];
  return LICHTE_HOEHE_LINIEN_M
    .map((h) => ({ hoehe_m: h, segmente: hoehenLinie(dg.grundriss, dg.ebenen, h, dg.boden_m, dg.aussparungen) }))
    .filter((l) => l.segmente.length > 0);
}

/**
 * Label of a height line after D-115-23: "2.00 m L.H." (lichte Höhe), point as decimal separator like the decision text.
 * @param {number} h_m clear height, m
 * @returns {string}
 */
export function hoehenLinienText(h_m) {
  return `${Number(h_m).toFixed(2)} m L.H.`;
}

/**
 * Anchor of the label of a height line: the middle of its longest segment, with the segment angle in degrees (plan frame, z down).
 * @param {Array<[P, P]>} segmente
 * @returns {{x: number, z: number, winkel_grad: number}|null}
 */
export function hoehenLinienAnker(segmente) {
  let best = null, bestL = 0;
  for (const s of segmente || []) {
    const L = Math.hypot(s[1].x - s[0].x, s[1].z - s[0].z);
    if (L > bestL) { bestL = L; best = s; }
  }
  if (!best) return null;
  let w = (Math.atan2(best[1].z - best[0].z, best[1].x - best[0].x) * 180) / Math.PI;
  if (w > 90) w -= 180; else if (w < -90) w += 180; // keep the text readable from below / the right
  return { x: (best[0].x + best[1].x) / 2, z: (best[0].z + best[1].z) / 2, winkel_grad: w };
}

/**
 * Area of a floor polygon with at least h clear height, counting the dormer outlines whose front top lies at least h above the floor
 * (see file head), m².
 * @param {P[]} raum floor polygon, m
 * @param {DachEbene[]} ebenen
 * @param {number} h_m clear height, m
 * @param {number} boden_m floor height, m
 * @param {Aussparung[]} [aussparungen]
 * @returns {number} m²
 */
export function flaecheAbHoeheMitGauben(raum, ebenen, h_m, boden_m, aussparungen = []) {
  const basis = flaecheAbHoehe(raum, ebenen, h_m, boden_m);
  const hp = hoehenHalbebenen(ebenen, h_m, boden_m);
  let zusatz = 0;
  for (const a of aussparungen || []) {
    if (!(a.ab_m >= h_m - 1e-9) || !Array.isArray(a.grundriss) || a.grundriss.length < 3) continue;
    // dormer ∩ room minus the part already counted (height ≥ h under the main roof); dormers do not overlap each other [ASSUMED]
    const imRaum = inKonvex(raum, halbebenenVon(a.grundriss));
    for (const t of imRaum) zusatz += hp === null ? flaeche(t) : ohneKonvex(t, hp, 0).reduce((s, q) => s + flaeche(q), 0);
  }
  return Math.min(flaeche(raum), basis + zusatz);
}

/**
 * Partial areas of a room polygon by clear height (WoFlV § 4 Nr. 1–2), m² (3 decimals).
 * @param {P[]} raum room polygon, m
 * @param {DachgeschossHoehen} dg the attic (roof planes, floor, dormers)
 * @returns {{flaeche_m2: number, unter1m_m2: number, zwischen1und2m_m2: number, ab2m_m2: number}}
 */
export function hoehenAnteile(raum, dg) {
  const poly = (Array.isArray(raum) ? raum : []).map((p) => ({ x: Number(p.x) || 0, z: Number(p.z) || 0 }));
  const A = poly.length >= 3 ? flaeche(poly) : 0;
  const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0;
  if (!A) return { flaeche_m2: 0, unter1m_m2: 0, zwischen1und2m_m2: 0, ab2m_m2: 0 };
  const [u, o] = LICHTE_HOEHE_LINIEN_M;
  const ab1 = flaecheAbHoeheMitGauben(poly, dg.ebenen, u, dg.boden_m, dg.aussparungen);
  const ab2 = Math.min(ab1, flaecheAbHoeheMitGauben(poly, dg.ebenen, o, dg.boden_m, dg.aussparungen));
  return { flaeche_m2: r3(A), unter1m_m2: r3(Math.max(0, A - ab1)), zwischen1und2m_m2: r3(Math.max(0, ab1 - ab2)), ab2m_m2: r3(ab2) };
}

/**
 * @typedef {object} WoflvRaum
 * @property {number} netto_m2            net area of the room (raeume.nettoFlaeche_m2), m²
 * @property {number} woflv_m2            living area after WoFlV, m² (2 decimals)
 * @property {number} faktor              woflv_m2 / netto_m2 (0 … 1)
 * @property {"voll"|"dachschraege"|"balkon"|"treppe"|"schacht"|"zubehoer"|"keller"} regel  which rule decided
 * @property {string} grund               German reason with the paragraph (i18n key)
 * @property {{unter1m_m2: number, zwischen1und2m_m2: number, ab2m_m2: number}|null} hoehen  partial areas of the polygon in the attic
 */

/**
 * Living area after WoFlV of one room (zone) of the building model (see file head).
 * Rules in this order: stair zone 0 (§ 3 Abs. 3 Nr. 2) [ASSUMED: a zone of raumart "treppenraum" is the stair with more than three
 * risers and its landings]; lift zone 0 [ASSUMED: a shaft, not floor area, like the chimneys of § 3 Abs. 3 Nr. 1]; technical room 0
 * (§ 2 Abs. 3 Nr. 1 b, boiler rooms); basement (level < 0) 0 (§ 2 Abs. 3 Nr. 1 a) [ASSUMED: a basement room is a cellar — a habitable
 * basement counts, the planner corrects it]; balcony WOFLV_BALKON_FAKTOR (§ 4 Nr. 4); a room of the attic by clear height (§ 4 Nr. 1–2)
 * with the partial areas of the room POLYGON applied in proportion to its net area [ASSUMED: columns and shafts cut out of the net area
 * lie evenly over the heights]; every other room in full [ASSUMED: full storeys have a clear height of at least 2 m].
 * @param {{points?: P[], level?: number, raumart?: string|null, use?: string|null}} zone
 * @param {number} netto_m2 net area of the zone, m²
 * @param {DachgeschossHoehen|null} dg the attic or null
 * @returns {WoflvRaum}
 */
export function woflvRaum(zone, netto_m2, dg) {
  const netto = Math.max(0, Number(netto_m2) || 0);
  const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100 + 0;
  /** @param {WoflvRaum["regel"]} regel @param {number} f @param {string} grund @param {WoflvRaum["hoehen"]} [hoehen] @returns {WoflvRaum} */
  const erg = (regel, f, grund, hoehen = null) => ({ netto_m2: netto, woflv_m2: r2(netto * f), faktor: f, regel, grund, hoehen });
  const art = String(zone?.raumart ?? "");
  if (art === "treppenraum") return erg("treppe", 0, "Treppe mit über drei Steigungen, nicht angerechnet (§ 3 Abs. 3 Nr. 2 WoFlV)");
  if (art === "aufzug") return erg("schacht", 0, "Schacht, nicht angerechnet (§ 3 Abs. 3 WoFlV)");
  if (art === "technik" || zone?.use === "technik") return erg("zubehoer", 0, "Zubehörraum, nicht angerechnet (§ 2 Abs. 3 Nr. 1 WoFlV)");
  if (Math.round(Number(zone?.level) || 0) < 0) return erg("keller", 0, "Kellerraum, nicht angerechnet (§ 2 Abs. 3 Nr. 1 WoFlV)");
  if (art === "balkon") return erg("balkon", WOFLV_BALKON_FAKTOR, "Balkon zu einem Viertel (§ 4 Nr. 4 WoFlV)");
  if (dg && Math.round(Number(zone?.level) || 0) === dg.level && Array.isArray(zone?.points) && zone.points.length >= 3) {
    const h = hoehenAnteile(zone.points, dg);
    if (h.flaeche_m2 > 0) {
      // WoFlV § 4 Nr. 1–2: ≥ 2 m full, 1 m … < 2 m half, < 1 m nothing
      const f = Math.min(1, Math.max(0, (h.ab2m_m2 + 0.5 * h.zwischen1und2m_m2) / h.flaeche_m2));
      return erg("dachschraege", f, "Dachschräge: ab 2 m voll, 1–2 m zur Hälfte, unter 1 m nicht (§ 4 Nr. 1–2 WoFlV)",
        { unter1m_m2: h.unter1m_m2, zwischen1und2m_m2: h.zwischen1und2m_m2, ab2m_m2: h.ab2m_m2 });
    }
  }
  return erg("voll", 1, "volle Höhe angenommen (§ 4 Nr. 1 WoFlV)");
}

/**
 * Living area after WoFlV per storey and in total over the zones of the building model.
 * @param {Array<any>} zonen zones (customZones)
 * @param {(z: any) => number} nettoVon net area of a zone, m² (raeume.nettoFlaeche_m2 with the studio's columns, zones and walls)
 * @param {DachgeschossHoehen|null} dg
 * @returns {{jeGeschoss: Map<number, number>, gesamt_m2: number}} m² (2 decimals)
 */
export function woflvSummen(zonen, nettoVon, dg) {
  /** @type {Map<number, number>} */
  const jeGeschoss = new Map();
  let gesamt = 0;
  for (const z of Array.isArray(zonen) ? zonen : []) {
    if (!Array.isArray(z?.points) || z.points.length < 3) continue;
    const w = woflvRaum(z, nettoVon(z), dg).woflv_m2;
    const lvl = Math.round(Number(z.level) || 0);
    jeGeschoss.set(lvl, Math.round(((jeGeschoss.get(lvl) || 0) + w) * 100) / 100);
    gesamt += w;
  }
  return { jeGeschoss, gesamt_m2: Math.round(gesamt * 100) / 100 };
}
