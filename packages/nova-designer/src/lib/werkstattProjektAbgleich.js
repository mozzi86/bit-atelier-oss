// Wohnungs-Werkstatt vs the dwellings the project declares — the hint the workshop shows.
//
// In:  the workshop access type (werkstatt_layer.typ), the number of units the tessellation produced and the
//      dwellings the project declares (BuildingComplex.kennzahlen_hand.wohneinheiten, typed in the massing studio).
// Out: whether they differ and, for exactly one declared dwelling, the type that produces one unit ("efh").
//
// Background (fix/projekt-daten-sync, issue 3): a project has no building typology of its own. Without a stored
// workshop layer the workshop starts with WERKSTATT_DEFAULT.typ "mittelflur" and the standard mix, so a
// single-family house was split into several small units (with many room-quality findings) and nothing pointed at
// the mismatch. The type is not switched silently — the person decides with one click.

import { WERKSTATT_TYP_FUER } from "@designer/lib/projektTypologie";
import { WERKSTATT_TYPEN } from "@designer/lib/wohnungsTypen";

/**
 * `typologie` (PROPOSAL, lib/projektTypologie.js): the type that fits the project typology is suggested ("rh"/"dh" →
 * "reihenhaus"); without one, exactly 1 declared dwelling suggests "efh".
 * @param {{typ: string|null|undefined, weAnzahl: number, wohneinheitenProjekt: number|null|undefined, typologie?: string|null}} q
 * @returns {{abweichend: boolean, projekt: number|null, werkstatt: number, vorschlagTyp: string|null}}
 */
export function werkstattProjektAbgleich({ typ, weAnzahl, wohneinheitenProjekt, typologie = null }) {
  const projekt = Number.isInteger(Number(wohneinheitenProjekt)) && Number(wohneinheitenProjekt) > 0 && wohneinheitenProjekt != null ? Number(wohneinheitenProjekt) : null;
  const werkstatt = Math.max(0, Math.round(Number(weAnzahl) || 0));
  if (projekt == null || projekt === werkstatt) return { abweichend: false, projekt, werkstatt, vorschlagTyp: null };
  const passend = (typologie && /** @type {Record<string, string|null>} */ (WERKSTATT_TYP_FUER)[typologie]) || (projekt === 1 ? "efh" : null);
  return { abweichend: true, projekt, werkstatt, vorschlagTyp: passend && passend !== typ ? passend : null };
}

/**
 * run-B review (finding 3): what "Auf Einfamilienhaus umstellen" writes into the werkstatt_layer. Switching only the access type
 * kept the flat mix and left the tessellation unapplied — no zones reached the building model (empty shell in the workshop,
 * "Keine Räume im Modell" in the massing studio). The patch takes the house type (room programme over the storeys) and applies the
 * tessellation, so the live effect of the workshop writes the rooms into the store at once.
 * @returns {{typ: "efh", einheiten: Array<any>, angewendet: true}}
 */
export function efhUmstellenPatch() {
  const haus = WERKSTATT_TYPEN.find((t) => t.key === "efh-haus");
  return { typ: "efh", einheiten: haus ? [{ ...haus, raumprogramm: haus.raumprogramm.map((r) => ({ ...r })) }] : [], angewendet: true };
}
