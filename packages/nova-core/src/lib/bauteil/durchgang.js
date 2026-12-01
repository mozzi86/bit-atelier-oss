// W-1118-09: the passage (Durchgang) — an opening without a filling (kind "oeffnung", 107-04) that starts at the floor — drawn in
// the floor plan like DIN 1356-1 draws it: the two reveals (Laibungen) as solid lines across the wall, the lintel (Sturz) above the
// cut plane as dashed lines along both wall faces, no axis line and no cross. An opening without a filling higher up in the wall
// (a wall hole, Durchbruch) keeps its old symbol. The data stays the opening record; nothing new is stored.
//
// In:  opening sizes (oeffnungsMasse: w, h, sill in m), wall height in m, a mapping of wall-local coordinates to plan points.
// Out: istDurchgang (is it a passage), durchgangLinien (reveal and lintel lines in plan metres). Pure, no React.

/**
 * Highest sill at which an opening without a filling still counts as a passage, m. [ASSUMED] 0.05 m: a threshold or a floor build-up
 * step; above that it is a hole in the wall (Durchbruch) and keeps the hole symbol.
 */
export const DURCHGANG_BRUESTUNG_MAX_M = 0.05;

/**
 * Is this opening a passage — no filling and standing on the floor?
 * @param {{kind?: string}|null|undefined} o opening record
 * @param {{sill?: number}|null|undefined} masse oeffnungsMasse(o), m
 * @returns {boolean}
 */
export function istDurchgang(o, masse) {
  return o?.kind === "oeffnung" && Number(masse?.sill ?? 0) <= DURCHGANG_BRUESTUNG_MAX_M + 1e-9;
}

/**
 * Plan lines of a passage, m. `P(u, q)` maps wall-local coordinates to a plan point: u along the wall from the opening centre, q
 * across from the centre of the wall body (as TuerSymbolSvg takes it). The lintel lines are left out when the opening reaches the top
 * of the wall (nothing above the cut plane to show).
 * @param {(u: number, q: number) => {x: number, z: number}} P
 * @param {{breite_m: number, dicke_m: number, hoehe_m?: number, wandHoehe_m?: number}} m opening width, wall thickness, opening and wall height, m
 * @returns {{laibungen: Array<[{x: number, z: number}, {x: number, z: number}]>, sturz: Array<[{x: number, z: number}, {x: number, z: number}]>}}
 */
export function durchgangLinien(P, m) {
  const hb = m.breite_m / 2, hd = m.dicke_m / 2;
  /** @type {Array<[{x: number, z: number}, {x: number, z: number}]>} */
  const laibungen = [[P(-hb, -hd), P(-hb, hd)], [P(hb, -hd), P(hb, hd)]];
  const mitSturz = !(Number(m.wandHoehe_m) > 0 && Number(m.hoehe_m) > 0) || Number(m.hoehe_m) < Number(m.wandHoehe_m) - 0.01;
  /** @type {Array<[{x: number, z: number}, {x: number, z: number}]>} */
  const sturz = mitSturz ? [[P(-hb, -hd), P(hb, -hd)], [P(-hb, hd), P(hb, hd)]] : [];
  return { laibungen, sturz };
}
