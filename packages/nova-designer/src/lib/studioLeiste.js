// studioLeiste.js — pure helpers of the ordered BIM studio header (plan 115-09, W-1115-09, decisions D-115-01 … D-115-05).
//
// The header of the building model has three zones: house · view · output (D-115-01). The house settings sit in a fold-out
// field "Haus"; the header shows one summary line of them (D-115-02). The current storey is a narrow strip at the drawing with
// Page Up / Page Down (D-115-03). The tool box has four groups (D-115-05). This module holds the parts of that which can be
// tested without React: the summary text, the storey step and the group order.
//
// In:  storey count, basements, roof form and pitch (as the studio holds them); the storey list of ebenenListe().
// Out: strings and levels; no side effects.

/** Roof form → German name as shown in the header (the same words as the roof select of the house field). */
export const DACHFORM_NAMEN = Object.freeze({ flach: "Flachdach", sattel: "Satteldach", walm: "Walmdach", pult: "Pultdach" });

/**
 * Tool box groups in the order of the Archicad tool box (KONZEPT-EIN-VIEWER §6c). D-115-05: four groups; "HLS" only once it
 * has tools, so it is not listed here.
 * @type {ReadonlyArray<{id: "auswahl"|"planung"|"sichten"|"dokumentation", label: string}>}
 */
export const WERKZEUG_GRUPPEN = Object.freeze([
  { id: "auswahl", label: "Auswahl" },
  { id: "planung", label: "Planung" },
  { id: "sichten", label: "Sichten" },
  { id: "dokumentation", label: "Dokumentation" },
]);

/**
 * One line summary of the house settings for the header button "Haus" (D-115-02), e.g. "2 Geschosse · 1 UG · Satteldach 42°".
 * @param {{storeys: number, untergeschosse?: number, dachform?: string, dachneigung?: number}} haus storeys above ground (count),
 *   basements (count), roof form key (flach|sattel|walm|pult), roof pitch in degrees
 * @param {(s: string) => string} [t] translation function (identity when omitted)
 * @returns {string} the summary; the pitch is left out for a flat roof
 */
export function hausZusammenfassung(haus, t = (s) => s) {
  const n = Math.max(1, Math.round(Number(haus?.storeys) || 1));
  const teile = [`${n} ${t(n === 1 ? "Geschoss" : "Geschosse")}`];
  const ug = Math.max(0, Math.round(Number(haus?.untergeschosse) || 0));
  if (ug > 0) teile.push(`${ug} ${t("UG")}`);
  const form = haus?.dachform && DACHFORM_NAMEN[/** @type {keyof typeof DACHFORM_NAMEN} */ (haus.dachform)] ? haus.dachform : "flach";
  const name = t(DACHFORM_NAMEN[/** @type {keyof typeof DACHFORM_NAMEN} */ (form)]);
  const neigung = Number(haus?.dachneigung);
  teile.push(form !== "flach" && Number.isFinite(neigung) ? `${name} ${Math.round(neigung)}°` : name);
  return teile.join(" · ");
}

/**
 * The storey one step up or down from the current one (Page Up / Page Down at the storey strip, D-115-03).
 * @param {Array<{level: number}>} ebenen storey levels ascending (ebenenListe of the model)
 * @param {number} level current storey level (may lie outside the list; it is clamped first)
 * @param {1|-1} richtung +1 = one storey up, -1 = one storey down
 * @returns {number|null} the new level, or null at the top / bottom storey or without storeys
 */
export function geschossSchritt(ebenen, level, richtung) {
  const stufen = (Array.isArray(ebenen) ? ebenen : []).map((e) => e.level).filter(Number.isFinite).sort((a, b) => a - b);
  if (!stufen.length) return null;
  let i = stufen.indexOf(level);
  if (i < 0) i = level < stufen[0] ? 0 : stufen.length - 1; // clamp like ebeneKlemmen
  const j = i + (richtung > 0 ? 1 : -1);
  return j < 0 || j >= stufen.length ? null : stufen[j];
}
