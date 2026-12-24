// kettenStand.js — is a document of the chain still true? (plan 23.12.2026 § 7, part B6.) When a document is made, the project keeps the
// fingerprint of everything it was made from; comparing it with the fingerprint of today says "aktuell" or "veraltet", which input changed
// (before → now), and which earlier link makes a later one outdated. Time stamps decide nothing.
//
// Data: Project.kettenstand (additive) = {projekt_id, glieder: {<link id>: Stempel}}. The project id is part of it: a copied project has made
// no documents yet. A bundle ("bericht") remembers the fingerprints of the documents that existed when it was bundled, not of today's data:
// a report made from an old BoQ print stays outdated.
//
// In:  KettenDaten with the STORED project. Out: gliedHash(), kettenStand(), stempelFuer(), kettenstandMit(), stempelSchreiben(),
//      neuZuErzeugen(). Pure except stempelSchreiben(), which gets its reading and writing functions from the caller.

import { ketteFuer } from './bauaufgaben.js';
import { basisHash } from './csg/basisHash.js';
import { DOKUMENT_KETTEN, ketteNachId } from './dokumentKetten.js';
import { eingabeNachId } from './kettenEingaben.js';

/** @typedef {import('./kettenEingaben.js').KettenDaten} KettenDaten */
/** @typedef {'app'|'skript'|'harness'} Weg where the document was made */
/** @typedef {'aktuell'|'veraltet'|'nie'|'nicht_noetig'} Status */
/**
 * @typedef {object} Stempel
 * @property {string} erzeugt_am ISO time stamp @property {Weg} weg
 * @property {number} fassung version of the document's layout (register)
 * @property {string} gesamt fingerprint of the link
 * @property {Record<string, {hash: string, kennzahl: string}>} eingaben per input group
 * @property {Record<string, string|null>} vorgaenger fingerprints of the links before it; null = there was no such document
 * @property {Record<string, any>} [kennzahlen] figures of the document, e.g. {brutto} in euros
 */
/**
 * @typedef {object} GliedStand
 * @property {string} id @property {string} titel @property {Status} status
 * @property {Array<{eingabe: string, titel: string, vorher: string, nachher: string}>} gruende what changed; vorher === nachher = changed in detail
 * @property {string[]} wegen ids of outdated links before it
 * @property {string|null} erzeugt_am @property {Weg|null} weg @property {Record<string, any>} kennzahlen
 */

/** Raise it when the meaning of the fingerprint changes; every document then counts as outdated once. */
const VERSION = 'kette1';

/** Hash per input group, once per set of records. @type {WeakMap<object, Map<string, string>>} */
const merker = new WeakMap();
/** @param {string} id @param {KettenDaten} daten */
function gruppenHash(id, daten) {
  let m = merker.get(daten);
  if (!m) { m = new Map(); merker.set(daten, m); }
  let h = m.get(id);
  if (h === undefined) { h = basisHash(eingabeNachId(id)?.lies(daten) ?? null, { version: `${VERSION}|${id}` }); m.set(id, h); }
  return h;
}

/** The links of this project in the order of the chain. @param {any} projekt */
const gliederVon = (projekt) => { const ids = ketteFuer(projekt).glieder; return DOKUMENT_KETTEN.filter((g) => ids.includes(g.id)); };
/** Does the project need no document of this link? No exemptions → no request. @param {string} id @param {any} projekt */
const nichtNoetig = (id, projekt) => id === 'befreiung' && !(Array.isArray(projekt?.befreiungen) && projekt.befreiungen.length);
/**
 * The links before one, as far as this project has and needs them: a request for exemption that does not exist outdates nothing.
 * @param {import('./dokumentKetten.js').KettenGlied} g @param {any} projekt
 */
const vorgaengerVon = (g, projekt) => { const ids = ketteFuer(projekt).glieder; return g.nach.filter((v) => ids.includes(v) && !nichtNoetig(v, projekt)); };
/** The stamps of this project; those of the project it was copied from do not count. @param {any} projekt @returns {Record<string, Stempel>} */
const stempelVon = (projekt) => (projekt?.kettenstand && projekt.kettenstand.projekt_id === projekt.id && projekt.kettenstand.glieder) || {};

/**
 * Fingerprint of a link: its own inputs, the version of its layout and the links before it.
 * @param {string} id @param {KettenDaten} daten
 * @returns {string} 16 hex characters
 */
export function gliedHash(id, daten) {
  const g = ketteNachId(id);
  if (!g) throw new Error(`Glied der Dokumentkette unbekannt: ${id}`);
  return basisHash({ id, fassung: g.fassung, eingaben: g.eingaben.map((e) => gruppenHash(e, daten)),
    vorgaenger: vorgaengerVon(g, daten.projekt).map((v) => gliedHash(v, daten)) }, { version: VERSION });
}

/**
 * State of every link of the project's chain.
 * @param {KettenDaten} daten stored records, completely loaded (a missing list would count as "changed")
 * @returns {GliedStand[]} in the order of the chain
 */
