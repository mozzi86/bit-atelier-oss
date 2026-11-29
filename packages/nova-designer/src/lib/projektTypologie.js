// Building typology and dwellings of a project — the ONE source the Wohnungs-Werkstatt and the variant generator read.
//
// PROPOSAL (fix/projekt-daten-sync, open questions 4/5 — decided locally, not yet confirmed by the product owner): the Project
// record gets two optional fields, `typologie` ("efh" | "dh" | "rh" | "mfh") and `wohneinheiten` (positive integer).
// Migration fallback (no schema migration): without `Project.wohneinheiten` the value typed in the massing studio
// (BuildingComplex.kennzahlen_hand.wohneinheiten) is used; an EFH without a count has 1 dwelling.
//
// In:  the Project record and the design record (BuildingComplex). Out: {typologie, wohneinheiten, quelle}.

/** Allowed typologies with their German labels. */
export const TYPOLOGIEN = Object.freeze({ efh: "Einfamilienhaus", dh: "Doppelhaus", rh: "Reihenhaus", mfh: "Mehrfamilienhaus" });

/** Workshop access type that fits a typology (PROPOSAL; a double house is two attached units like a row). */
export const WERKSTATT_TYP_FUER = Object.freeze({ efh: "efh", dh: "reihenhaus", rh: "reihenhaus", mfh: null });

const positiv = (/** @type {any} */ v) => (v != null && v !== "" && Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * @param {any} project Project record (typologie, wohneinheiten)
 * @param {any} [komplex] BuildingComplex record (kennzahlen_hand.wohneinheiten = migration fallback)
 * @returns {{typologie: "efh"|"dh"|"rh"|"mfh"|null, wohneinheiten: number|null, quelle: "projekt"|"kennzahlen_hand"|"typologie"|null}}
 */
export function projektTypologie(project, komplex = null) {
  const typ = String(project?.typologie || "");
  const typologie = /** @type {any} */ (Object.prototype.hasOwnProperty.call(TYPOLOGIEN, typ) ? typ : null);
  const eigen = positiv(project?.wohneinheiten);
  if (eigen != null) return { typologie, wohneinheiten: eigen, quelle: "projekt" };
  const hand = positiv(komplex?.kennzahlen_hand?.wohneinheiten);
  if (hand != null) return { typologie, wohneinheiten: hand, quelle: "kennzahlen_hand" };
  if (typologie === "efh") return { typologie, wohneinheiten: 1, quelle: "typologie" };
  return { typologie, wohneinheiten: null, quelle: null };
}

/**
 * Patch for Project.update from the editor inputs; empty fields clear the value (null).
 * @param {{typologie: any, wohneinheiten: any}} eingabe
 * @returns {{typologie: string|null, wohneinheiten: number|null}}
 */
export function typologiePatch({ typologie, wohneinheiten }) {
  const t = String(typologie || "");
  return { typologie: Object.prototype.hasOwnProperty.call(TYPOLOGIEN, t) ? t : null, wohneinheiten: positiv(wohneinheiten) };
}
