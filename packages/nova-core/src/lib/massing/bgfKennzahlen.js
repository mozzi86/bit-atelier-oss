// One BGF calculation and one wording for every view (run-B review, finding 1).
//
// Why: the massing studio showed "BGF 349 m²" (DIN 277, basement included) while the site planning (Baufeld) and the
// generative tab showed "BGF 233 m²" (storeys above ground only) for the same house — both just labelled "BGF". Both figures
// are right, but they are different figures. This module computes both from the same inputs (massing/flaechenKennzahlen.js)
// and names them: "BGF gesamt (DIN 277, inkl. KG)" = all storeys incl. basements, "BGF oberirdisch" = storeys above ground.
// The GFZ is a third figure: the floor area of the FULL storeys (BauNVO § 20 Abs. 3), never the basement.
//
// In:  the building programme ({footprintM, storeys, untergeschosse}) or the bodies of the site planning (m² × storeys).
// Out: plain numbers in m²; pure, no React, node-testable.

import { flaechenKennzahlen } from "./flaechenKennzahlen.js";
import { untergeschosseAnzahl } from "../bauteil/ebenen.js";

/** Labels of the two BGF figures (German UI keys; EN in i18nTeile/projekt-daten-sync.js). */
export const BGF_BEZEICHNUNG = Object.freeze({
  gesamt: "BGF gesamt (DIN 277, inkl. KG)",
  oberirdisch: "BGF oberirdisch",
});

/** Tooltip/label of every GFZ figure: which floor area it is computed with. */
export const GFZ_BASIS_HINWEIS = "GFZ = Geschossfläche der Vollgeschosse (BauNVO § 20 Abs. 3) / Grundstücksfläche; Kellergeschoss nicht mitgerechnet";

/** Shoelace area of a metre polygon [{x, z}], m² (same formula as useBuildingProgram.polygonAreaM; kept here to avoid a cycle). */
function flaeche(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  return Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + (p.x * q.z - q.x * p.z); }, 0) / 2);
}

/**
 * @typedef {object} BgfKennzahlen
 * @property {number} gesamt_m2        BGF after DIN 277 over all storeys, basements included, m²
 * @property {number} oberirdisch_m2   gross floor area of the storeys above ground, m²
 * @property {number} untergeschoss_m2 part of gesamt_m2 below ground (basements), m²
 * @property {number} gfzFlaeche_m2    floor area of the full storeys (GFZ basis, BauNVO § 20 Abs. 3), m²
 * @property {number} geschosse        storeys above ground
 * @property {number} untergeschosse   basements (0 … 3)
 */

/**
 * Both BGF figures of the building programme (massing / building model: one footprint on every storey).
 * @param {{footprintM?: Array<{x: number, z: number}>|null, storeys?: unknown, untergeschosse?: unknown}|null|undefined} programm
 * @param {{obersterVoll?: boolean|null}} [opt] full-storey result of the top storey (flaechenKennzahlen), default undecided
 * @returns {BgfKennzahlen}
 */
export function bgfAusProgramm(programm, opt = {}) {
  const f = flaechenKennzahlen({
    grundflaeche_m2: flaeche(programm?.footprintM),
    geschosse: Math.max(0, Math.round(Number(programm?.storeys) || 0)),
    untergeschosse: programm?.untergeschosse,
    obersterVoll: opt?.obersterVoll ?? null,
  });
  return {
    gesamt_m2: f.bgf_m2, oberirdisch_m2: f.oberirdisch_m2, untergeschoss_m2: f.untergeschossFlaeche_m2,
    gfzFlaeche_m2: f.gfzFlaeche_m2, geschosse: f.geschosse, untergeschosse: f.untergeschosse,
  };
}

/**
 * Both BGF figures of the bodies of the site planning. The bodies carry storeys above ground only; the basement is the one of the
 * building model and lies under the main body [ASSUMED: carports, garages and other ancillary bodies have no basement].
 * @param {Array<{grundM2: number, geschosse: number}>} bloecke footprint m² and storeys above ground per body
 * @param {{kgGrundflaeche_m2?: number, untergeschosse?: unknown}} [kg] footprint of the basement (= main body of the model), m²
 * @returns {{gesamt_m2: number, oberirdisch_m2: number, untergeschoss_m2: number}}
 */
export function bgfAusBloecken(bloecke, kg = {}) {
  const oberirdisch = (Array.isArray(bloecke) ? bloecke : [])
    .reduce((s, b) => s + Math.max(0, Number(b?.grundM2) || 0) * Math.max(0, Math.round(Number(b?.geschosse) || 0)), 0);
  const u = untergeschosseAnzahl(kg?.untergeschosse);
  const ug = u * Math.max(0, Number(kg?.kgGrundflaeche_m2) || 0);
  return { gesamt_m2: oberirdisch + ug, oberirdisch_m2: oberirdisch, untergeschoss_m2: ug };
}