export function kettenStand(daten) {
  const { projekt } = daten, stempel = stempelVon(projekt);
  return gliederVon(projekt).map((g) => {
    const s = stempel[g.id];
    const kopf = { id: g.id, titel: g.titel, erzeugt_am: s?.erzeugt_am ?? null, weg: s?.weg ?? null, kennzahlen: s?.kennzahlen ?? {} };
    if (nichtNoetig(g.id, projekt)) return { ...kopf, status: /** @type {Status} */ ('nicht_noetig'), gruende: [], wegen: [] };
    if (!s) return { ...kopf, status: /** @type {Status} */ ('nie'), gruende: [], wegen: [] };
    const gruende = g.eingaben.filter((e) => s.eingaben?.[e]?.hash !== gruppenHash(e, daten)).map((e) => {
      const gruppe = /** @type {import('./kettenEingaben.js').KettenEingabe} */ (eingabeNachId(e));
      return { eingabe: e, titel: gruppe.titel, vorher: s.eingaben?.[e]?.kennzahl ?? '—', nachher: gruppe.kennzahl(daten) };
    });
    if (s.fassung !== g.fassung) gruende.push({ eingabe: 'fassung', titel: 'Aufbau des Dokuments', vorher: String(s.fassung ?? '—'), nachher: String(g.fassung) });
    const wegen = vorgaengerVon(g, projekt).filter((v) => s.vorgaenger?.[v] !== gliedHash(v, daten));
    return { ...kopf, status: /** @type {Status} */ (gruende.length || wegen.length ? 'veraltet' : 'aktuell'), gruende, wegen };
  });
}

/**
 * The stamp of a document made from these records.
 * @param {string} id @param {KettenDaten} daten the records the document was made from
 * @param {{weg: Weg, jetzt: string, kennzahlen?: Record<string, any>}} e jetzt = ISO time stamp
 * @returns {Stempel}
 */
export function stempelFuer(id, daten, { weg, jetzt, kennzahlen = {} }) {
  const g = ketteNachId(id);
  if (!g) throw new Error(`Glied der Dokumentkette unbekannt: ${id}`);
  const alt = stempelVon(daten.projekt);
  return {
    erzeugt_am: jetzt, weg, fassung: g.fassung, gesamt: gliedHash(id, daten),
    eingaben: Object.fromEntries(g.eingaben.map((e) => [e, { hash: gruppenHash(e, daten), kennzahl: /** @type {any} */ (eingabeNachId(e)).kennzahl(daten) }])),
    // a bundle contains the documents as they were made, everything else is calculated from today's records
    vorgaenger: Object.fromEntries(vorgaengerVon(g, daten.projekt).map((v) => [v, g.erzeugung === 'buendel' ? alt[v]?.gesamt ?? null : gliedHash(v, daten)])),
    kennzahlen,
  };
}

/**
 * Stamps of several links that one document makes; links the project's chain does not have are left out.
 * @param {string[]} ids @param {KettenDaten} daten @param {{weg: Weg, jetzt: string, kennzahlen?: Record<string, any>}} e
 * @returns {Record<string, Stempel>}
 */
export function stempelSatz(ids, daten, e) {
  const eigene = ketteFuer(daten.projekt).glieder;
  return Object.fromEntries(ids.filter((id) => eigene.includes(id)).map((id) => [id, stempelFuer(id, daten, e)]));
}

/** The field to store: the stamps of this project with the new ones over them. @param {any} projekt freshly read @param {Record<string, Stempel>} neu */
export const kettenstandMit = (projekt, neu) => ({ projekt_id: projekt.id, glieder: { ...stempelVon(projekt), ...neu } });

/**
 * Writes stamps: reads the project again, replaces only the given links, refuses to overwrite a newer record and tries once more then.
 * @param {Record<string, Stempel>} neu
 * @param {{lesen: () => Promise<any>, schreiben: (patch: {kettenstand: any}, stand: string|null) => Promise<any>}} zugriff
 *   schreiben: stand = updated_date the write builds on; a conflict is an error with status 409
 * @returns {Promise<any>} answer of schreiben()
 */
export async function stempelSchreiben(neu, { lesen, schreiben }) {
  for (let versuch = 1; ; versuch += 1) {
    const projekt = await lesen();
    try {
      return await schreiben({ kettenstand: kettenstandMit(projekt, neu) }, projekt.updated_date ?? null);
    } catch (e) {
      if (/** @type {any} */ (e)?.status !== 409 || versuch > 1) throw e;
    }
  }
}

/**
 * The documents to make, in the order of the chain. A link without a document of its own (packages, sheets) stands for the one it is part of.
 * @param {GliedStand[]} stand @param {{auchFehlende?: boolean, nurFehlende?: boolean}} [opt] auchFehlende = also those never made
 * @returns {string[]} ids
 */
export function neuZuErzeugen(stand, { auchFehlende = false, nurFehlende = false } = {}) {
  const ids = new Set(stand.filter((s) => (s.status === 'veraltet' && !nurFehlende) || (s.status === 'nie' && (auchFehlende || nurFehlende)))
    .map((s) => ketteNachId(s.id)?.erzeugt_mit || s.id));
  return DOKUMENT_KETTEN.filter((g) => ids.has(g.id) && stand.some((s) => s.id === g.id)).map((g) => g.id);
}
