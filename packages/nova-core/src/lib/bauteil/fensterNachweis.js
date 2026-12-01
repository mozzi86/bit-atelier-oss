// W-1118-26: window-area proof per room (Fensterflächen-Nachweis) — the raw window openings of a habitable room (Aufenthaltsraum)
// must reach a share of its net floor area. CITED BayBO Art. 45 Abs. 2 Satz 2: "Fenster mit einem Rohbaumaß der Fensteröffnungen von
// mindestens 1/8 der Netto-Grundfläche des Raums einschließlich der Netto-Grundfläche verglaster Vorbauten und Loggien" (MBO § 47
// Abs. 2 has the same 1/8). The share is kept per state building code (LBO_FENSTERANTEIL) because the rule differs between states.
// Applies to every storey, also to habitable rooms in a basement.
//
// The openings are read through the exported functions of oeffnungen.js / referenz.js only (sizes, position in the wall, wall body);
// this module does not draw anything and stores nothing.
//
// In:  zones (customZones: points, level, name, raumart, din277_gruppe, `aufenthaltsraum` optional), hull walls + their openings
//      (model.walls by level/edge, envOpenings + autoOpenings), drawn walls + their openings (customWalls by _idx, customWindows by
//      wallIdx), the net area of the room (raeume.nettoFlaeche_m2, m²).
// Out: fensterFuerNachweis (window list in plan metres), aufenthaltsraumVon, fensterImRaum, fensterflaechenNachweis (result per room).

import { oeffnungsMasse, oeffnungMitte_m } from "./oeffnungen.js";
import { wandGeometrie } from "./referenz.js";
import { openingTypeById } from "../buildingModel.js";
import { din277Gruppe } from "./raeume.js";

/**
 * Least window share of the net floor area per state building code. CITED BayBO Art. 45 Abs. 2 (Bavaria) and MBO § 47 Abs. 2 (model
 * code): 1/8. [ASSUMED] the other states are not listed yet — way to a decided value: the wording of the state code per project.
 * @type {Readonly<Record<string, {anteil: number, norm: string}>>}
 */
export const LBO_FENSTERANTEIL = Object.freeze({
  BY: Object.freeze({ anteil: 1 / 8, norm: "BayBO Art. 45 Abs. 2" }),
  MBO: Object.freeze({ anteil: 1 / 8, norm: "MBO § 47 Abs. 2" }),
});

/** State code used when the project names none. [ASSUMED] Bavaria: the office and its projects are in Bavaria. */
export const STANDARD_LAND = "BY";

/**
 * Room kinds / name parts that are no habitable room (bath, WC, corridor, storage, technical, stair, garage …). [ASSUMED] a word list,
 * not a catalogue: the planner overrides it per room with the field `aufenthaltsraum` (true/false).
 */
const KEIN_AUFENTHALT = /(bad|wc|dusch|flur|diele|gang|abstell|speis|vorrat|hwr|hauswirtschaft|technik|heiz|keller|treppe|aufzug|garage|carport|ankleide|schrank|wasch|trocken|lager|schacht|windfang|loggia|balkon|terrasse)/i;

/**
 * @typedef {{level: number, x: number, z: number, nx: number, nz: number, dicke_m: number, breite_m: number, hoehe_m: number,
 *   huelle: boolean, kind: string}} NachweisFenster  centre of the opening in the wall body (plan m), wall normal, wall thickness and
 *   raw opening size in m; huelle = the wall is a hull wall (always faces outside)
 */

/**
 * Does an opening let daylight in: windows always, doors only with a glazed type (French window, glass door, sliding door);
 * openings without a filling never. [ASSUMED] a glazed door counts with its full raw size, as a French window does.
 * @param {any} o opening record
 * @returns {boolean}
 */
function belichtet(o) {
  if (o?.kind === "window") return true;
  if (o?.kind === "door") return !!openingTypeById("door", o?.typeId)?.glass;
  return false;
}

/**
 * Window list of the model for the proof, in plan metres.
 * @param {{huellWaende?: any[], huellOeffnungen?: any[], waende?: any[], oeffnungen?: any[]}} e
 *   huellWaende: model.walls ({a, b, level, edge, thickness}); huellOeffnungen: envOpenings + autoOpenings ({level, edge, u, kind, …});
 *   waende: customWalls ({_idx, a, b, level, …}); oeffnungen: customWindows ({wallIdx, u, kind, …})
 * @returns {NachweisFenster[]}
 */
export function fensterFuerNachweis({ huellWaende = [], huellOeffnungen = [], waende = [], oeffnungen = [] } = {}) {
  /** @type {NachweisFenster[]} */
  const aus = [];
  const eintrag = (/** @type {any} */ o, /** @type {any} */ w, /** @type {boolean} */ huelle) => {
    if (!w?.a || !w?.b || !belichtet(o)) return;
    const g = wandGeometrie(w);
    if (!(g.laenge_m > 0)) return;
    const m = oeffnungsMasse(o);
    const u = oeffnungMitte_m(o.u, m.w, g.laenge_m);
    aus.push({
      level: Math.round(Number(w.level) || 0), kind: String(o.kind), huelle,
      x: w.a.x + g.richtung.x * u + g.normale.x * g.versatz_m, z: w.a.z + g.richtung.z * u + g.normale.z * g.versatz_m,
      nx: g.normale.x, nz: g.normale.z, dicke_m: g.dicke_m, breite_m: m.w, hoehe_m: m.h,
    });
  };
  for (const o of huellOeffnungen || []) eintrag(o, (huellWaende || []).find((w) => w.level === o.level && w.edge === o.edge), true);
  for (const o of oeffnungen || []) eintrag(o, (waende || []).find((w) => w._idx === o.wallIdx), false);
  return aus;
}

