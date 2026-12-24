// 108-04: ALL openings of the building hull as one resolved list — the placed hull openings (envOpenings, incl. the derived knee-wall
// part of flush dormer windows) and the rule openings of regelOeffnungen.autoEnvOpenings (rule windows, entrance door) with their real
// sizes, their transom (124-10 fixed lower glazing) and the fall height in front of them (108-10b terrain). Section (screen and sheet),
// elevations and the exposé picture read this list, so they show the same openings as 3D and IFC — before, the section drew only the
// rule windows (its own copy of the 3.5-m rule) and the exposé framed only the placed openings.
//
// In:  hull walls of createBuildingModel (model metres), opening records, a size resolver and a fall-height resolver of the caller.
// Out: plain arrays in m. Pure module, no React, no three.
import { festverglasungUnten } from "./verglasung.js";
import { oeffnungMitte_m, oeffnungsMasse } from "./oeffnungen.js";

/**
 * @typedef {object} HuellOeffnung  one resolved opening of a hull wall
 * @property {number} level  storey level of the wall
 * @property {number} edge  hull edge
 * @property {string} kind  "window" | "door" | "oeffnung"
 * @property {string|undefined} typeId  type of a placed opening (undefined for rule openings)
 * @property {"eigen"|"regel"} quelle  placed by the planner or from the rule (autoEnvOpenings)
 * @property {number} u  middle along the wall from a, m (kept inside the wall like 3D and IFC)
 * @property {number} width  m
 * @property {number} height  m
 * @property {number} sill  bottom of the opening above the wall bottom, m
 * @property {number} unten_m  bottom of the opening, m relative to ±0,00
 * @property {number|null} riegel_m  transom of a fixed lower glazing above the opening bottom, m; null = none
 * @property {number[]} pfosten_m  Musterhaus 15.12.2026: casement posts, m from the opening start (the end nearer to wall a); empty = none
 * @property {number|null} absturzhoehe_m  fall-protection height of a fixed lower glazing, m; null for every other opening
 * @property {number} fallhoehe_m  fall height in front of the opening, m (terrain when known, else the wall bottom above ±0,00)
 * @property {any} satz  the source record (placed or rule opening)
 */

/**
 * Musterhaus 15.12.2026: the casement posts of an opening record (`pfosten_m`, m from the opening start), kept to those strictly inside the width,
 * sorted. Dormer windows carry them from gauben.fensterTeilungen; a placed hull window may carry its own.
 * @param {unknown} roh record value (a number or a list)
 * @param {number} breite opening width, m
 * @returns {number[]}
 */
export function pfostenListe(roh, breite) {
  if (roh == null || !(breite > 0)) return [];
  return (Array.isArray(roh) ? roh : [roh]).map(Number).filter((p) => Number.isFinite(p) && p > 1e-6 && p < breite - 1e-6).sort((p, q) => p - q);
}

/**
 * The resolved hull openings.
 * @param {{walls: Array<any>, placed?: Array<any>|null, regel?: Array<any>|null,
 *   masse?: ((o: any, w: any) => {w: number, h: number, sill: number})|null,
 *   fallhoehe?: ((o: any, w: any, m: {w: number, h: number, sill: number}, u: number) => number|null)|null}} e
 *   walls = model.walls (hull walls with a, b, level, edge, elevation in m); placed = placed hull openings; regel = autoEnvOpenings result;
 *   masse = size resolver of the caller (studio: masseAmWand — sill converted to the wall bottom), default oeffnungsMasse;
 *   fallhoehe = fall height in m for one opening (studio: terrain in front, gelaendePruefung.fallhoeheVorOeffnung), null/absent = the
 *   wall bottom above ±0,00 (the assumption of 124-10)
 * @returns {HuellOeffnung[]} placed openings first, then the rule openings, each in the order given
 */
