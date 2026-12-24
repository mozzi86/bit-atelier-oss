// Clash check structure ↔ building services on the floor plan (10x plan V8, 13.12.2026). Every TGA line of the network
// (netz_layer.kanten) is tested against the beams (statik_layer.traeger), the drawn columns (customColumns) and the
// load-bearing walls (customWalls with tragend === true) of the same storey. Each hit becomes a numbered red box on the
// floor plan of the plan set and a line of a tick list below the drawing.
//
// [ASSUMED] plan view unless a line carries hoehe_m (pipe axis above the storey floor, m; V8b): then a line passing below a
// beam underside is no finding. Without a height (lines carry only x/z and a storey) a line crossing a beam may
// run below it. That is why every finding is `warn`, never `fehler` — whether a penetration is needed is the planner's
// call (same honesty rule as zeigen/pruefung.js). Kinds:
//   stuetze → "kollision"  a line through a column is never planned (no opening in a column at concept stage);
//   traeger → "durchbruch" crossing a beam: run below it or an opening in the beam, to be agreed with the structural engineer;
//   wand    → "durchbruch" opening in a load-bearing wall, to be agreed with the structural engineer.
//
// In:  netz_layer, statik_layer, customColumns, customWalls (all model metres, plan axes x/z), storey level.
// Out: kollisionenTragwerkTga() → findings with a stable key (for ticking off); kollisionenAuf() → a NEW plan graphic with
//      boxes, numbers and the tick list. Pure, no React.

import { geschosseAus, geschosshoehe } from "@core/lib/bauteil/hoehen.js";
import { wandGeometrie } from "@core/lib/bauteil/referenz.js";
import { TRAEGER_BREITE_M, TRAEGER_SCHLANKHEIT } from "@designer/lib/tragwerkPlan";
import { GEWERKE_TGA } from "@designer/lib/tgaNetz";

/** Column edge length in m when a column has no size. [ASSUMED] as zeigen/pruefung.js (0.4 m). */
export const STUETZE_STANDARD_M = 0.4;

/**
 * Underside of a beam in m above the storey floor: storey height minus the beam depth h = L / TRAEGER_SCHLANKHEIT, rounded
 * up to 5 cm as tragwerkPlan.traegerVordim does. [ASSUMED] the beam top is flush with the storey height (downstand beam).
 * @param {{a: Pt, b: Pt}} t beam @param {number} geschosshoehe_m @returns {number} m
 */
export function traegerUnterkante(t, geschosshoehe_m) {
  const h = Math.ceil(Math.hypot(t.b.x - t.a.x, t.b.z - t.a.z) / TRAEGER_SCHLANKHEIT / 0.05) * 0.05;
  return geschosshoehe_m - h;
}

/** Minimum half size of a box on paper in m (model), so a thin cable still gets a visible box. [ASSUMED] */
export const BOX_MIN_M = 0.15;
/** Red of the clash boxes (Tailwind red-600, ≥ 4.5:1 on white; the number and the list carry the meaning too). */
export const KOLLISION_FARBE = "#dc2626";

/** @typedef {{x: number, z: number}} Pt */
/**
 * @typedef {{schluessel: string, nr: number, art: "kollision"|"durchbruch", gegen: "stuetze"|"traeger"|"wand", gegenId: string,
 *   kanteId: string, gewerk: string, dn: number|null, level: number, hoehe_m?: number|null, box: {x0: number, z0: number, x1: number, z1: number}}} Kollision
 */

/** Line radius in m from dn (mm; electric mm² → treated as a 20 mm cable bundle [ASSUMED]). */
function radiusM(gewerk, dn) {
  if (gewerk === "elektro" || !Number.isFinite(dn) || dn <= 0) return 0.01;
  return dn / 2000;
}

/** Rectangle around segment a→b with total width w (m), as polygon. */
function streifen(a, b, w) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (w / 2), nz = (dx / l) * (w / 2);
  return [{ x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz }, { x: b.x - nx, z: b.z - nz }, { x: a.x - nx, z: a.z - nz }];
}

/**
 * Part of segment p→q inside a convex polygon (Cyrus–Beck), or null.
 * @param {Pt} p @param {Pt} q @param {Pt[]} poly convex, either orientation
 * @returns {[Pt, Pt]|null}
 */
export function segmentImPolygon(p, q, poly) {
  if (!(poly?.length >= 3)) return null;
  // orientation: signed area > 0 → counter-clockwise in x/z
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a.x * b.z - b.x * a.z; }
  const or = s >= 0 ? 1 : -1;
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dz = q.z - p.z;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    // inward normal of edge a→b
    const nx = -(b.z - a.z) * or, nz = (b.x - a.x) * or;
    const num = nx * (p.x - a.x) + nz * (p.z - a.z); // ≥ 0 inside
    const den = nx * dx + nz * dz;
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  if (t1 - t0 < 1e-9) return null;
  return [{ x: p.x + dx * t0, z: p.z + dz * t0 }, { x: p.x + dx * t1, z: p.z + dz * t1 }];
}

