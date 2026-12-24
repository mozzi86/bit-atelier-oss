// skizzeUebernehmen.js — writes the result of the sketch chain (skizzeZuLv.js) into a project: LV positions (quelle "skizze") and the
// outline with its build-ups in the BimModel. All or nothing (finding BIB-4): everything that can fail without writing runs first, and
// when a write fails, the positions already created are taken back — so a second click never doubles the LV.
//
// BoQ and model come from the same sketch here, so the takeover also notes that they belong together (Project.modellabgleich) — but only
// when there was neither a BoQ nor a model before: an older part of either has not been checked against the other. The note comes last, and
// its failure does not undo the takeover; the caller tells the person.
//
// In:  project id, result of skizzeZuLv(), the API functions (injected, so the order is testable). Out: skizzeUebernehmen(),
//      gruppenNachUebernahme() (also for scripts/dokumentkette.mjs), ABGLEICH_FEHLER_TEXT.

import { modellGruppen } from '@core/lib/modellAbgleich';
import { aufbautenPatch } from './aufbauLv.js';

/** The project already has positions of a sketch (German = i18n key). */
export const SCHON_DA_TEXT = 'Das LV hat schon Positionen aus einer Skizze — erst löschen, dann neu übernehmen.';
/** Taking back failed too; {n} = positions left in the LV, {f} = the first error (German = i18n key). */
export const REST_TEXT = '{f} — {n} Skizzen-Positionen stehen noch im LV, der Umriss fehlt im Modell. Bitte diese Positionen löschen und neu übernehmen.';
/** Taken over, but the note that BoQ and model belong together is missing; {f} = the error (German = i18n key). */
export const ABGLEICH_FEHLER_TEXT = 'Übernommen, aber der Abgleich von LV und Modell konnte nicht gespeichert werden: {f}. Bitte im Kettenstand „LV geprüft“ wählen.';

/** @typedef {import('@core/lib/modellAbgleich').Gruppen} Gruppen */

/**
 * @typedef {object} UebernahmeApi
 * @property {(projektId: string) => Promise<any[]>} positionenLesen LVPosition records of the project, fresh from the store
 * @property {(datensatz: Record<string, any>) => Promise<any>} positionAnlegen returns the stored record
 * @property {(id: string) => Promise<any>} positionLoeschen
 * @property {(projektId: string) => Promise<any>} modellLesen BimModel record or null
 * @property {(projektId: string, patch: Record<string, any>) => Promise<any>} modellSpeichern returns the stored record
 * @property {(projektId: string, gruppen: Gruppen) => Promise<any>} abgleichSetzen stores Project.modellabgleich
 */

/**
 * The state of the model to note after a takeover.
 * @param {any[]} positionenVorher LV positions before the takeover @param {any} modellVorher BimModel record before it, or null
 * @param {Record<string, any>} patch what the takeover wrote into the model @param {any} gespeichert the record as stored afterwards
 * @returns {Gruppen|null} null = no note: there was a BoQ or a model before, or somebody else changed the model meanwhile
 */
export function gruppenNachUebernahme(positionenVorher, modellVorher, patch, gespeichert) {
  if (positionenVorher.length || Object.keys(modellGruppen(modellVorher)).length) return null;
  const erwartet = modellGruppen({ ...modellVorher, ...patch }), gruppen = modellGruppen(gespeichert);
  // the record read before may be a cached copy: anything in the stored one that is not from the sketch is unchecked
  return JSON.stringify(gruppen) === JSON.stringify(erwartet) ? gruppen : null;
}

/**
 * @param {string} projektId
 * @param {{positionen: any[], bim_patch: Record<string, any>, skizze: {aufbauten: any}}} ergebnis result of skizzeZuLv()
 * @param {UebernahmeApi} api
 * @param {{datum: string, t?: (text: string) => string}} opt datum = YYYY-MM-DD for `footprintQuelle`; t = translation of the messages
 * @returns {Promise<{anzahl: number, hinweis: string|null}>} anzahl = LV positions created; hinweis = translated text for the person when
 *   the takeover is stored but its note (Project.modellabgleich) is not
 * @throws {Error} text for the person; the LV is as before, unless the text names positions left over
 */
export async function skizzeUebernehmen(projektId, ergebnis, api, { datum, t = (x) => x }) {
  // the list on the page may be older than the store (its reload runs after a takeover)
  const vorher = await api.positionenLesen(projektId);
  if (vorher.some((p) => p?.quelle === 'skizze')) throw new Error(t(SCHON_DA_TEXT));
  const modell = await api.modellLesen(projektId);
  const patch = { ...ergebnis.bim_patch, ...aufbautenPatch(ergebnis.skizze.aufbauten, modell?.aufbauten_layer), footprintQuelle: { art: 'skizze', datum } };
  /** @type {string[]} */
  const angelegt = [];
  let gespeichert;
  try {
    for (const p of ergebnis.positionen) angelegt.push((await api.positionAnlegen({ ...p, project_id: projektId, quelle: 'skizze' })).id);
    gespeichert = await api.modellSpeichern(projektId, patch);
  } catch (e) {
    let rest = 0;
    for (const id of angelegt) { try { await api.positionLoeschen(id); } catch { rest += 1; } }
    if (!rest) throw e;
    throw new Error(t(REST_TEXT).replace('{n}', () => String(rest)).replace('{f}', () => String(/** @type {any} */ (e)?.message || e)));
  }
  /** @type {string|null} */
  let hinweis = null;
  try {
    const gruppen = gruppenNachUebernahme(vorher, modell, patch, gespeichert);
    if (gruppen) await api.abgleichSetzen(projektId, gruppen);
  } catch (e) { hinweis = t(ABGLEICH_FEHLER_TEXT).replace('{f}', () => String(/** @type {any} */ (e)?.message || e)); }
  return { anzahl: angelegt.length, hinweis };
}
