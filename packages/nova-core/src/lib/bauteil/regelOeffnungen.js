// Rule openings of the building hull: automatic windows (one per ~3.5 m) and the entrance door on the ground floor — the ONE source
// for 3D, floor plan (screen, PDF, DXF), dimension chains, section, elevations, IFC, quantities, room climate, sound insulation and the
// exposé (108-04, KD-16). Before, every drawing computed the rule itself and the plan, section and PDF disagreed with 3D/IFC.
//
// 108-04: moved here from @designer/lib/autoOpenings.js (which re-exports every name, all imports stay valid) so @core modules — the
// quantities of bimClassification and the section projection huellOeffnungen.js — read the same list. The moved functions return the
// same results as before for every input that worked before; new are:
//   - D-EFH-03 (user wish 108-RESEARCH §3): a hull edge with at least one OWN opening (any kind, `placed`) gets no rule windows;
//   - `autoFenster.kanten["<level>:<edge>"] === true` lifts that block and the basement rule (107-13 A3) for one edge;
//   - on such a released basement edge only windows whose sill lies above the ground in front of them stay (cfg.gelaendeFn, 108-10).
//
// Result format per opening: { level, edge, kind: "window" | "door", u, width, height, sill } — u = distance along the wall from a to b
// in m, width/height in m, sill = height of the opening bottom above the wall bottom in m.
// In: hull walls of createBuildingModel (model metres), stored settings. Out: plain arrays. Pure module, no React, no three.
import { oeffnungGegenGelaende } from "../massing/gelaendePruefung.js";
import { oeffnungsMasse } from "./oeffnungen.js";

/** Rule window: axis spacing, width, height, sill in m. [ASSUMED] usual living-room window 1.40 × 1.40 m with 0.90 m sill. */
export const AUTO_WINDOW = { spacing: 3.5, width: 1.4, height: 1.4, sill: 0.9 };

/**
 * Default entrance door (uRel = relative position on the wall 0 … 1; edge = hull edge on the ground floor, null = the first edge).
 * Sizes in m; configurable through the building model (KD-19).
 */
export const ENTRANCE_DEFAULT = { width: 1.2, height: 2.1, uRel: 0.5, edge: null, enabled: true };

/**
 * 108-01 (D-EFH-04): start value of the entrance settings in the BIM studio — ENTRANCE_DEFAULT WITHOUT `enabled`, so "not set" stays
 * distinguishable from a stored choice (the studio writes `enabled` only when the checkbox is used; eingangWirksam decides the rest).
 * @type {{width: number, height: number, uRel: number, edge: number|null}}
 */
export const ENTRANCE_START = (({ enabled, ...rest }) => rest)(ENTRANCE_DEFAULT); // eslint-disable-line no-unused-vars

/**
 * 108-01: does an own hull door lie on the ground floor (level 0)?
 * @param {Array<{level?: number, kind?: string}>|null|undefined} envOpenings placed hull openings
 * @returns {boolean}
 */
export function eigeneEgTuer(envOpenings) {
  return (Array.isArray(envOpenings) ? envOpenings : []).some((o) => o?.kind === "door" && Math.round(Number(o?.level) || 0) === 0);
}

/**
 * 108-01 (D-EFH-04): is the automatic entrance door in effect?
 *  - `cfg.enabled === false` → off, `=== true` → on (a stored choice wins, old projects keep theirs: no silent migration);
 *  - not set (new projects) → off as soon as an own door lies in the hull on the ground floor, else on.
 * Only hull doors count: [ASSUMED] a door placed on a drawn wall is usually an interior door, the entrance sits in the hull.
 * @param {{enabled?: boolean}|null|undefined} cfg stored entrance settings (entranceCfg)
 * @param {Array<{level?: number, kind?: string}>|null|undefined} envOpenings placed hull openings
 * @returns {boolean}
 */
export function eingangWirksam(cfg, envOpenings) {
  if (cfg?.enabled === false) return false;
  if (cfg?.enabled === true) return true;
  return !eigeneEgTuer(envOpenings);
}

