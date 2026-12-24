// bauaufgaben.js — the building task of a project (user 12.12.2026: "alle möglichen anderen Gebäudearten und Sanierung, Neubau,
// Renovierung, Abriss, Büro, Mall, Flughafen, Zugstation, Brückenbau, modulares Bauen; Wohnen natürlich Luxus, gehoben und
// sozialer Wohnungsbau"). Three axes: building type × measure × fit-out standard. The task decides which links of the document
// chain apply (dokumentKetten.js), the default contingency reserve, the report chapters and the checks to point out.
//
// Stored additively as Project.bauaufgabe {gebaeudeart, massnahme, standard}; a project without it is a new single-family house
// at a medium standard (the Musterhaus case the chains were built from).
//
// All rates and factors are [ASSUMED] office rules of thumb, not from a standard: they set defaults that the project's own
// kosten_zuschlaege override. Ways to a sourced value: BKI Baukosten (cost factors per type and standard), the client's funding
// rules for social housing (Wohnraumförderung of the Land), the risk register of the project for the reserve.
//
// In:  Project record. Out: GEBAEUDEARTEN, MASSNAHMEN, STANDARDS, bauaufgabeAusProjekt(), ketteFuer(), raumNutzungFuerProjekt(). Pure data + functions.

/**
 * @typedef {{id: string, titel: string, bereich: 'wohnen'|'hochbau'|'verkehr'|'ingenieurbau', sonderbau: boolean, glieder: string[], kapitel: string[], hinweise: string[]}} Gebaeudeart
 * glieder = links of the chain that make sense for the type (ids of dokumentKetten.js); kapitel = report chapters
 */

const WOHN_GLIEDER = ['sparpakete', 'lv', 'blaetter', 'kostenseite', 'befreiung', 'nachbarn', 'bericht'];
const GROSS_GLIEDER = ['sparpakete', 'lv', 'kostenseite', 'bericht'];

