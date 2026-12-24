// kostenBrilleDaten.js — the cost source of the BIM studio's cost lens: reads the records of the document chain and spreads the
// chain's amounts over the classified elements. Registered at @core/lib/kostenQuelle.js by the app root (the studio may not import
// @ava). The numbers are those of ketteRechnen() — the lens cannot show another total than the cost cards.
//
// In:  project id (records via the API, like kettenDatenLesen). Out: KOSTEN_QUELLE {laden, rechnen}. Euros.

import { bitApi } from '@core/api/bitApi';
import { kettenDatenLesen } from '../components/useKettenDaten.js';
import { ketteRechnen } from './kette.js';
import { kostenJeBauteilAusKette } from './kostenJeBauteil.js';

/**
 * @typedef {object} KostenBrilleGeladen
 * @property {string} projektId
 * @property {import('./kette.js').KettenDaten} daten records of the document chain
 * @property {any[]} filter AvaFilter records of the project
 * @property {any|null} gebaeude Building record (fallback storeys of the element list), null = none
 */

/** The chain of one loaded set, calculated once (switches of the lens only change the split). @type {WeakMap<object, ReturnType<typeof ketteRechnen>>} */
const ketten = new WeakMap();

/**
 * Reads everything the amounts are made from. A record that cannot be read is an error (a missing list would show a wrong total).
 * @param {string} projektId
 * @returns {Promise<KostenBrilleGeladen>}
 */
async function laden(projektId) {
  const q = { project_id: projektId };
  const [daten, filter, gebaeude] = await Promise.all([
    kettenDatenLesen(projektId), bitApi.entities.AvaFilter.filter(q), bitApi.entities.Building.filter(q)]);
  return { projektId, daten, filter: Array.isArray(filter) ? filter : [], gebaeude: (Array.isArray(gebaeude) ? gebaeude[0] : null) || null };
}

/**
 * The split of the chain's amounts over the classified elements.
 * @param {KostenBrilleGeladen} geladen
 * @param {{bauteile: any[], brutto?: boolean, mitSteigerung?: boolean|null}} e classified elements of the model as the studio shows it;
 *   brutto: with VAT (default true); mitSteigerung: with the escalation until execution, null = as the project counts it in
 * @returns {ReturnType<typeof kostenJeBauteilAusKette>}
 */
function rechnen(geladen, { bauteile, brutto = true, mitSteigerung = null }) {
  let kette = ketten.get(geladen);
  if (!kette) { kette = ketteRechnen(geladen.daten); ketten.set(geladen, kette); }
  return kostenJeBauteilAusKette(geladen.daten, { bauteile, filter: geladen.filter, brutto, mitSteigerung, kette });
}

/** The cost source as registered at @core/lib/kostenQuelle.js. @type {import('@core/lib/kostenQuelle').KostenQuelle} */
export const KOSTEN_QUELLE = Object.freeze({ laden, rechnen });
