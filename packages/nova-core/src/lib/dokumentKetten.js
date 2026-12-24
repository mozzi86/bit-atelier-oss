// dokumentKetten.js — the machine-readable register of the client document chains (12.12.2026).
// One entry per link of the chain: what it is for, which records it reads, what it produces, where it lives in the app
// and how a script or an agent runs it. The KI-Harness (tool "dokumentkette", skill /dokumentkette) and the MCP server read this
// register instead of guessing, so app, scripts and agents share one description.
//
// 23.12.2026 (part B5): `eingaben` names the input groups of each link (kettenEingaben.js); `liest` is derived from them. kettenStand.js
// compares them with the state in which a document was made, so an input missing here makes an outdated document look current. Raise
// `fassung` when the layout or the calculation of a document changes: every document made before then counts as outdated.
//
// In:  nothing. Out: DOKUMENT_KETTEN (frozen list), ketteNachId(). Pure data.

import { eingabeNachId } from './kettenEingaben.js';

/**
 * @typedef {object} KettenGlied
 * @property {string} id stable key (also the sub-command of scripts/dokumentkette.mjs where one exists)
 * @property {string} titel German title as shown to users
 * @property {string} zweck what the link produces and why, one or two sentences (German, for the agent's answer)
 * @property {string[]} eingaben ids of the input groups (kettenEingaben.js)
 * @property {string[]} liest entities / fields read (e.g. "LVPosition", "Project.kosten_zuschlaege"), derived from eingaben
 * @property {number} fassung version of the document's layout and calculation
 * @property {'dokument'|'eingebettet'|'buendel'} erzeugung own document, part of another one, or a bundle of finished PDF files
 * @property {string} [erzeugt_mit] eingebettet: id of the link whose document contains it
 * @property {string} ergebnis output kind and format
 * @property {string} modul source module (repo path)
 * @property {string|null} befehl command line (null = app only)
 * @property {string|null} ui where in the app (route → card / button), null = script only
 * @property {string[]} nach ids of links that should exist before this one (order of the chain)
 */

/** Input groups of every link that shows costs. */
const KOSTEN = ['lv', 'saetze', 'reserve_vorgabe'];
const STEIGERUNG = ['ps_auswahl', 'ps_reihe', 'ps_termine', 'ps_preisstaende'];
/** Head of the approval paperwork; cost documents print the project name only. */
const KOPF = ['projektname', 'bauherr', 'anschrift'];

