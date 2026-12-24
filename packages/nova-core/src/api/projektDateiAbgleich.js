// projektDateiAbgleich.js — the pure half of "one project = one file" (like an Archicad .pln): which records
// belong to a project, which object-store payloads (blobs) they point to, how a file's project replaces the
// local one, and what the periodic sync has to do when the file or the local data changed.
//
// Why: a project folder may be synced between several computers. The
// local server's db.json holds ALL projects and stays on one machine; a linked project file is where that
// project lives — the server writes it after local changes and reads it when another computer changed it.
// The server half (file access, timer, routes) is server/projektDateien.js.
//
// In:  database snapshots ({ [Entity]: rows[] }), a project id. Out: new snapshots / file objects / decisions.
// Nothing here touches the disk; inputs are never mutated.

import { serialisiereProjekt, nurSichtbareProjekte } from './projektDateiFormat.js';

/** `art` of a linked project file — the file IS the project, not a backup or a handover copy. */
export const ART_PROJEKT = 'projekt';

/**
 * The records of exactly one project: every row bound to it (directly or through its parent, same rule as the
 * export restriction) — WITHOUT the project-less office rows (settings, catalogues, contacts), which stay on
 * each computer and must never travel inside a project file.
 * @param {Record<string, object[]>} daten all collections (not mutated)
 * @param {string} projektId `Project.id`
 * @returns {Record<string, object[]>} only collections with at least one row of the project
 */
export function projektAnteil(daten, projektId) {
  const mit = nurSichtbareProjekte(daten, [projektId]);
  const ohne = nurSichtbareProjekte(daten, []);
  /** @type {Record<string, object[]>} */
  const anteil = {};
  for (const [entity, rows] of Object.entries(mit)) {
    if (!Array.isArray(rows)) continue;
    const projektlos = new Set(Array.isArray(ohne[entity]) ? ohne[entity] : []);
    const eigene = rows.filter((r) => !projektlos.has(r));
    if (eigene.length) anteil[entity] = eigene;
  }
  return anteil;
}

/**
 * Blob ids a project's records refer to: every string value anywhere in a row (any depth) that names an
 * existing blob. The references have no common field name (elemente_blob, blobId in documents, mesh caches),
 * so the scan is by value; `vorhanden` keeps it to real blobs.
 * @param {Record<string, object[]>} anteil the project's records
 * @param {(id: string) => boolean} vorhanden true when the blob store holds that id
 * @returns {string[]} sorted, unique
 */
export function blobIdsIn(anteil, vorhanden) {
  /** @type {Set<string>} */
  const ids = new Set();
  /** @param {any} wert @param {number} tiefe */
  const lauf = (wert, tiefe) => {
    if (tiefe > 40) return;
    if (typeof wert === 'string') {
      if (wert.length >= 3 && wert.length <= 200 && !ids.has(wert) && vorhanden(wert)) ids.add(wert);
    } else if (Array.isArray(wert)) {
      for (const w of wert) lauf(w, tiefe + 1);
    } else if (wert && typeof wert === 'object') {
      for (const w of Object.values(wert)) lauf(w, tiefe + 1);
    }
  };
  for (const rows of Object.values(anteil)) lauf(rows, 0);
  return [...ids].sort();
}

/**
 * The file object of a linked project: the usual .bitproj frame (so a double-click import still reads it)
 * plus `projektId` and the blob payloads — one project, one file, everything inside.
 * @param {Record<string, object[]>} anteil the project's records
 * @param {Record<string, any>} blobs id → JSON payload of every blob the records refer to
 * @param {{projektId: string, projektname: string}} kopf
 * @returns {object}
 */
export function projektDateiObjekt(anteil, blobs, { projektId, projektname }) {
  return { ...serialisiereProjekt(anteil, projektname), art: ART_PROJEKT, projektId, blobs };
}

/**
 * Replaces the local records of a project by the file's: rows of the project leave, the file's rows come in
 * (their ids kept, so other computers' references stay valid). Rows of other projects and project-less rows
 * are untouched. A file row whose id exists in the collection outside this project is dropped — it would
 * duplicate a record of another project.
 * @param {Record<string, object[]>} daten current state (not mutated)
 * @param {string} projektId
 * @param {Record<string, object[]>} neu the file's records (`daten` of the file)
 * @returns {{daten: Record<string, object[]>, verworfen: number}} the new state, rows dropped for an id clash
 */
export function anteilEinspielen(daten, projektId, neu) {
  const alt = projektAnteil(daten, projektId);
  /** @type {Record<string, object[]>} */
  const ergebnis = {};
  let verworfen = 0;
  const entitaeten = new Set([...Object.keys(daten || {}), ...Object.keys(neu || {})]);
  for (const entity of entitaeten) {
    const rows = /** @type {any} */ (daten || {})[entity];
    if (rows !== undefined && !Array.isArray(rows)) { ergebnis[entity] = rows; continue; }
    const weg = new Set(alt[entity] || []);
    const bleibt = (rows || []).filter((/** @type {any} */ r) => !weg.has(r));
    const belegt = new Set(bleibt.map((/** @type {any} */ r) => r?.id).filter(Boolean));
    const dazu = (Array.isArray(neu?.[entity]) ? neu[entity] : []).filter((/** @type {any} */ r) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
      if (r.id && belegt.has(r.id)) { verworfen += 1; return false; }
      return true;
    });
    ergebnis[entity] = [...bleibt, ...dazu];
  }
  return { daten: ergebnis, verworfen };
}

/**
 * What the periodic sync does with one linked project. "Changed" means: differs from the state of the last
 * write or read (the fingerprints the link stores).
 *  - file missing                   → "fehlt"      (wait; a synced folder may not have it yet — never recreate
 *                                                   it from local data on a guess, that could revive a moved file)
 *  - file changed, local not        → "laden"      (another computer saved)
 *  - local changed, file not        → "schreiben"
 *  - both changed                   → "konflikt"   (the file wins — like a .pln, the file is the project; the
 *                                                   local state is first written next to it as a conflict copy)
 *  - neither                        → "nichts"
 * @param {{dateiVorhanden: boolean, dateiGeaendert: boolean, lokalGeaendert: boolean}} lage
 * @returns {"fehlt"|"laden"|"schreiben"|"konflikt"|"nichts"}
 */
export function abgleichEntscheidung({ dateiVorhanden, dateiGeaendert, lokalGeaendert }) {
  if (!dateiVorhanden) return 'fehlt';
  if (dateiGeaendert && lokalGeaendert) return 'konflikt';
  if (dateiGeaendert) return 'laden';
  if (lokalGeaendert) return 'schreiben';
  return 'nichts';
}
