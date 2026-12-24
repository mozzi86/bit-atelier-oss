// modellBlaetter — the sheets the BIM studio can derive from the stored model, WITHOUT drawing anything (page "Pläne", 23.12.2026).
// The page lists what the plan set (BitBimStudio plansatzErstellen) would contain, in the same order, so a sheet number on the page
// is the page number in the plan set PDF. No second plan logic: the storeys come from createBuildingModel, their names from
// ebeneName, the key of a sheet from planSchluessel (the same key under which the studio stores the plan type).
//
// In:  the stored BimModel record and the BuildingComplex record of the project (both may be null).
// Out: hatModell() (is there anything to draw), modellBlaetter() (the sheets of the plan set), ausschnittBlaetter() (the saved
//      2D views). Pure: no React, no API, inputs are never changed.
import { createBuildingModel, footprintToMeters } from "@core/lib/buildingModel.js";
import { ebeneName, untergeschosseAnzahl } from "@core/lib/bauteil/ebenen.js";
import { ansichtLayerNormalisieren } from "@core/lib/plan/ansichtszustand.js";
import { planSchluessel } from "@core/lib/plan/planart.js";
import { ANSICHT_RICHTUNGEN } from "@core/lib/massing/gelaendeSockel.js";

/**
 * One sheet of the plan set. `nr` = page in the plan set PDF (1-based). `formate.pdf`: "blatt" = the sheet can be printed on its own,
 * "plansatz" = it only exists as a page of the plan set. `formate.dxf`: "blatt" = own DXF, "paket" = only inside the package "Alle
 * Formate", null = no DXF (reason in `dxfGrund`, German i18n key).
 * @typedef {{schluessel: string, nr: number, art: "grundriss"|"schnitt"|"ansicht"|"iso"|"expose", titel: string,
 *   level?: number, achse?: "x"|"z", richtung?: "sued"|"ost"|"nord"|"west",
 *   formate: {pdf: "blatt"|"plansatz", dxf: "blatt"|"paket"|null}, dxfGrund?: string}} ModellBlatt
 */

/** Element lists of the model record that count as "somebody drew something". */
const GEZEICHNET = Object.freeze(["customWalls", "customSlabs", "customColumns", "customRoofs", "customZones"]);

/** Names of the elevations as the studio prints them (ansichtGrafik.js ANSICHT_NAMEN; the unit test holds both equal). */
const ANSICHT_TITEL = Object.freeze({ sued: "Ansicht Süd", ost: "Ansicht Ost", nord: "Ansicht Nord", west: "Ansicht West" });

/** Why elevations and the isometry have no DXF: their hidden edges are covered by white faces, which a DXF does not know. */
export const DXF_GRUND_KANTEN = "verdeckte Kanten sind im DXF noch nicht gerechnet";
/** Why the exposé has no DXF. */
export const DXF_GRUND_TEXTBLATT = "Textblatt mit Isometrie, nur als PDF";

/**
 * The outline the studio builds the hull from: the edited one, else the drawn area of type "footprint" (areas without a type count).
 * @param {any} modell @param {any} komplex
 * @returns {Array<{x: number, z: number}>|null} metres, null = none (the studio would fall back to its start rectangle)
 */
function umriss(modell, komplex) {
  if (Array.isArray(modell?.footprintM) && modell.footprintM.length >= 3) return modell.footprintM;
  const flaeche = (Array.isArray(komplex?.designated_areas) ? komplex.designated_areas : [])
    .find((/** @type {any} */ a) => Array.isArray(a?.points) && a.points.length >= 3 && (a.type ?? "footprint") === "footprint");
  return flaeche ? footprintToMeters(flaeche.points, komplex?.site_parcel) : null;
}

/**
 * Whether the project has a building model: an outline or at least one drawn element. Without this check the page would offer plans of
 * the studio's start rectangle (20 × 14 m), a building nobody designed.
 * @param {any} modell BimModel record or null
 * @param {any} [komplex] BuildingComplex record or null
 * @returns {boolean}
 */
export function hatModell(modell, komplex = null) {
  return !!umriss(modell, komplex) || GEZEICHNET.some((k) => Array.isArray(modell?.[k]) && modell[k].length > 0);
}

/**
 * The sheets of the plan set in its order: floor plan per storey (lowest first), sections A-A and B-B, the four elevations, isometry,
 * exposé. Draws nothing.
 * @param {any} modell BimModel record or null
 * @param {any} [komplex] BuildingComplex record or null
 * @returns {ModellBlatt[]} [] without a model
 */
export function modellBlaetter(modell, komplex = null) {
  if (!hatModell(modell, komplex)) return [];
  // the defaults useBuildingProgram gives a record without the program fields: 4 storeys of 3 m
  const model = createBuildingModel({
    footprintM: umriss(modell, komplex) ?? undefined,
    storeys: Number(modell?.storeys) > 0 ? Number(modell.storeys) : 4,
    storeyHeight: Number(modell?.storeyHeight) > 0 ? Number(modell.storeyHeight) : 3,
    geschosse: Array.isArray(modell?.geschosse) && modell.geschosse.length ? modell.geschosse : null,
    untergeschosse: untergeschosseAnzahl(modell?.untergeschosse),
  });
  const ebenen = [...new Set(model.walls.map((/** @type {any} */ w) => Number(w.level)).filter(Number.isFinite))].sort((a, b) => a - b);
  /** @type {Array<Omit<ModellBlatt, "nr">>} */
  const blaetter = [];
  for (const level of ebenen) {
    blaetter.push({ schluessel: planSchluessel({ art: "grundriss", level }), art: "grundriss", titel: `Grundriss ${ebeneName(model, level)}`.trim(), level, formate: { pdf: "blatt", dxf: "blatt" } });
  }
  for (const achse of /** @type {Array<"x"|"z">} */ (["x", "z"])) {
    blaetter.push({ schluessel: planSchluessel({ art: "schnitt", achse }), art: "schnitt", titel: `Schnitt ${achse === "z" ? "B-B" : "A-A"}`, achse, formate: { pdf: "blatt", dxf: "paket" } });
  }
  for (const richtung of ANSICHT_RICHTUNGEN) {
    blaetter.push({ schluessel: planSchluessel({ art: "ansicht", richtung }), art: "ansicht", titel: ANSICHT_TITEL[richtung], richtung, formate: { pdf: "blatt", dxf: null }, dxfGrund: DXF_GRUND_KANTEN });
  }
  blaetter.push({ schluessel: "iso", art: "iso", titel: "Isometrie", formate: { pdf: "plansatz", dxf: null }, dxfGrund: DXF_GRUND_KANTEN });
  blaetter.push({ schluessel: "expose", art: "expose", titel: "Exposé", formate: { pdf: "plansatz", dxf: null }, dxfGrund: DXF_GRUND_TEXTBLATT });
  return blaetter.map((b, i) => ({ ...b, nr: i + 1 }));
}

/**
 * The saved 2D views ("Ausschnitte") of the model; a saved 3D view is no plan.
 * @param {any} modell BimModel record or null
 * @returns {Array<{schluessel: string, id: string, titel: string, typ: string}>} typ "grundriss" | "schnitt" | "ansicht"
 */
export function ausschnittBlaetter(modell) {
  return ansichtLayerNormalisieren(modell?.ansicht_layer).ausschnitte
    .filter((a) => a.type !== "3d")
    .map((a) => ({ schluessel: `ausschnitt:${a.id}`, id: String(a.id), titel: String(a.name || a.id), typ: String(a.type) }));
}