/**
 * Obstacles of the clash check (columns, beams, load-bearing walls) as polygons in model metres.
 * @param {{statik?: any, stuetzen?: any[], waende?: any[], level?: number|null, geschosse?: import("@core/lib/bauteil/hoehen.js").Geschosse}} quelle
 * @returns {Array<{gegen: "stuetze"|"traeger"|"wand", id: string, level: number, poly: Pt[], unterkante_m?: number}>}
 */
export function hindernisse({ statik, stuetzen, waende, level = null, geschosse }) {
  const auf = (/** @type {any} */ a) => (Array.isArray(a) ? a : []);
  const passt = (/** @type {any} */ l) => level == null || (Number(l) || 0) === level;
  /** @type {Array<{gegen: "stuetze"|"traeger"|"wand", id: string, level: number, poly: Pt[], unterkante_m?: number}>} */
  const aus = [];
  for (const [i, c] of auf(stuetzen).entries()) {
    if (!Number.isFinite(c?.x) || !Number.isFinite(c?.z) || !passt(c.level)) continue;
    const h = (Number(c.size) || STUETZE_STANDARD_M) / 2;
    aus.push({ gegen: "stuetze", id: String(c.id ?? c._idx ?? `S${i + 1}`), level: Number(c.level) || 0,
      poly: [{ x: c.x - h, z: c.z - h }, { x: c.x + h, z: c.z - h }, { x: c.x + h, z: c.z + h }, { x: c.x - h, z: c.z + h }] });
  }
  for (const [i, t] of auf(statik?.traeger).entries()) {
    if (!t?.a || !t?.b || !passt(t.level)) continue;
    aus.push({ gegen: "traeger", id: String(t.id ?? `tr_${i + 1}`), level: Number(t.level) || 0,
      poly: streifen(t.a, t.b, Number(t.breite_m) > 0 ? t.breite_m : TRAEGER_BREITE_M), unterkante_m: traegerUnterkante(t, geschosshoehe(Number(t.level) || 0, geschosse)) });
  }
  for (const [i, w] of auf(waende).entries()) {
    if (w?.tragend !== true || !w.a || !w.b || !passt(w.level)) continue;
    aus.push({ gegen: "wand", id: String(w.id ?? w._idx ?? `W${i + 1}`), level: Number(w.level) || 0, poly: wandGeometrie(w).polygon });
  }
  return aus;
}

/**
 * All clashes of one storey (or of all storeys when level is null), numbered in order lines → obstacles.
 * @param {{netz?: any, statik?: any, stuetzen?: any[], waende?: any[], level?: number|null, geschosse?: import("@core/lib/bauteil/hoehen.js").Geschosse}} quelle
 *   netz: netz_layer; statik: statik_layer; stuetzen: customColumns; waende: customWalls; level: storey (null = all);
 *   geschosse: storey source of the project (hoehen.js geschosseAus: one height in m or the storey table; missing = 3 m), for the beam
 *   underside when a line has hoehe_m. List, solutions and plan set must pass the same one, else they contradict each other.
 * @returns {Kollision[]}
 */
export function kollisionenTragwerkTga({ netz, statik, stuetzen, waende, level = null, geschosse } = {}) {
  const auf = (/** @type {any} */ a) => (Array.isArray(a) ? a : []);
  const passt = (/** @type {any} */ l) => level == null || (Number(l) || 0) === level;
  const feste = hindernisse({ statik, stuetzen, waende, level, geschosse });
  /** @type {Kollision[]} */
  const aus = [];
  for (const k of auf(netz?.kanten)) {
    if (!passt(k?.level) || !(k?.points?.length >= 2)) continue;
    const r = radiusM(k.gewerk, k.dn);
    for (const h of feste) {
      if (h.level !== (Number(k.level) || 0)) continue;
      // V8b: a line with a known height whose top stays below the beam underside passes under it (columns and walls span the storey)
      if (h.unterkante_m != null && Number.isFinite(k.hoehe_m) && k.hoehe_m + r <= h.unterkante_m) continue;
      // one finding per line and obstacle, the box spans every segment part inside it
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i + 1 < k.points.length; i++) {
        const st = segmentImPolygon(k.points[i], k.points[i + 1], h.poly);
        if (!st) continue;
        for (const p of st) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
      }
      if (!Number.isFinite(x0)) continue;
      const pad = Math.max(r, BOX_MIN_M);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const hx = Math.max((x1 - x0) / 2 + r, pad), hz = Math.max((z1 - z0) / 2 + r, pad);
      aus.push({ schluessel: `${k.id}|${h.gegen}|${h.id}`, nr: aus.length + 1, art: h.gegen === "stuetze" ? "kollision" : "durchbruch",
        gegen: h.gegen, gegenId: h.id, kanteId: String(k.id), gewerk: String(k.gewerk || ""), dn: Number.isFinite(k.dn) ? k.dn : null,
        level: Number(k.level) || 0, hoehe_m: Number.isFinite(k.hoehe_m) ? k.hoehe_m : null, box: { x0: cx - hx, z0: cz - hz, x1: cx + hx, z1: cz + hz } });
    }
  }
  return aus;
}