/**
 * 108-01 review: the entrance settings IN EFFECT of a stored BimModel record, for the readers outside the studio (usePlanModel → room
 * climate, sound insulation, workshop, interiors). A record without entranceCfg gets the studio's start values (ENTRANCE_START).
 * @param {{entranceCfg?: object|null, envOpenings?: Array<{level?: number, kind?: string}>|null}|null|undefined} datensatz BimModel record
 * @returns {{width: number, height: number, uRel: number, edge: number|null, enabled: boolean}|null} sizes in m, uRel share 0…1
 */
export function eingangDesDatensatzes(datensatz) {
  if (!datensatz) return null;
  const cfg = datensatz.entranceCfg || null;
  return { ...ENTRANCE_START, ...(cfg || {}), enabled: eingangWirksam(cfg, datensatz.envOpenings) };
}

/**
 * Length of a wall in m.
 * @param {{a: {x: number, z: number}, b: {x: number, z: number}}|null|undefined} w
 * @returns {number}
 */
export const wallLength = (w) => (w ? Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) : 0);

/**
 * Rule windows of one wall: evenly spread, one per ~spacing metres.
 * @param {{a: {x: number, z: number}, b: {x: number, z: number}}} w wall (m)
 * @param {Partial<typeof AUTO_WINDOW>} [cfg] window part like AUTO_WINDOW (m)
 * @returns {Array<{u: number, width: number, height: number, sill: number, kind: string}>} u along the wall in m
 */
export function autoWindowUVs(w, cfg = AUTO_WINDOW) {
  const c = { ...AUTO_WINDOW, ...(cfg || {}) };
  const len = wallLength(w);
  const count = Math.max(0, Math.floor(len / c.spacing));
  const out = [];
  for (let k = 0; k < count; k++) {
    out.push({ u: ((k + 0.5) / count) * len, width: c.width, height: c.height, sill: c.sill, kind: "window" });
  }
  return out;
}

/**
 * 108-02: does the rule window fit into this hull wall? A knee wall (hull wall of the top storey under a pitched roof, buildingModel
 * `kniestock: true`) only takes a rule window whose top (sill + height, m) stays below the wall top. Basement walls (level < 0) never
 * take one by default (107-13; autoEnvOpenings lifts that per released edge, 108-04).
 * @param {{level?: number, kniestock?: boolean, height?: number}} w hull wall of the building model (height in m)
 * @param {{sill?: number, height?: number}} [cfg] window part like AUTO_WINDOW (m)
 * @returns {boolean}
 */
export function regelfensterPasst(w, cfg = AUTO_WINDOW) {
  if (!w || Number(w.level) < 0) return false;
  return passtUnterKniestock(w, cfg);
}

/** The knee-wall part of regelfensterPasst alone (also for a released basement edge). */
function passtUnterKniestock(/** @type {{kniestock?: boolean, height?: number}} */ w, /** @type {{sill?: number, height?: number}|undefined} */ cfg) {
  const c = { ...AUTO_WINDOW, ...(cfg || {}) };
  return !(w.kniestock && c.sill + c.height > (Number(w.height) || 0) + 1e-9);
}

/**
 * Key of a hull edge in `autoFenster.kanten`.
 * @param {{level?: number, edge?: number}|null|undefined} w hull wall
 * @returns {string} "<level>:<edge>"
 */
export function kantenSchluessel(w) {
  return `${Number(w?.level) || 0}:${Number(w?.edge) || 0}`;
}

/**
 * Stored choice for one edge: true (released), false (off) or undefined (the house rule).
 * @param {{kanten?: Record<string, boolean>}|null|undefined} autoFenster stored model field
 * @param {{level?: number, edge?: number}|null|undefined} w hull wall
 * @returns {boolean|undefined}
 */
export function kantenWahl(autoFenster, w) {
  if (!autoFenster || typeof autoFenster !== "object" || !autoFenster.kanten || typeof autoFenster.kanten !== "object") return undefined;
  const k = autoFenster.kanten[kantenSchluessel(w)];
  return k === true || k === false ? k : undefined;
}

/**
 * 108-04: are rule windows switched on for this hull wall? The model field `autoFenster` ({aus?: boolean, kanten?: {"<level>:<edge>":
 * boolean}}) switches them off for the whole house (`aus: true`) or for one hull edge (`kanten[k] === false`); `kanten[k] === true`
 * keeps the edge on although the house is off. Without the field the rule of before applies (additive).
 * @param {{aus?: boolean, kanten?: Record<string, boolean>}|null|undefined} autoFenster stored model field
 * @param {{level?: number, edge?: number}|null|undefined} w hull wall
 * @returns {boolean}
 */
