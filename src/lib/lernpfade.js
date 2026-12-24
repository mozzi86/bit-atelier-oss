// Plan 2030 E1 — guided first projects: three learning paths through the app and the running path's progress.
// The progress is one localStorage entry on this device; the steps are ticked by the user, nothing is inferred.
//
// In:  nothing (import-free, so node tests read it). Out: LERNPFADE, LERNPFAD_SCHLUESSEL, lernpfadStand(), lernpfadStarten(),
//      lernschrittSetzen(), naechsterSchritt().

/** @typedef {{id: string, titel: string, anleitung: string, ziel: string}} Lernschritt */
/** @typedef {{id: string, titel: string, zweck: string, schritte: Lernschritt[]}} Lernpfad */
/** @typedef {{aktiv: string, erledigt: string[]}} LernStand  erledigt: "<pfad>/<schritt>" keys of all paths */

export const LERNPFAD_SCHLUESSEL = "bit-atelier-lernpfad";
/** Window event after every change, so the card and the page bar stay in step. */
export const LERNPFAD_EREIGNIS = "bit-lernpfad";

const projekt = { id: "projekt", titel: "Projekt anlegen", anleitung: "Ein eigenes Übungsprojekt anlegen, Name und Ort genügen.", ziel: "/Projects?neu=1" };

/** German source texts (i18n keys). @type {ReadonlyArray<Lernpfad>} */
export const LERNPFADE = Object.freeze([
  { id: "entwurf", titel: "Vom Grundstück zum Grundriss", zweck: "Erstes Gebäude entwerfen.", schritte: [
    projekt,
    { id: "lage", titel: "Grundstück erfassen", anleitung: "Im Reiter „Standort & Karte“ die Parzelle zeichnen.", ziel: "/ComplexDesigner?tab=site" },
    { id: "koerper", titel: "Baukörper aufstellen", anleitung: "Im Massing-Studio einen Grundriss aufziehen und Geschosse wählen.", ziel: "/ComplexDesigner?tab=studio" },
    { id: "wohnungen", titel: "Wohnungen vorschlagen lassen", anleitung: "Über dem Massing-Studio „Mehrfamilienhaus aus dem Baukörper“ rechnen und übernehmen.", ziel: "/ComplexDesigner?tab=studio" },
    { id: "modell", titel: "Modell ansehen", anleitung: "Im BIM-Studio Wände, Fenster und Dach prüfen.", ziel: "/ComplexDesigner?tab=bim" },
    { id: "plaene", titel: "Pläne ausgeben", anleitung: "Auf der Seite „Pläne“ einen Grundriss öffnen und das Paket mit allen Formaten erzeugen.", ziel: "/Plaene" },
  ] },
  { id: "kosten", titel: "Kosten und Ausschreibung", zweck: "Vom Modell zur Kostenschätzung und zum LV.", schritte: [
    projekt,
    { id: "kosten", titel: "Kosten berechnen", anleitung: "In der AVA die Kostenberechnung öffnen und die Ansätze prüfen.", ziel: "/AVA?tab=kostenberechnung" },
    { id: "lv", titel: "Leistungsverzeichnis", anleitung: "Positionen ansehen und eine Menge nachvollziehen.", ziel: "/AVA?tab=lv" },
    { id: "vergabe", titel: "Ausschreibung", anleitung: "Ein Gewerk für die Ausschreibung zusammenstellen. Nichts wird von selbst versendet.", ziel: "/AVA?tab=tender" },
  ] },
  { id: "pruefen", titel: "Modell prüfen", zweck: "Am Beispielmodell Befunde finden und weitergeben.", schritte: [
    { id: "beispiel", titel: "Beispielmodell prüfen", anleitung: "Die Prüfung mit dem Beispielmodell starten und einen Befund öffnen.", ziel: "/ModelCheck?beispiel=1" },
    { id: "tickets", titel: "Befunde verfolgen", anleitung: "Im BIM-Viewer die Tickets ansehen.", ziel: "/BimViewer" },
    { id: "bericht", titel: "Bericht", anleitung: "Unter Berichte & Dokumente einen Bericht erzeugen.", ziel: "/Reports" },
  ] },
]);

const speicher = () => (typeof localStorage === "undefined" ? null : localStorage);

/** @param {any} [ort] Storage (tests) @returns {LernStand} */
export function lernpfadStand(ort = speicher()) {
  try {
    const s = JSON.parse(ort?.getItem(LERNPFAD_SCHLUESSEL) || "{}");
    return { aktiv: LERNPFADE.some((p) => p.id === s.aktiv) ? s.aktiv : "", erledigt: Array.isArray(s.erledigt) ? s.erledigt.map(String) : [] };
  } catch {
    return { aktiv: "", erledigt: [] };
  }
}

function speichern(/** @type {LernStand} */ stand, /** @type {any} */ ort) {
  try { ort?.setItem(LERNPFAD_SCHLUESSEL, JSON.stringify(stand)); } catch { /* storage blocked: the path lasts for this page only */ }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(LERNPFAD_EREIGNIS, { detail: stand }));
  return stand;
}

/** Starts (or, with "", ends) a path. A finished path starts over. @param {string} id @param {any} [ort] */
export function lernpfadStarten(id, ort = speicher()) {
  const s = lernpfadStand(ort), pfad = LERNPFADE.find((p) => p.id === id);
  if (pfad && !naechsterSchritt(pfad, s.erledigt)) s.erledigt = s.erledigt.filter((k) => !k.startsWith(`${id}/`));
  return speichern({ ...s, aktiv: pfad ? id : "" }, ort);
}

/** @param {string} pfad @param {string} schritt @param {boolean} fertig @param {any} [ort] */
export function lernschrittSetzen(pfad, schritt, fertig, ort = speicher()) {
  const s = lernpfadStand(ort), key = `${pfad}/${schritt}`;
  const rest = s.erledigt.filter((k) => k !== key);
  return speichern({ ...s, erledigt: fertig ? [...rest, key] : rest }, ort);
}

/** First open step of a path, or null when all are done. @param {Lernpfad} pfad @param {string[]} erledigt */
export function naechsterSchritt(pfad, erledigt) {
  return pfad.schritte.find((s) => !erledigt.includes(`${pfad.id}/${s.id}`)) || null;
}