export function huellOeffnungenListe({ walls, placed = [], regel = [], masse = null, fallhoehe = null }) {
  /** @type {HuellOeffnung[]} */
  const out = [];
  const waende = Array.isArray(walls) ? walls : [];
  const nimm = (/** @type {any} */ o, /** @type {"eigen"|"regel"} */ quelle) => {
    const w = waende.find((x) => x.level === o?.level && x.edge === o?.edge);
    if (!w) return;
    const m = quelle === "regel"
      ? { w: Number(o.width) || 0, h: Number(o.height) || 0, sill: Number(o.sill) || 0 }
      : (masse ? masse(o, w) : oeffnungsMasse(o));
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    const u = quelle === "regel" ? Number(o.u) : oeffnungMitte_m(o.u, m.w, len);
    const boden = Number(w.elevation) || 0;
    const fRoh = fallhoehe ? fallhoehe(o, w, m, u) : null;
    const f = fRoh != null && Number.isFinite(Number(fRoh)) ? Number(fRoh) : boden;
    const fv = festverglasungUnten(o, { h: m.h }, f);
    // a transom the record sets itself (planner's choice, e.g. imported floor-length attic windows) wins over the derived one —
    // before, it was dropped whenever the derived fall height asked for none, and the picture lost the fixed lower light (Musterhaus, 05.12.2026)
    const rEigen = Number(o?.riegel_m);
    const riegel = Number.isFinite(rEigen) && rEigen > 0 && rEigen < m.h ? rEigen : fv ? fv.riegel_m : null;
    out.push({
      level: w.level, edge: w.edge, kind: String(o.kind || "window"), typeId: o.typeId, quelle, u, width: m.w, height: m.h, sill: m.sill,
      unten_m: boden + m.sill, riegel_m: riegel, pfosten_m: pfostenListe(o?.pfosten_m, m.w), absturzhoehe_m: fv ? fv.absturzhoehe_m : null, fallhoehe_m: f, satz: o,
    });
  };
  for (const o of Array.isArray(placed) ? placed : []) nimm(o, "eigen");
  for (const o of Array.isArray(regel) ? regel : []) nimm(o, "regel");
  return out;
}

/**
 * @typedef {object} SchnittOeffnung  one opening of the back wall seen in elevation in a section
 * @property {number} level @property {number} edge
 * @property {string} kind  "window" | "door" | "oeffnung"
 * @property {"eigen"|"regel"} quelle
 * @property {number} von_m  left end along the section line, m
 * @property {number} bis_m  right end, m
 * @property {number} unten_m  bottom, m relative to ±0,00
 * @property {number} oben_m  top, m relative to ±0,00
 * @property {number|null} riegel_h_m  height of the transom, m relative to ±0,00; null = none
 */

/**
 * The openings of the back wall of every storey in a section — the wall the section looks at (referenz.modellImSchnitt puts it first
 * per level; for B-B the model is turned). The one projection for the screen section (BimPlan2D) and the sheet (vektorPlan.schnittGrafik).
 * The width is projected onto the section line (a back wall not parallel to it shows the openings narrower). An opening whose middle lies
 * outside [x0, x1] is left out (as before).
 * @param {any} model the model AS CUT (modellImSchnitt(model, achse)), walls with a, b, level, edge, elevation in m
 * @param {Array<{level: number, edge: number, u: number, width: number, height: number, sill: number, kind?: string, quelle?: string,
 *   riegel_m?: number|null}>} liste huellOeffnungenListe result (or rule openings alone: sill above the wall bottom)
 * @param {number} x0 @param {number} x1 extent of the footprint along the section line, m
 * @returns {SchnittOeffnung[]}
 */
export function oeffnungenImSchnitt(model, liste, x0, x1) {
  /** @type {SchnittOeffnung[]} */
  const out = [];
  const waende = Array.isArray(model?.walls) ? model.walls : [];
  for (const st of Array.isArray(model?.storeys) ? model.storeys : []) {
    const back = waende.find((w) => w.level === st.level);
    if (!back) continue;
    const len = Math.hypot(back.b.x - back.a.x, back.b.z - back.a.z);
    if (!(len > 1e-9)) continue;
    const ux = (back.b.x - back.a.x) / len;
    const boden = Number.isFinite(Number(back.elevation)) ? Number(back.elevation) : Number(st.elevation) || 0;
    for (const o of Array.isArray(liste) ? liste : []) {
      if (o.level !== back.level || o.edge !== back.edge) continue;
      const s = back.a.x + ux * Number(o.u);
      if (s < x0 || s > x1) continue;
      const halb = (Number(o.width) / 2) * Math.abs(ux);
      const unten = boden + Number(o.sill);
      out.push({
        level: back.level, edge: back.edge, kind: String(o.kind || "window"), quelle: o.quelle === "eigen" ? "eigen" : "regel",
        von_m: s - halb, bis_m: s + halb, unten_m: unten, oben_m: unten + Number(o.height),
        riegel_h_m: o.riegel_m != null && Number.isFinite(Number(o.riegel_m)) ? unten + Number(o.riegel_m) : null,
      });
    }
  }
  return out;
}
