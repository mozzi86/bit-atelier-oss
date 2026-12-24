// gelaendeLandXml.js — the terrain layers of the BIM studio as LandXML surfaces (Plan 2030 D3): which height ±0,00 has and what the file says
// about it. The file goes to the civil engineer, so every assumption stands in the description of the surface itself.
//
// In:  terrain layers (gelaendeEbenen), georeference of the survey, footprint. Out: gelaendeBezug(), gelaendeFlaechen(). Pure.
import { hoeheBei } from "../massing/gelaendeEbenen.js";
import { drehungFehlt, modellZuGeo } from "../zeigen/xrPasspunkte.js";
import { rasterFlaeche } from "./landXml.js";

/** @typedef {import("../massing/gelaendeEbenen.js").GelaendeEbenen} GelaendeEbenen */

/**
 * NHN height of ±0,00 for the export.
 * @param {GelaendeEbenen} ebenen
 * @param {any} geo bauaufnahme_layer.georeferenz (okff_eg_nhn in m above sea level)
 * @param {boolean} demo the elevation model is the invented offline stand-in: its heights give no reference
 * @returns {{null_m: number, text: string}} null_m = m added to the model heights (0 without a reference); text = for the surface description
 */
export function gelaendeBezug(ebenen, geo, demo) {
  const okff = geo?.okff_eg_nhn;
  if (okff != null && okff !== "" && Number.isFinite(Number(okff))) return { null_m: Number(okff), text: "Höhen in m ü. NHN" };
  const regel = demo ? null : ebenen.bezugNHN_m;
  if (regel == null) return { null_m: 0, text: "Höhen bezogen auf ±0,00" };
  return { null_m: regel, text: `Höhen in m ü. NHN; ±0,00 = ${regel.toFixed(2).replace(".", ",")} m angenommen aus dem Höhenmodell 90 m, nicht vermessen` };
}

/**
 * Existing and new ground as surfaces with the building edge as breakline.
 * @param {{ebenen: GelaendeEbenen, geo: any, demo: boolean, umriss: Array<{x: number, z: number}>|null|undefined}} q umriss in model metres
 * @returns {import("./landXml.js").Flaeche[]} grid coordinates with a project origin, else x / −z of the model; the offline stand-in is left out
 */
export function gelaendeFlaechen({ ebenen, geo, demo, umriss }) {
  const bezug = gelaendeBezug(ebenen, geo, demo);
  const abbild = (/** @type {[number, number, number]} */ m) => { const p = modellZuGeo(geo, m); return { e: p ? p.e : m[0], n: p ? p.n : -m[2], h: m[1] + bezug.null_m }; };
  const ring = umriss?.length ? [...umriss, umriss[0]] : [];
  const flaechen = /** @type {const} */ ([["Gelände Bestand", demo ? null : ebenen.bestand, ebenen.quelleBestand], ["Gelände neu", ebenen.neu, ebenen.quelleNeu]]);
  return flaechen.flatMap(([name, g, quelle]) => (g ? [rasterFlaeche(g, { name, abbild,
    beschreibung: `Quelle: ${quelle === "hoehenmodell" ? "Höhenmodell 90 m, nur für die Vorplanung" : quelle === "ecken" ? "Höhen je Gebäudeecke" : "Massing-Studio"}; ${bezug.text}${drehungFehlt(geo) ? "; Drehung nicht eingetragen, Planachsen als Gitternord angenommen" : ""}`,
    kanten: ring.length ? [{ name: "Gebäudekante", punkte: ring.map((p) => /** @type {[number, number, number]} */ ([p.x, hoeheBei(g, p), p.z])) }] : [] })] : []));
}
