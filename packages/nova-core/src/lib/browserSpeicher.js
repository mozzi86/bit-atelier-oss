// Registry of every browser-storage key the app actually uses (Plan 80-05,
// EINST-04, 57-06 finding G-4): one list, guarded by a test that scans the
// source tree, so the cookie policy (rechtstexte.jsx) and the Datenschutz
// settings area can never drift from the code again the way the old hand-kept
// table in rechtstexte.jsx already had ("bit-atelier-rundgang" and
// "bit-atelier-sicherung-spaeter" were both missing from it, see the plan's
// truth statement).
//
// In:  nothing (pure data + pure readers). Out: BROWSER_SCHLUESSEL and three
// small helpers used by rechtstexte.jsx (CookieRichtlinieText), the
// Datenschutz settings area (a full table + "delete only what is deletable")
// and browserSpeicher.test.js (the guard itself).

/**
 * One browser-storage entry.
 * @typedef {object} BrowserSchluessel
 * @property {string|null} schluessel storage key, or null for the two rows
 *   that name a whole storage mechanism instead of one key (IndexedDB, the
 *   service worker's Cache Storage)
 * @property {"localStorage"|"sessionStorage"|"IndexedDB"|"Cache Storage"} speicher
 * @property {string} zweck German purpose text, shown via t()
 * @property {"notwendig"|"Einwilligung"} kategorie § 25 TDDDG basis — "notwendig"
 *   needs no consent (Abs. 2 Nr. 2), "Einwilligung" is opt-in only (Abs. 1)
 * @property {string} fassung which build(s) carry this entry (German source text)
 * @property {boolean} loeschbar true when "Lokale Einstellungen löschen"
 *   (DatenschutzBereich) may remove it without breaking the app for the visitor
 * @property {boolean} inRichtlinie true when the row belongs in the public
 *   cookie policy (CookieRichtlinieText) — every entry here does today, but the
 *   field stays explicit so a future device-only debug key does not have to
 * @property {boolean} [geraetecache] true for the narrower "Gerätespeicher
 *   leeren" action (DatenBereich, 80-05 Task 4): device-only viewer caches, as
 *   opposed to "Lokale Einstellungen löschen" (DatenschutzBereich), which
 *   clears every `loeschbar` row
 * @property {string} [altPraefix] prefix of the keys an earlier version wrote for
 *   the same data (one per project); they count as this row and go with it
 */