/** @type {ReadonlyArray<Gebaeudeart>} */
export const GEBAEUDEARTEN = Object.freeze((/** @type {Gebaeudeart[]} */ ([
  { id: 'efh', titel: 'Einfamilienhaus', bereich: 'wohnen', sonderbau: false, glieder: WOHN_GLIEDER,
    kapitel: ['Entwurf', 'Flächen', 'Kosten', 'Sparpakete', 'Genehmigung'], hinweise: [] },
  { id: 'dhh_rh', titel: 'Doppel-/Reihenhaus', bereich: 'wohnen', sonderbau: false, glieder: WOHN_GLIEDER,
    kapitel: ['Entwurf', 'Flächen', 'Kosten', 'Sparpakete', 'Genehmigung'], hinweise: ['Brandwand zwischen den Häusern'] },
  { id: 'mfh', titel: 'Mehrfamilienhaus', bereich: 'wohnen', sonderbau: false, glieder: WOHN_GLIEDER,
    kapitel: ['Entwurf', 'Wohnungsschlüssel', 'Flächen (WoFlV)', 'Kosten', 'Sparpakete', 'Genehmigung', 'Stellplätze'],
    hinweise: ['Barrierefreie Wohnungen nach Landesbauordnung', 'Stellplatzsatzung der Gemeinde'] },
  { id: 'buero', titel: 'Bürogebäude', bereich: 'hochbau', sonderbau: false, glieder: GROSS_GLIEDER,
    kapitel: ['Nutzungskonzept', 'Flächen (DIN 277)', 'Arbeitsstätten (ASR)', 'Kosten', 'Brandschutz', 'Genehmigung'],
    hinweise: ['Arbeitsstättenrichtlinien (ASR A1.2 Raumabmessungen, A3.4 Beleuchtung)', 'ab 1 600 m² Sonderbau prüfen'] },
  { id: 'hotel', titel: 'Hotel / Beherbergung', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Betreiberkonzept', 'Flächen', 'Kosten', 'Brandschutz', 'Genehmigung'], hinweise: ['Beherbergungsstättenverordnung ab 12 Betten'] },
  { id: 'schule_kita', titel: 'Schule / Kita', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Raumprogramm', 'Flächen', 'Kosten', 'Brandschutz', 'Förderung', 'Genehmigung'], hinweise: ['Schulbaurichtlinie', 'Fördermittel des Landes'] },
  { id: 'einzelhandel', titel: 'Einzelhandel / Einkaufszentrum', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Mieter- und Flächenkonzept', 'Verkehr und Stellplätze', 'Kosten', 'Brandschutz', 'Genehmigung'],
    hinweise: ['Verkaufsstättenverordnung ab 2 000 m² Verkaufsfläche', 'Einzelhandelsgutachten / Raumordnung (großflächig ab 800 m²)'] },
  { id: 'krankenhaus', titel: 'Krankenhaus / Pflege', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Funktionsprogramm', 'Flächen', 'Kosten', 'Brandschutz', 'Hygiene', 'Genehmigung'], hinweise: ['Krankenhausbaurichtlinie des Landes'] },
  { id: 'halle', titel: 'Industrie- / Gewerbehalle', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Produktionsablauf', 'Tragwerk', 'Kosten', 'Brandschutz (IndBauRL)', 'Genehmigung'], hinweise: ['Industriebaurichtlinie', 'Immissionsschutz (BImSchG) prüfen'] },
  { id: 'parkhaus', titel: 'Parkhaus / Tiefgarage', bereich: 'hochbau', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Stellplatzkonzept', 'Kosten', 'Brandschutz (GaStellV)', 'Genehmigung'], hinweise: ['Garagenverordnung des Landes'] },
  { id: 'bahnhof', titel: 'Bahnhof / Zugstation', bereich: 'verkehr', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Verkehrsanlage und Reisendenströme', 'Barrierefreiheit', 'Kosten', 'Brandschutz und Entrauchung', 'Planfeststellung'],
    hinweise: ['Planfeststellung nach AEG statt Baugenehmigung', 'EBO / Richtlinien des Infrastrukturbetreibers'] },
  { id: 'flughafen', titel: 'Flughafen / Terminal', bereich: 'verkehr', sonderbau: true, glieder: GROSS_GLIEDER,
    kapitel: ['Passagier- und Gepäckprozesse', 'Sicherheitsbereiche', 'Kosten', 'Brandschutz und Entrauchung', 'Planfeststellung'],
    hinweise: ['Planfeststellung nach LuftVG', 'Luftsicherheit (LuftSiG) und Vorgaben des Betreibers'] },
  { id: 'bruecke', titel: 'Brücke', bereich: 'ingenieurbau', sonderbau: false, glieder: ['sparpakete', 'lv', 'kostenseite', 'bericht'],
    kapitel: ['Bauwerksentwurf', 'Tragwerk und Gründung', 'Bauablauf und Verkehrsführung', 'Kosten (AKVS statt DIN 276)', 'Genehmigung'],
    hinweise: ['Kostengliederung nach AKVS / AKS (Straßenbau) statt DIN 276 Hochbau', 'Bauwerksprüfung nach DIN 1076', 'RAB-ING / ZTV-ING'] },
  { id: 'modulbau', titel: 'Modulares Bauen', bereich: 'hochbau', sonderbau: false, glieder: WOHN_GLIEDER,
    kapitel: ['Modulraster', 'Transport und Montage', 'Flächen', 'Kosten (Werk + Baustelle)', 'Genehmigung (Typengenehmigung)'],
    hinweise: ['Typengenehmigung nach Landesbauordnung, wo vorhanden', 'Transportmaße (Breite ≤ 3,00 m ohne Begleitung) prüfen'] },
])).map((g) => Object.freeze(g)));

/**
 * @typedef {{id: string, titel: string, reserve_satz: number, glieder_ohne: string[], kapitel_zusatz: string[], hinweise: string[]}} Massnahme
 * reserve_satz: default reserve on KG 300 + 400, fraction [ASSUMED] — existing fabric hides more risk than a new building
 */
/** @type {ReadonlyArray<Massnahme>} */
export const MASSNAHMEN = Object.freeze([
  { id: 'neubau', titel: 'Neubau', reserve_satz: 0.10, glieder_ohne: [], kapitel_zusatz: [], hinweise: [] },
  { id: 'umbau', titel: 'Umbau / Erweiterung', reserve_satz: 0.15, glieder_ohne: [], kapitel_zusatz: ['Bestand'],
    hinweise: ['Bestandsaufnahme und Tragwerk des Bestands', 'HOAI-Umbauzuschlag (§ 6 Abs. 2) vereinbaren'] },
  { id: 'sanierung', titel: 'Sanierung', reserve_satz: 0.20, glieder_ohne: ['befreiung'], kapitel_zusatz: ['Bestand und Schäden', 'Energie (GEG)', 'Förderung'],
    hinweise: ['Schadstoffe (Asbest, PAK, KMF) vor Beginn erkunden', 'GEG-Anforderungen an Bauteile im Bestand', 'BEG-Förderung: Antrag vor Auftragsvergabe'] },
  { id: 'renovierung', titel: 'Renovierung / Modernisierung', reserve_satz: 0.10, glieder_ohne: ['befreiung', 'nachbarn'], kapitel_zusatz: ['Bestand'],
    hinweise: ['meist verfahrensfrei – Landesbauordnung prüfen'] },
  { id: 'abriss', titel: 'Abriss / Rückbau', reserve_satz: 0.15, glieder_ohne: ['blaetter', 'befreiung'], kapitel_zusatz: ['Rückbaukonzept', 'Entsorgung und Schadstoffe'],
    hinweise: ['Beseitigungsanzeige / -genehmigung nach Landesbauordnung', 'Schadstoffkataster, Entsorgungsnachweise (KrWG)', 'Standsicherheit der Nachbarbebauung'] },
].map((g) => Object.freeze(g)));

/**
 * @typedef {{id: string, titel: string, kostenfaktor: number, nur_wohnen: boolean, hinweise: string[]}} Standard
 * kostenfaktor: building cost relative to "mittel" [ASSUMED] (BKI ranges for simple / medium / high standard as orientation)
 */
/** @type {ReadonlyArray<Standard>} */
export const STANDARDS = Object.freeze([
  { id: 'sozial', titel: 'Sozialer Wohnungsbau', kostenfaktor: 0.85, nur_wohnen: true,
    hinweise: ['Förderrichtlinie des Landes: Wohnflächengrenzen, Mietbindung, Kostenobergrenzen je m²', 'Förderantrag vor Baubeginn', 'Ausstattung nach Förderstandard, nicht darunter'] },
  { id: 'einfach', titel: 'Einfach', kostenfaktor: 0.85, nur_wohnen: false, hinweise: [] },
  { id: 'mittel', titel: 'Mittel', kostenfaktor: 1.0, nur_wohnen: false, hinweise: [] },
  { id: 'gehoben', titel: 'Gehoben', kostenfaktor: 1.3, nur_wohnen: false, hinweise: ['Sonderwünsche früh bepreisen (Bemusterung)'] },
  { id: 'luxus', titel: 'Luxus', kostenfaktor: 1.8, nur_wohnen: false,
    hinweise: ['Einzelanfertigungen und lange Lieferzeiten im Terminplan', 'Haustechnik (Smart Home, Pool, Spa) als eigene Gewerke ausschreiben'] },
].map((g) => Object.freeze(g)));

const nachId = (/** @type {ReadonlyArray<{id: string}>} */ liste, /** @type {unknown} */ id) => liste.find((e) => e.id === id) || null;

/**
 * The building task of a project, with defaults (new single-family house, medium standard) for missing or unknown values.
 * @param {any} projekt Project record (or null)
 * @returns {{gebaeudeart: Gebaeudeart, massnahme: Massnahme, standard: Standard, angenommen: boolean}}
 *   angenommen = at least one axis was not set on the project
 */
export function bauaufgabeAusProjekt(projekt) {
  const b = projekt?.bauaufgabe && typeof projekt.bauaufgabe === 'object' ? projekt.bauaufgabe : {};
  const g = /** @type {Gebaeudeart|null} */ (nachId(GEBAEUDEARTEN, b.gebaeudeart));
  const m = /** @type {Massnahme|null} */ (nachId(MASSNAHMEN, b.massnahme));
  let s = /** @type {Standard|null} */ (nachId(STANDARDS, b.standard));
  const gebaeudeart = g || /** @type {Gebaeudeart} */ (GEBAEUDEARTEN[0]);
  if (s?.nur_wohnen && gebaeudeart.bereich !== 'wohnen') s = null;   // social housing only for residential types
  return { gebaeudeart, massnahme: m || /** @type {Massnahme} */ (MASSNAHMEN[0]),
    standard: s || /** @type {Standard} */ (nachId(STANDARDS, 'mittel')), angenommen: !g || !m || !s };
}

/**
 * What the document chain looks like for a project: the links to produce (in chain order), the default reserve, report chapters
 * and the checks to point out.
 * @param {any} projekt
 * @returns {{glieder: string[], reserve_satz: number, kostenfaktor: number, kapitel: string[], hinweise: string[], titel: string, angenommen: boolean}}
 *   reserve_satz fraction; kostenfaktor relative to the medium standard
 */
export function ketteFuer(projekt) {
  const { gebaeudeart: g, massnahme: m, standard: s, angenommen } = bauaufgabeAusProjekt(projekt);
  return {
    titel: `${g.titel} – ${m.titel}${g.bereich === 'wohnen' || s.id !== 'mittel' ? ` – ${s.titel}` : ''}`,
    glieder: g.glieder.filter((id) => !m.glieder_ohne.includes(id)),
    reserve_satz: m.reserve_satz, kostenfaktor: s.kostenfaktor,
    kapitel: [...m.kapitel_zusatz, ...g.kapitel],
    hinweise: [...g.hinweise, ...m.hinweise, ...s.hinweise], angenommen,
  };
}

/**
 * Usage of the rooms of a project whose name says nothing ("Raum 1.01", "Open Space"): workplace in an office, shop, hall or other
 * non-residential building, else dwelling. Read by the movement-area check (bewegungsflaeche.raumKontext, finding A-8). Modular
 * building is a construction method, not a usage, and stays with dwelling like a project without a building type.
 * @param {any} projekt Project record (or null)
 * @returns {{nutzung: 'wohnen'|'arbeit', gesetzt: boolean}} gesetzt = the project states its building type
 */
export function raumNutzungFuerProjekt(projekt) {
  const g = /** @type {Gebaeudeart|null} */ (nachId(GEBAEUDEARTEN, projekt?.bauaufgabe?.gebaeudeart));
  return { nutzung: g && g.bereich !== 'wohnen' && g.id !== 'modulbau' ? 'arbeit' : 'wohnen', gesetzt: Boolean(g) };
}