export function regelfensterAn(autoFenster, w) {
  if (!autoFenster || typeof autoFenster !== "object") return true;
  const k = kantenWahl(autoFenster, w);
  if (k === true) return true;
  if (k === false) return false;
  return autoFenster.aus !== true;
}

/**
 * Sets the choice of one edge in a copy of `autoFenster` (undefined = back to the house rule; the key is removed, an empty `kanten`
 * goes too, so a model that never had a choice stays without the field part).
 * @param {{aus?: boolean, kanten?: Record<string, boolean>}|null|undefined} autoFenster stored model field
 * @param {{level?: number, edge?: number}} w hull wall
 * @param {boolean|undefined} wert true = released, false = off, undefined = house rule
 * @returns {{aus?: boolean, kanten?: Record<string, boolean>}|null} the new field (null when nothing is left)
 */
export function kanteSetzen(autoFenster, w, wert) {
  const alt = autoFenster && typeof autoFenster === "object" ? autoFenster : {};
  const kanten = { ...(alt.kanten && typeof alt.kanten === "object" ? alt.kanten : {}) };
  if (wert === true || wert === false) kanten[kantenSchluessel(w)] = wert;
  else delete kanten[kantenSchluessel(w)];
  const neu = { ...alt };
  if (Object.keys(kanten).length) neu.kanten = kanten;
  else delete neu.kanten;
  return Object.keys(neu).length ? neu : null;
}

/**
 * Wall that carries the entrance door: the chosen ground-floor edge, else the first one.
 * @param {Array<any>} walls hull walls
 * @param {number|null} [edge] chosen edge
 * @returns {any|null}
 */
export function entranceWall(walls, edge = null) {
  const eg = (walls || []).filter((w) => w.level === 0);
  if (edge != null) return eg.find((w) => w.edge === edge) || eg[0] || null;
  return eg[0] || null;
}

/**
 * Entrance door as an opening (or null when switched off / no ground-floor wall).
 * @param {Array<any>} walls hull walls
 * @param {Partial<typeof ENTRANCE_DEFAULT>|null} [cfg] entrance settings (m, uRel 0 … 1)
 * @returns {{level: number, edge: number, kind: string, u: number, width: number, height: number, sill: number}|null}
 */
export function entranceOpening(walls, cfg = ENTRANCE_DEFAULT) {
  const c = { ...ENTRANCE_DEFAULT, ...(cfg || {}) };
  if (c.enabled === false) return null;
  const w = entranceWall(walls, c.edge);
  if (!w) return null;
  const len = wallLength(w) || 1;
  const uRel = Math.min(Math.max(c.uRel ?? 0.5, 0), 1);
  return { level: w.level, edge: w.edge, kind: "door", u: len * uRel, width: c.width, height: c.height, sill: 0 };
}

/**
 * Do two openings on the same wall overlap along u (5 cm clearance)?
 * @param {{u: number, width: number}} a @param {{u: number, width: number}} b positions and widths in m
 * @returns {boolean}
 */
export const ueberlappt = (a, b) =>
  a.u - a.width / 2 < b.u + b.width / 2 + 0.05 && b.u - b.width / 2 < a.u + a.width / 2 + 0.05;

/**
 * All rule openings of the hull walls.
 * @param {Array<object>} walls hull walls of the model ([{a, b, level, edge, elevation, ...}], m)
 * @param {{ window?: object, entrance?: object, autoFenster?: {aus?: boolean, kanten?: Record<string, boolean>}|null,
 *   gelaendeFn?: ((p: {x: number, z: number}) => number)|null, umriss?: Array<{x: number, z: number}>|null }} [cfg]
 *   window = AUTO_WINDOW part; entrance = ENTRANCE_DEFAULT part; autoFenster = stored switch (regelfensterAn; the entrance is not
 *   touched by it); gelaendeFn + umriss (108-10): governing terrain (m relative to ±0,00) and footprint — on a released basement edge
 *   only windows with the sill above the ground in front stay. (JSDoc type written out: the short form "{ window?: …}" read as `Window`.)
 * @param {Array<object>} [placed] user-placed hull openings [{level, edge, u, width}] — D-EFH-03: an edge with one of them gets no rule
 *   windows (unless released); a rule window overlapping one is left out in any case (no overlapping holes, no double quantities).
 * @returns {Array<{level: number, edge: number, kind: string, u: number, width: number, height: number, sill: number}>}
 */