// The registry data lives in this intermediate array, typed directly (not the
// exported `const` below): tsc only applies an array literal's element types
// top-down from a declaration it annotates DIRECTLY (the usual
// `const x: T[] = [...]` pattern) — annotating the RESULT of
// Object.freeze(...) instead checks the literal bottom-up and widens every
// string field to plain `string`, which then fails against BrowserSchluessel's
// narrower unions (speicher, kategorie).
/** @type {BrowserSchluessel[]} */
const EINTRAEGE = [
  { schluessel: 'bit-atelier-lernpfad', speicher: 'localStorage', zweck: 'Laufender Lernpfad und erledigte Schritte', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'lang', speicher: 'localStorage', zweck: 'Gewählte Oberflächensprache', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'nc-theme', speicher: 'localStorage', zweck: 'Hell/Dunkel-Darstellung', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'sidebar:collapsed', speicher: 'localStorage', zweck: 'Zustand der Seitenleiste', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'currentProjectId', speicher: 'localStorage', zweck: 'Kennung des zuletzt geöffneten Projekts', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'bit.erste-schritte', speicher: 'localStorage', zweck: 'Erledigte Schritte der Einführung im Massing-Studio', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  { schluessel: 'bit.brillen', speicher: 'localStorage', zweck: 'Gewählte Brille je Planansicht im Gebäudemodell', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  // 23.12.2026: switches of the cost lens of the 3D view (scale, numbers, per m², gross/net, escalation) — a view preference, safe to delete.
  { schluessel: 'bit.kostenBrille', speicher: 'localStorage', zweck: 'Schalter der Kosten-Brille in der 3D-Ansicht des Gebäudemodells', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  // 115-03: switch "Alle Reiter zeigen" of the Komplex-Designer (tabs per kind of project) — a view preference, safe to delete.
  { schluessel: 'bit.designer.alle-reiter', speicher: 'localStorage', zweck: 'Schalter „Alle Reiter zeigen“ im Komplex-Designer', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // Plan 2030 D4: inputs of the outdoor maps, one entry for all projects (useAussenraumAngaben.js of the designer).
  { schluessel: 'bit-aussenraum', speicher: 'localStorage', zweck: 'Eingaben der Außenraum-Karten je Projekt (Verkehrszahlen, Windrichtung, Tag)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false, altPraefix: 'bit-aussenraum-' },
  // 104-05: object snap switches (F3/F8/F9/F10) — a device setting like the lens choice above.
  { schluessel: 'bit.fang', speicher: 'localStorage', zweck: 'Fang-Einstellungen der Zeichenflächen (Objektfang, Ortho, Polar, Raster)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  { schluessel: 'nc-bim-favs', speicher: 'localStorage', zweck: 'Favoriten im Gebäudemodell', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  { schluessel: 'bit-atelier.ifc.autoload.v1', speicher: 'localStorage', zweck: 'Einstellung „IFC automatisch laden“ (Dateiname)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: true },
  // Drawing content is the visitor's own work, not a device setting — deleting
  // it silently alongside a theme/language reset would be a data loss, not a cleanup.
  { schluessel: 'bit-sketch-demo-v1', speicher: 'localStorage', zweck: 'Zeichnung des Skizzen-Studios', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: false, inRichtlinie: true, geraetecache: false },
  // New in 80-01 (People.jsx): dismissible notice, same "device setting" shape
  // as the others in this group, so it is safe to bulk-delete.
  { schluessel: 'bit-atelier-personal-hinweis', speicher: 'localStorage', zweck: 'Geschlossener Datenschutzhinweis auf der Personal-Seite', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 83-02: the six demo keys (terms gate, display name, header strip, usage-log
  // consent and log, tour progress) went with the online demo. The legacy
  // database blob stays: demoDb.js still reads it once to migrate it.
  { schluessel: 'bit-atelier-demo-db-v1', speicher: 'localStorage', zweck: 'Altbestand der Browser-Datenbank vor der Umstellung auf IndexedDB; wird nur noch gelesen und migriert', kategorie: 'notwendig', fassung: 'lokale Fassung', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: 'sb-…-auth-token', speicher: 'localStorage', zweck: 'Anmeldesitzung (Supabase); bis zur Abmeldung', kategorie: 'notwendig', fassung: 'Cloud-Betrieb', loeschbar: false, inRichtlinie: true, geraetecache: false },
  // New: the header's own "save later" snooze (src/demo/SpeicherStatus.jsx) —
  // session-only by design, so it stays out of the deletable set too (it is
  // gone with the tab already).
  { schluessel: 'bit-atelier-sicherung-spaeter', speicher: 'sessionStorage', zweck: 'Sicherungs-Hinweis für diese Sitzung ausgeblendet', kategorie: 'notwendig', fassung: 'lokale Fassung', loeschbar: false, inRichtlinie: true, geraetecache: false },
  // 92-01: "Später" in the update banner — the version number whose banner the user hid.
  { schluessel: 'bit.update.spaeter', speicher: 'localStorage', zweck: 'Update-Hinweis für eine bestimmte Version ausgeblendet („Später“)', kategorie: 'notwendig', fassung: 'lokale Fassung', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 81-02: time tracking — the running device timer (work in progress: a reset would
  // lose the minutes, so not deletable in bulk) and the person chosen under "Stunden für".
  { schluessel: 'bit-atelier.zeit.timer.v1', speicher: 'localStorage', zweck: 'Laufender Timer der Zeiterfassung (Startzeit und Projekt)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: 'bit-atelier.zeit.person.v1', speicher: 'localStorage', zweck: 'Auswahl „Stunden für“ der Zeiterfassung auf diesem Gerät', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 82-03: source filter of the agenda "Fristen & Termine" (QuellenFilter.jsx) — a device setting.
  { schluessel: 'bit-atelier-fristen-quellen', speicher: 'localStorage', zweck: 'Quellenfilter der Agenda „Fristen & Termine“', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 72-07: recently opened projects of this device (ids only, at most 5) — a convenience.
  { schluessel: 'bit-atelier-zuletzt-projekte', speicher: 'localStorage', zweck: 'Zuletzt geöffnete Projekte (höchstens 5 Projekt-IDs) für die Projektwahl', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 72-20: work focus of the sidebar ("Wofür sind Sie hier?") — a display setting, no permission.
  { schluessel: 'bit-atelier-fokus', speicher: 'localStorage', zweck: 'Arbeitsfokus der Seitenleiste („Wofür sind Sie hier?“)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  { schluessel: 'bit-atelier-ansicht-als', speicher: 'localStorage', zweck: '„Ansicht als …“: gewählter Nutzer dieses Geräts (keine Anmeldung)', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: true, inRichtlinie: true, geraetecache: false },
  // 94-03: the fee calculator's hand-over to the offer wizard, kept until an offer is created.
  { schluessel: 'bit-honorar-vorschlag', speicher: 'sessionStorage', zweck: 'Werte aus dem HOAI-Rechner für das nächste Honorarangebot; endet mit dem Tab', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: 'bit-ladefehler-neugeladen:', speicher: 'sessionStorage', zweck: 'Zeitpunkt des einmaligen automatischen Neuladens nach einem Modul-Ladefehler je Seite (Schutz vor einer Neulade-Schleife); endet mit dem Tab', kategorie: 'notwendig', fassung: 'alle Fassungen', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: 'kitool.verlauf.v1', speicher: 'sessionStorage', zweck: 'Chatverlauf des KI-Assistenten (max. 200 Nachrichten); endet mit dem Tab', kategorie: 'notwendig', fassung: 'lokale Fassung mit Harness', loeschbar: false, inRichtlinie: true, geraetecache: false },
  // 93-10: desktop client only — path, size and modification time of the .bitproj this state was opened
  // from, for "Zurück in die Datei speichern". Local on purpose (the path must never travel in an export).
  { schluessel: 'bit-atelier.dateiquelle.v1', speicher: 'localStorage', zweck: 'Verknüpfte Projektdatei (Pfad, Größe, Änderungszeit) für „Zurück in die Datei speichern“', kategorie: 'notwendig', fassung: 'Desktop-Client', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: null, speicher: 'IndexedDB', zweck: 'Sämtliche Projekt- und Eingabedaten der lokalen Fassung', kategorie: 'notwendig', fassung: 'lokale Fassung', loeschbar: false, inRichtlinie: true, geraetecache: false },
  { schluessel: null, speicher: 'Cache Storage', zweck: 'Anwendungsdateien für den Offline-Betrieb', kategorie: 'notwendig', fassung: 'lokale Fassung', loeschbar: false, inRichtlinie: true, geraetecache: false },
];

/**
 * Every key this app writes to a browser storage, in the same order the cookie
 * policy has shown since 57-06, with the "save later" snooze 80-05 added (the
 * demo keys were removed in 83-02). Grep stand 27.09.2026
 * (see 80-05-PLAN.md read_first); a key introduced later — by this lane or Spur B
 * — belongs here first (browserSpeicher.test.js fails the build otherwise).
 * @type {ReadonlyArray<Readonly<BrowserSchluessel>>}
 */
export const BROWSER_SCHLUESSEL = Object.freeze(EINTRAEGE.map((e) => Object.freeze(e)));

/**
 * Keys in a storage that start with a prefix of an earlier version.
 * @param {{length?: number, key?: (i: number) => (string|null)}} speicher
 * @param {string|undefined} praefix
 * @returns {string[]}
 */
function alteSchluessel(speicher, praefix) {
  if (!praefix) return [];
  return Array.from({ length: speicher.length ?? 0 }, (_, i) => speicher.key?.(i) ?? '').filter((k) => k.startsWith(praefix));
}

/**
 * Registry keys that are actually present in a given storage object. Read
 * access goes through try/catch: a blocked storage (private window, denied
 * permission) must read as "nothing is set", not throw.
 * @param {{getItem: (key: string) => (string|null), length?: number, key?: (i: number) => (string|null)}|null|undefined} speicher
 *   window.localStorage or window.sessionStorage (or a stub in tests)
 * @returns {string[]} present keys, registry order
 */
export function vorhandeneSchluessel(speicher) {
  const gefunden = [];
  if (!speicher) return gefunden;
  for (const eintrag of BROWSER_SCHLUESSEL) {
    if (!eintrag.schluessel) continue; // IndexedDB/Cache Storage rows have no single key to probe
    try {
      if (speicher.getItem(eintrag.schluessel) != null || alteSchluessel(speicher, eintrag.altPraefix).length) gefunden.push(eintrag.schluessel);
    } catch {
      /* blocked storage: this key counts as absent, not as an error */
    }
  }
  return gefunden;
}

/**
 * Keys "Lokale Einstellungen löschen" (DatenschutzBereich) is allowed to
 * remove — device settings only, never anything that would re-trigger a gate
 * (the AGB/user keys), lose the visitor's own drawing, or half-delete a
 * consent record the withdrawal flow already owns.
 * @returns {string[]} registry order
 */
export function loeschbareSchluessel() {
  return BROWSER_SCHLUESSEL.filter((e) => e.loeschbar && e.schluessel).map((e) => e.schluessel);
}

/**
 * "Lokale Einstellungen löschen": removes every deletable key, including the
 * keys an earlier version left behind (altPraefix) — otherwise the next read
 * would bring the deleted values back (finding Q-4).
 * @param {{removeItem: (key: string) => void, length?: number, key?: (i: number) => (string|null)}} speicher
 */
export function einstellungenEntfernen(speicher) {
  for (const { schluessel, altPraefix, loeschbar } of BROWSER_SCHLUESSEL) {
    if (!loeschbar || !schluessel) continue;
    try {
      for (const k of [schluessel, ...alteSchluessel(speicher, altPraefix)]) speicher.removeItem(k);
    } catch {
      /* blocked storage — nothing to remove there anyway */
    }
  }
}

/**
 * Rows the public cookie policy (CookieRichtlinieText) shows, in registry
 * order. Every entry qualifies today; the filter stays so a future
 * device-only debug key can opt out explicitly instead of by omission.
 * @returns {ReadonlyArray<Readonly<BrowserSchluessel>>}
 */
export function richtlinienZeilen() {
  return BROWSER_SCHLUESSEL.filter((e) => e.inRichtlinie);
}

/**
 * Keys "Gerätespeicher leeren" (DatenBereich) clears: device-only viewer
 * caches (IFC autoload, BIM favourites) — a narrower, browsing-focused action
 * than "Lokale Einstellungen löschen" (DatenschutzBereich), which clears every
 * `loeschbar` row including language/theme/sidebar state.
 * @returns {string[]} registry order
 */
export function geraetespeicherSchluessel() {
  return BROWSER_SCHLUESSEL.filter((e) => e.geraetecache && e.schluessel).map((e) => e.schluessel);
}