/**
 * The inputs of the clash check from the open project — ONE object for the list and for the solutions, so both measure the beams
 * against the same storey heights.
 * @param {{netz: any, statik?: any, customColumns?: any[], customWalls?: any[], programm?: {geschosse?: any, storeyHeight?: number}|null}} p
 *   programm: building programme (storey table or one height in m)
 */
export function kollisionsQuelle({ netz, statik, customColumns, customWalls, programm }) {
  return { netz, statik, stuetzen: customColumns, waende: customWalls, geschosse: geschosseAus(programm || {}) };
}

/** Sentence of one finding for the tick list (German UI text through the translator). */
export function kollisionSatz(/** @type {Kollision} */ f, t = (/** @type {string} */ s) => s) {
  const gegen = { stuetze: t("Stütze"), traeger: t("Träger"), wand: t("tragende Wand") }[f.gegen];
  const was = f.art === "kollision" ? t("Leitung durch Stütze – umlegen") : t("Durchbruch oder Unterführung mit Tragwerksplanung klären");
  const dn = f.dn != null ? ` ${f.gewerk === "elektro" ? `${f.dn} mm²` : `DN ${f.dn}`}` : "";
  const gewerk = t(/** @type {Record<string, {label: string}>} */ (GEWERKE_TGA)[f.gewerk]?.label || f.gewerk);
  return `${f.nr}. ${gewerk}${dn} gegen ${gegen} ${f.gegenId}: ${was}`;
}

/**
 * Draws the clashes of one storey into a plan graphic: red box + number at each finding, tick list below the drawing
 * (a box per line, a tick in it when the key is in `erledigt`). Graphic without findings comes back unchanged (copied).
 * @param {any} grafik vektorPlan plan graphic (model metres)
 * @param {Kollision[]} kollisionen findings of THIS storey
 * @param {{massstab?: number, t?: (s: string) => string, erledigt?: Iterable<string>}} [opt] massstab: 50 or 100 (1:n)
 */
export function kollisionenAuf(grafik, kollisionen, { massstab = 50, t = (s) => s, erledigt = [] } = {}) {
  const liste = Array.isArray(kollisionen) ? kollisionen : [];
  if (!liste.length || !grafik?.bbox) return { ...grafik, elemente: [...(grafik?.elemente || [])] };
  const ok = new Set(erledigt);
  const k = massstab / 1000; // metres per mm on paper
  const b = grafik.bbox;
  const marken = [];
  for (const f of liste) {
    const { x0, z0, x1, z1 } = f.box;
    marken.push({ art: "poly", pts: [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }], fill: null,
      stroke: KOLLISION_FARBE, breite_mm: 0.5, dash: ok.has(f.schluessel) ? "2 1" : undefined, ebene: "kollision" });
    marken.push({ art: "text", x: x1 + 1 * k, z: z0 - 1 * k, text: String(f.nr), groesse_mm: 3, ausrichtung: "links", farbe: KOLLISION_FARBE, ebene: "kollision" });
  }
  /** @type {any[]} */
  const zeilen = [{ art: "text", x: b.x0, z: b.z1 + 8 * k, text: t("Kollisionen Tragwerk / TGA (Draufsicht, Höhen nicht geprüft)"), groesse_mm: 3, ausrichtung: "links", ebene: "kollision" }];
  liste.forEach((f, i) => {
    const z = b.z1 + (14 + 5 * i) * k, x = b.x0;
    zeilen.push({ art: "poly", pts: [{ x, z: z - 2.5 * k }, { x: x + 3 * k, z: z - 2.5 * k }, { x: x + 3 * k, z: z + 0.5 * k }, { x, z: z + 0.5 * k }],
      fill: null, stroke: "#18181b", breite_mm: 0.18, ebene: "kollision" });
    if (ok.has(f.schluessel)) zeilen.push({ art: "poly", pts: [{ x: x + 0.5 * k, z: z - 1 * k }, { x: x + 1.3 * k, z: z }, { x: x + 2.7 * k, z: z - 2.3 * k }],
      fill: null, stroke: "#18181b", breite_mm: 0.25, offen: true, ebene: "kollision" });
    zeilen.push({ art: "text", x: x + 5 * k, z, text: kollisionSatz(f, t), groesse_mm: 2.5, ausrichtung: "links", ebene: "kollision" });
  });
  return { ...grafik, elemente: [...grafik.elemente, ...marken, ...zeilen], bbox: { ...b, z1: b.z1 + (18 + 5 * liste.length) * k } };
}
