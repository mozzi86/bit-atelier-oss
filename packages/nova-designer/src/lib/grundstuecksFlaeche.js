// Plot area — ONE value for the whole Komplex-Designer, every other source listed next to it.
//
// In:  the design record (BuildingComplex: site_parcel, site_area, grundstueck.flurstuecke), the saved
//      location and, for the location tab, the [lng, lat] ring on the map.
// Out: the plot area in m² (from the site_parcel polygon, the boundary all tabs draw), its source, and
//      the values of the other sources that differ from it — shown to the user, never silently used.
//
// Background (fix/projekt-daten-sync, issue 1): the location tab rebuilt the parcel from its map ring
// with buildSiteParcel, which snapped every corner to a whole canvas unit (1.25 m). A plot whose corners
// were edited in the site planning (fractional canvas units) therefore showed another area there than
// in Massing / Baufeld, and "Standort übernehmen" stored the snapped copy over the edited plot.

import { polygonAreaM2, polygonAreaPx, metersPerPixel } from "@core/lib/geo";
import { canvasPointToLngLat } from "@designer/lib/maplibreStyles";
import { buildSiteParcel } from "@designer/lib/siteParcel";

/**
 * A stored drawn parcel as an open [lng, lat] ring around the saved location (the ring the map shows).
 * @param {any} parcel site_parcel (canvas units, m_per_px)
 * @param {{lat: number, lng: number}|null} ort saved location (degrees)
 * @returns {Array<[number, number]>} ring, [] without parcel or location
 */
export function parzelleAlsRing(parcel, ort) {
  if (!parcel || !Array.isArray(parcel.points) || parcel.points.length < 3 || typeof ort?.lat !== "number" || typeof ort?.lng !== "number") return [];
  const mpp = Number(parcel.m_per_px) > 0 ? Number(parcel.m_per_px) : undefined;
  return parcel.points.map((q) => /** @type {[number, number]} */ (canvasPointToLngLat(q, ort.lat, ort.lng, mpp)));
}

/**
 * The ring "Standort übernehmen" hands on: only a ring the person drew anew replaces the plot; the saved
 * plot shown on the map (unchanged) is not re-derived (that re-derivation changed its area and scale).
 * @param {Array<[number, number]>} ring map ring [lng, lat]
 * @param {boolean} ringGespeichert true while the ring is the unchanged saved parcel
 * @returns {Array<[number, number]>|null} ring to apply, or null = keep the stored plot
 */
export function ringFuerUebernahme(ring, ringGespeichert) {
  if (ringGespeichert || !Array.isArray(ring) || ring.length < 3) return null;
  return ring;
}

/**
 * Area preview of the location tab.
 * @param {{ring: Array<[number, number]>, ringGespeichert: boolean, parcel: any, ort: {lat: number, lng: number}}} q
 *   ring on the map, whether it is the unchanged saved parcel, the stored parcel and the location (degrees)
 * @returns {{m2: number, gespeichertM2: number|null, abweichungM2: number}} area of the ring (m², rounded), area of the
 *   stored parcel (m², null without one) and the difference ring − stored (m², 0 without stored parcel)
 */
export function standortParzellenVorschau({ ring, ringGespeichert, parcel, ort }) {
  const gespeichertM2 = parcel && Array.isArray(parcel.points) && parcel.points.length >= 3 ? polygonAreaM2(parcel.points, parcel) : null;
  if (ringGespeichert && gespeichertM2 != null) return { m2: gespeichertM2, gespeichertM2, abweichungM2: 0 };
  if (!Array.isArray(ring) || ring.length < 3) return { m2: 0, gespeichertM2, abweichungM2: 0 };
  const neu = buildSiteParcel(ring, ort.lat, ort.lng);
  const m2 = polygonAreaM2(neu.points, neu);
  return { m2, gespeichertM2, abweichungM2: gespeichertM2 == null ? 0 : m2 - gespeichertM2 };
}

/**
 * @typedef {{quelle: "site_area"|"flurstuecke"|"parzelle", m2: number}} FlaechenAbweichung
 * @typedef {{m2: number, quelle: string, dokument: string|null, seite: string|null}} MassgeblicheFlaeche
 */

/**
 * Authoritative plot area (decision of the planner, e.g. "laut B-Plan"), stored on the design record as
 * `grundstueck_massgeblich` = {m2, quelle, dokument?, seite?}. It wins over the drawn parcel and the cached
 * site_area in every tab (fix/projekt-daten-sync, follow-up of issue 1). Not set, not a positive number or
 * without a source note = null: an authoritative value without a source is not accepted.
 * @param {any} komplex BuildingComplex record
 * @returns {MassgeblicheFlaeche|null}
 */