/** @type {ReadonlyArray<KettenGlied>} */
export const DOKUMENT_KETTEN = Object.freeze(/** @type {Array<Omit<KettenGlied, 'liest'> & {liest_auch?: string[]}>} */ ([
  { id: 'sparpakete', titel: 'Sparpakete', nach: [],
    zweck: 'Bausteine (Änderungen an LV-Positionen) und Pakete; Brutto-Wirkung je Paket mit Reserve, GU-Zuschlag, Preissteigerung bis zur Ausführung (wenn eingerechnet) und USt je Position gegen die Budgetgrenze der Bauherren.',
    eingaben: [...KOSTEN, 'sparplan', ...STEIGERUNG], fassung: 1, erzeugung: 'eingebettet', erzeugt_mit: 'kostenseite',
    ergebnis: 'Tabelle (Basis, Bausteine, Pakete, Abstand zum Deckel, Spanne der Preissteigerung)',
    modul: 'packages/nova-ausschreibung/src/lib/sparpakete.js', befehl: 'node scripts/dokumentkette.mjs sparpakete <projektId>', ui: '/AVA → Kostenkontrolle → Sparpakete' },
  { id: 'lv', titel: 'Kostenschätzung + LV (lesbar)', nach: [],
    zweck: 'Kostenschätzung nach DIN 276 und Leistungsverzeichnis nach Gewerken, mit eigener Zeile für die Preissteigerung bis zur Ausführung, ohne abgeschnittene Zellen und ohne interne Notizen, zum Drucken als PDF.',
    eingaben: [...KOSTEN, 'sparplan_basis', ...STEIGERUNG, 'projektname'], fassung: 1, erzeugung: 'dokument',
    ergebnis: 'HTML A4 → PDF über den Browser',
    modul: 'packages/nova-ausschreibung/src/lib/lvDruck.js', befehl: 'node scripts/dokumentkette.mjs lv <projektId> <out.html>', ui: '/AVA → Kostenkontrolle → „Kostenschätzung + LV als PDF“' },
  { id: 'blaetter', titel: 'Iso-Blätter mit Maßen und Preis', nach: ['lv'],
    zweck: 'Isometrische Skizzen von Ausbau- und Außenanlagen-Bausteinen (Schrank/Regal, Carport, Zaun mit Tor, Gaube) mit Maßketten und Preis aus der LV-Position.',
    eingaben: ['lv', 'saetze', 'sparplan_basis', 'sparplan', ...STEIGERUNG], fassung: 1, erzeugung: 'eingebettet', erzeugt_mit: 'kostenseite',
    ergebnis: 'SVG je Blatt, eingebettet in Kostenseite und Bericht',
    modul: 'packages/nova-core/src/lib/druck/isoSkizze.js', befehl: null, ui: 'Kostenseite → Blätter' },
  { id: 'kostenseite', titel: 'Kostenseite für die Bauherren', nach: ['sparpakete', 'blaetter'],
    zweck: 'Kostenverlauf (Kostenstände), Bausteine, Pakete gegen die Budgetgrenze und die Blätter auf einer Seite, als PDF.',
    eingaben: ['kostenstaende', ...KOSTEN, 'sparplan', ...STEIGERUNG, 'projektname'], fassung: 1, erzeugung: 'dokument',
    ergebnis: 'HTML A4 → PDF',
    modul: 'packages/nova-ausschreibung/src/lib/kostenseite.js', befehl: 'node scripts/dokumentkette.mjs kostenseite <projektId> <out.html>', ui: '/AVA → Kostenkontrolle → Sparpakete → „Kostenseite als PDF“' },
  { id: 'befreiung', titel: 'Antrag auf Befreiung', nach: [],
    zweck: 'Entwurf des Antrags auf Befreiung vom Bebauungsplan aus Projektdaten; offene Stellen als [Platzhalter] markiert.',
    eingaben: [...KOPF, 'genehmigung', 'befreiungen'], fassung: 1, erzeugung: 'dokument',
    ergebnis: 'HTML A4 → PDF (Entwurf)',
    modul: 'packages/nova-core/src/lib/druck/vorlagen.js', befehl: 'node scripts/dokumentkette.mjs befreiung <projektId> <out.html>', ui: '/AVA → Kostenkontrolle → Unterlagen → „Antrag auf Befreiung als PDF“' },
  { id: 'nachbarn', titel: 'Nachbarbeteiligung', nach: ['befreiung'],
    zweck: 'Unterschriftenblatt für die Nachbarn (z. B. Art. 66 BayBO) mit den vorgelegten Unterlagen und beantragten Befreiungen.',
    eingaben: [...KOPF, 'genehmigung', 'befreiungen', 'nachbar_texte'], fassung: 1, erzeugung: 'dokument',
    ergebnis: 'HTML A4 → PDF (Entwurf)',
    modul: 'packages/nova-core/src/lib/druck/vorlagen.js', befehl: 'node scripts/dokumentkette.mjs nachbarn <projektId> <out.html>', ui: '/AVA → Kostenkontrolle → Unterlagen → „Nachbarbeteiligung als PDF“' },
  { id: 'bericht', titel: 'Bericht bündeln', nach: ['lv', 'kostenseite'],
    zweck: 'Titelblatt, Inhaltsverzeichnis, Bericht und Anhänge zu einem PDF mit Seitenzahlen und Lesezeichen.',
    eingaben: ['projektname', 'bauherr', 'einleitung'], liest_auch: ['PDF-Dateien der Teile'], fassung: 1, erzeugung: 'buendel',
    ergebnis: 'PDF',
    modul: 'packages/nova-core/src/lib/druck/berichtBuendel.js', befehl: 'node scripts/dokumentkette.mjs bericht <out.pdf> "<Titel>" <teil.pdf>[=Titel] …', ui: '/AVA → Kostenkontrolle → Unterlagen → „Bericht als PDF“' },
]).map(({ liest_auch = [], ...g }) => Object.freeze({ ...g,
  liest: [...new Set([...g.eingaben.flatMap((id) => (eingabeNachId(id)?.quelle || []).flatMap((q) => (q.entitaet === 'Project' ? q.felder.map((f) => `Project.${f}`) : [q.entitaet]))), ...liest_auch])] })));

/**
 * One link by id.
 * @param {string} id @returns {KettenGlied|null}
 */
export function ketteNachId(id) {
  return DOKUMENT_KETTEN.find((g) => g.id === id) || null;
}