export function autoEnvOpenings(walls, cfg = {}, placed = []) {
  const out = [];
  const liste = Array.isArray(placed) ? placed : [];
  const door = entranceOpening(walls, cfg.entrance);
  const belegt = (/** @type {any} */ w, /** @type {any} */ o) => [...liste, ...(door ? [door] : [])]
    .some((p) => p.level === w.level && p.edge === w.edge && ueberlappt(p, o));
  (walls || []).forEach((/** @type {any} */ w) => {
    const frei = kantenWahl(cfg.autoFenster, w) === true;
    // 107-13 (assumption A3): no rule windows below ground — basement hull walls get light wells only as placed openings, unless the
    // planner released the edge (108-04)
    if (w.level < 0 && !frei) return;
    // 108-02: no rule window that would cut through a knee wall into the roof
    if (!passtUnterKniestock(w, cfg.window)) return;
    // 108-04: rule windows switched off for the house or this edge
    if (!regelfensterAn(cfg.autoFenster, w)) return;
    // 108-04 (D-EFH-03, user wish): an edge with an own opening is planned by hand — no rule windows next to it (released: they stay)
    if (!frei && liste.some((p) => p?.level === w.level && p?.edge === w.edge)) return;
    autoWindowUVs(w, cfg.window).forEach((o) => {
      if (belegt(w, o)) return;
      // 108-10 rest: a released basement edge keeps only windows above the ground in front of them (the check of gelaendePruefung.js)
      if (w.level < 0 && typeof cfg.gelaendeFn === "function") {
        const unterkante = Number(w.elevation) || 0;
        const r = oeffnungGegenGelaende({ a: w.a, b: w.b, u: o.u, breite_m: o.width, bruestung_m: unterkante + o.sill, oben_m: unterkante + o.sill + o.height, umriss: cfg.umriss || [], hoeheFn: cfg.gelaendeFn });
        if (r && r.unter_m > 0.01) return;
      }
      out.push({ level: w.level, edge: w.edge, kind: "window", u: o.u, width: o.width, height: o.height, sill: o.sill });
    });
  });
  if (door) out.push(door);
  return out;
}

/**
 * 108-04: the rule openings a DRAWING uses (screen plan BimPlan2D, sheet vektorPlan.planGrafik, their dimension chains): the list of the
 * studio when given (`autoOpenings`, the one of 3D and IFC), else computed here from the same inputs — so a caller without the list
 * (workshop, basement view, tests) still draws what 3D shows: placed openings with their own width block the rule as in the studio.
 * @param {any} model building model (walls in m)
 * @param {Array<any>|null|undefined} envOpenings placed hull openings
 * @param {Array<any>|null|undefined} autoOpenings autoEnvOpenings result of the caller, null = compute
 * @param {{aus?: boolean, kanten?: Record<string, boolean>}|null|undefined} autoFenster stored switch
 * @param {any} eingang 108-01: the entrance opening in effect (entranceOpening result), null = off, undefined = the default entrance
 * @returns {Array<{level: number, edge: number, kind: string, u: number, width: number, height: number, sill: number}>}
 */
export function regelOeffnungenFuerPlan(model, envOpenings, autoOpenings, autoFenster, eingang) {
  const ohneTuer = (/** @type {any[]} */ l) => (eingang === null ? l.filter((o) => o.kind !== "door") : l);
  if (Array.isArray(autoOpenings)) return ohneTuer(autoOpenings);
  const placed = (Array.isArray(envOpenings) ? envOpenings : []).map((o) => ({ level: o.level, edge: o.edge, u: o.u, width: oeffnungsMasse(o).w }));
  const liste = autoEnvOpenings(model?.walls || [], { autoFenster: autoFenster || null, ...(eingang === null ? { entrance: { enabled: false } } : {}) }, placed);
  // an entrance handed over as an opening (the studio's eingangOeffnung) wins over the default position
  if (eingang && Number.isFinite(Number(eingang.u))) return [...liste.filter((o) => o.kind !== "door"), eingang];
  return liste;
}