export function massgeblicheFlaeche(komplex) {
  const g = komplex?.grundstueck_massgeblich;
  const m2 = Number(g?.m2);
  const quelle = typeof g?.quelle === "string" ? g.quelle.trim() : "";
  if (!g || !Number.isFinite(m2) || m2 <= 0 || !quelle) return null;
  const text = (/** @type {any} */ v) => (v == null || String(v).trim() === "" ? null : String(v).trim());
  return { m2: Math.round(m2 * 100) / 100, quelle, dokument: text(g.dokument), seite: text(g.seite) };
}

/**
 * Normalised record to store from the location tab's inputs; null clears the authoritative value.
 * @param {{m2: any, quelle: any, dokument?: any, seite?: any}} eingabe
 * @returns {MassgeblicheFlaeche|null}
 */
export function massgeblicheFlaecheAusEingabe(eingabe) {
  return massgeblicheFlaeche({ grundstueck_massgeblich: eingabe });
}

/**
 * Short source text, e.g. "B-Plan · Hausplan.pdf S. 1".
 * @param {MassgeblicheFlaeche|null} mf
 * @returns {string}
 */
export function massgeblichQuelleText(mf) {
  if (!mf) return "";
  return [mf.quelle, [mf.dokument, mf.seite ? `S. ${mf.seite}` : null].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
}

/**
 * The plot area as a plain number for panels that used complexData.site_area (landscape, sustainability):
 * authoritative value, else the parcel polygon, else the cached site_area, else null.
 * @param {any} komplex
 * @returns {number|null}
 */
export function grundstuecksFlaecheM2(komplex) {
  const g = grundstuecksFlaeche(komplex);
  if (g.m2 != null && g.m2 > 0) return g.m2;
  const s = Number(komplex?.site_area);
  return Number.isFinite(s) && s > 0 ? s : null;
}

/**
 * The plot area of a design record. Precedence: 1. the authoritative value (grundstueck_massgeblich, with its
 * source), 2. the site_parcel polygon (what Baufeld-Planung and Massing draw). The stored `site_area` is only a
 * cached copy and the parcels (Flurstücke) are a second input; with an authoritative value the drawn parcel is
 * one more such source. Sources differing by 1 m² or more are listed so the user sees them; never used silently.
 * @param {any} komplex BuildingComplex record (grundstueck_massgeblich, site_parcel, site_area, grundstueck)
 * @returns {{m2: number|null, quelle: "massgeblich"|"parzelle"|null, quelleText: string, geschaetzt: boolean, parzelleM2: number|null, abweichungen: FlaechenAbweichung[]}}
 *   area in m² (null without any), its source, the source note, estimate flag (generic start square), the drawn
 *   polygon area and the differing sources
 */
export function grundstuecksFlaeche(komplex) {
  const mf = massgeblicheFlaeche(komplex);
  const parcel = komplex?.site_parcel;
  const hatParzelle = !!parcel && Array.isArray(parcel.points) && parcel.points.length >= 3;
  const parzelleM2 = hatParzelle ? polygonAreaM2(parcel.points, parcel) : null;
  if (!mf && !hatParzelle) return { m2: null, quelle: null, quelleText: "", geschaetzt: false, parzelleM2: null, abweichungen: [] };
  const m2 = mf ? mf.m2 : /** @type {number} */ (parzelleM2);
  /** @type {FlaechenAbweichung[]} */
  const abweichungen = [];
  if (mf && parzelleM2 != null && Math.abs(parzelleM2 - m2) >= 1) abweichungen.push({ quelle: "parzelle", m2: parzelleM2 });
  const gespeichert = Number(komplex?.site_area);
  const bezug = mf ? m2 : /** @type {number} */ (parzelleM2);
  if (Number.isFinite(gespeichert) && gespeichert > 0 && Math.abs(Math.round(gespeichert) - bezug) >= 1 && Math.round(gespeichert) !== parzelleM2) abweichungen.push({ quelle: "site_area", m2: Math.round(gespeichert) });
  const flurstuecke = Array.isArray(komplex?.grundstueck?.flurstuecke) ? komplex.grundstueck.flurstuecke : [];
  if (hatParzelle && flurstuecke.length && parcel.source !== "flurstuecke") {
    const mpp = metersPerPixel(parcel);
    const summe = Math.round(flurstuecke.reduce((s, f) => s + (Array.isArray(f?.polygon) ? polygonAreaPx(f.polygon) : 0), 0) * mpp * mpp);
    if (summe > 0 && Math.abs(summe - bezug) >= 1) abweichungen.push({ quelle: "flurstuecke", m2: summe });
  }
  return {
    m2, quelle: mf ? "massgeblich" : "parzelle", quelleText: massgeblichQuelleText(mf),
    geschaetzt: !mf && parcel?.assumed === true, parzelleM2, abweichungen,
  };
}