/** @param {Array<{x: number, z: number}>} poly @param {{x: number, z: number}} p @returns {boolean} point in polygon (even-odd) */
function imPolygon(poly, p) {
  let innen = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) innen = !innen;
  }
  return innen;
}

/**
 * Is the zone a habitable room? The field `aufenthaltsraum` (true/false) wins; else derived: DIN 277 group 01 (Wohnen und Aufenthalt)
 * and neither its raumart nor its name is in the word list KEIN_AUFENTHALT.
 * @param {any} z zone record
 * @returns {{ja: boolean, quelle: "gesetzt"|"abgeleitet"}}
 */
export function aufenthaltsraumVon(z) {
  if (z?.aufenthaltsraum === true || z?.aufenthaltsraum === false) return { ja: z.aufenthaltsraum, quelle: "gesetzt" };
  const gruppe = din277Gruppe(z).gruppe;
  const wort = `${z?.raumart || ""} ${z?.name || ""}`;
  return { ja: (gruppe === "01" || gruppe === "02") && !KEIN_AUFENTHALT.test(wort), quelle: "abgeleitet" };
}

/**
 * Windows that light this zone: the window lies on the zone's storey, the point a small step (half the wall thickness + 0.20 m) to one
 * side of the opening lies inside the zone, and the point on the other side lies outside every zone of that storey (or the wall is a
 * hull wall) — a window between two rooms lights neither of them. [ASSUMED] 0.20 m step as in raumklima.fensterWeltpunkt.
 * @param {any} zone {points, level}
 * @param {NachweisFenster[]} fenster
 * @param {any[]} [alleZonen] all zones (the other side test)
 * @returns {NachweisFenster[]}
 */
export function fensterImRaum(zone, fenster, alleZonen = []) {
  const pts = Array.isArray(zone?.points) ? zone.points : [];
  if (pts.length < 3) return [];
  const lvl = Math.round(Number(zone?.level) || 0);
  const andere = (alleZonen || []).filter((z) => z !== zone && Math.round(Number(z?.level) || 0) === lvl && Array.isArray(z?.points) && z.points.length >= 3);
  return (fenster || []).filter((f) => {
    if (f.level !== lvl) return false;
    const s = f.dicke_m / 2 + 0.2;
    const p1 = { x: f.x + f.nx * s, z: f.z + f.nz * s }, p2 = { x: f.x - f.nx * s, z: f.z - f.nz * s };
    const innen = imPolygon(pts, p1) ? p1 : imPolygon(pts, p2) ? p2 : null;
    if (!innen) return false;
    if (f.huelle) return true;
    const gegen = innen === p1 ? p2 : p1;
    return !andere.some((z) => imPolygon(z.points, gegen));
  });
}

/**
 * @typedef {{status: "pass"|"warn"|"entfaellt", aufenthalt: {ja: boolean, quelle: "gesetzt"|"abgeleitet"}, fenster_m2: number,
 *   bedarf_m2: number, anteil: number, anzahl: number, norm: string}} FensterNachweis  areas in m², anteil = window area / net area
 */

/**
 * Window-area proof of one room. "warn", never "fail": the 1/8 rule has exceptions the model cannot see (glazed porches and loggias
 * count to the area, roof windows, deviations granted by the authority, Art. 45 Abs. 2 Satz 3 BayBO for rooms whose use forbids
 * daylight) — the result is a planning hint, the proof stays with the planner (liability decision, see CLAUDE.md "Checks").
 * @param {any} zone zone record
 * @param {{netto_m2: number, fenster: NachweisFenster[], alleZonen?: any[], land?: string}} e netto_m2: net floor area (m²)
 * @returns {FensterNachweis}
 */
export function fensterflaechenNachweis(zone, { netto_m2, fenster, alleZonen = [], land = STANDARD_LAND }) {
  const regel = LBO_FENSTERANTEIL[land] || LBO_FENSTERANTEIL[STANDARD_LAND];
  const aufenthalt = aufenthaltsraumVon(zone);
  const eigene = fensterImRaum(zone, fenster, alleZonen);
  const fl = eigene.reduce((s, f) => s + Math.max(0, f.breite_m) * Math.max(0, f.hoehe_m), 0);
  const netto = Math.max(0, Number(netto_m2) || 0);
  const bedarf = netto * regel.anteil;
  const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  return {
    status: !aufenthalt.ja ? "entfaellt" : fl + 1e-9 >= bedarf ? "pass" : "warn",
    aufenthalt, fenster_m2: r2(fl), bedarf_m2: r2(bedarf), anteil: netto > 0 ? fl / netto : 0, anzahl: eigene.length, norm: regel.norm,
  };
}
