// sparpakete.js — savings packages of a project: building blocks (changes to LV positions), packages (sets of building blocks) and
// the gross effect of each package against a budget ceiling. The arithmetic runs on the
// project's LV through kostenschaetzungAusLv(): reserve on KG 300 + 400 without the excluded groups, GU surcharge, VAT per position.
//
// Data: Project.sparpakete (additive JSON field) {
//   basis:     [Aenderung]                       changes that belong to the current design before any package (e.g. a revision),
//   bausteine: [{id, titel, notiz?, aenderungen: [Aenderung]}],
//   pakete:    [{id, titel, bausteine: [id]}],
//   deckel_brutto: number|null                   the clients' budget ceiling, euros gross
// }
// Aenderung = {position_id?, oz, quantity?, unit_price?} — the values that replace the position's own; a missing key keeps the position's value.
// Later building blocks in a package overwrite earlier ones for the same position.
//
// 23.12.2026 (part B3): the position is found by position_id, else by OZ. An OZ that several positions carry is reported (mehrdeutige_oz)
// and changes nothing; before, the last of them was changed and a sheet priced the first. The example OZ "000.00" of older versions is
// dropped, it stood in documents of projects without a plan.
//
// 23.12.2026: with the escalation context the packages are compared with the ceiling at the cost of the execution time (chosen scenario,
// plus the range low to high) once the project counts the escalation in. A new unit price in a change has the price level of its position.
//
// In:  LVPosition records, KostenZuschlaege (kostenschaetzungLv.js), the plan, optionally the escalation context. Out: sparplanAusProjekt(), positionSucher(),
//      aenderungenAnwenden(), ozHinweis(), mitOriginalen(), sparpaketeRechnen(). Pure — no React, no API (also usable from scripts and the MCP server).

import { zahl } from '@core/lib/lvWerte';
import { kostenschaetzungAusLv } from './kostenschaetzungLv.js';

/** @typedef {{position_id?: string, oz: string, quantity?: number, unit_price?: number}} Aenderung */
/** @typedef {{id: string, titel: string, notiz?: string, aenderungen: Aenderung[]}} Baustein */
/** @typedef {{id: string, titel: string, bausteine: string[]}} Paket */
/** @typedef {{basis: Aenderung[], bausteine: Baustein[], pakete: Paket[], deckel_brutto: number|null}} Sparplan */

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
/** OZ of the example plan older versions showed and stored; no BoQ uses it. */
const BEISPIEL_OZ = '000.00';

/** @param {any} a @returns {Aenderung|null} */
function aenderung(a) {
  const oz = String(a?.oz ?? '').trim();
  const id = a?.position_id == null ? '' : String(a.position_id);
  if ((!oz && !id) || oz === BEISPIEL_OZ) return null;
  /** @type {Aenderung} */
  const out = { ...(id ? { position_id: id } : {}), oz };
  const q = zahl(a.quantity), ep = zahl(a.unit_price);
  if (q !== null && q >= 0) out.quantity = q;
  if (ep !== null && ep >= 0) out.unit_price = ep;
  return 'quantity' in out || 'unit_price' in out ? out : null;
}
/** @param {any} liste @returns {Aenderung[]} */
const aenderungen = (liste) => (Array.isArray(liste) ? liste.map(aenderung).filter((a) => a !== null) : []);
/** Only the example of older versions, nothing of the project? @param {any} b */
export const istBeispiel = (b) => Array.isArray(b?.aenderungen) && b.aenderungen.length > 0 && b.aenderungen.every((/** @type {any} */ a) => String(a?.oz ?? '').trim() === BEISPIEL_OZ);

/**
 * The savings plan of a project, normalised (unknown keys dropped, bad changes left out, package members that name no
 * building block dropped).
 * @param {any} projekt Project record (or null)
 * @returns {Sparplan}
 */
export function sparplanAusProjekt(projekt) {
  const roh = projekt?.sparpakete && typeof projekt.sparpakete === 'object' ? projekt.sparpakete : {};
  const bausteine = (Array.isArray(roh.bausteine) ? roh.bausteine : [])
    .filter((/** @type {any} */ b) => b && String(b.id ?? '').trim() && !istBeispiel(b))
    .map((/** @type {any} */ b) => ({ id: String(b.id).trim(), titel: String(b.titel ?? b.id), notiz: b.notiz ? String(b.notiz) : undefined,
      aenderungen: aenderungen(b.aenderungen) }));
  const ids = new Set(bausteine.map((b) => b.id));
  const pakete = (Array.isArray(roh.pakete) ? roh.pakete : [])
    .filter((/** @type {any} */ p) => p && String(p.id ?? '').trim())
    .map((/** @type {any} */ p) => ({ id: String(p.id).trim(), titel: String(p.titel ?? p.id),
      bausteine: (Array.isArray(p.bausteine) ? p.bausteine : []).map(String).filter((/** @type {string} */ id) => ids.has(id)) }));
  const deckel = zahl(roh.deckel_brutto);
  return { basis: aenderungen(roh.basis), bausteine, pakete, deckel_brutto: deckel !== null && deckel > 0 ? deckel : null };
}

/**
 * Finds the position a change means: by position_id, else by an OZ that only one position has.
 * @param {any[]} positionen LVPosition records
 * @returns {(a: {position_id?: any, oz?: any}|null|undefined) => {position: any|null, grund: 'fehlt'|'mehrdeutig'|null}}
 */
export function positionSucher(positionen) {
  const nachId = new Map(), nachOz = new Map();
  for (const p of positionen || []) {
    if (p?.id != null) nachId.set(String(p.id), p);
    const oz = String(p?.oz ?? '').trim();
    nachOz.set(oz, [...(nachOz.get(oz) || []), p]);
  }
  return (a) => {
    const id = a?.position_id == null ? null : nachId.get(String(a.position_id));
    if (id) return { position: id, grund: null };
    const gleich = nachOz.get(String(a?.oz ?? '').trim()) || [];
    return gleich.length === 1 ? { position: gleich[0], grund: null } : { position: null, grund: gleich.length ? 'mehrdeutig' : 'fehlt' };
  };
}

/**
 * Applies changes; changed positions are copies, the others stay the records given.
 * @param {any[]} positionen LVPosition records (not modified)
 * @param {Aenderung[]} liste changes, later ones win
 * @returns {{positionen: any[], geaendert: Map<any, any>, fehlende_oz: string[], mehrdeutige_oz: string[]}} geaendert = changed copy →
 *   record it was made from; fehlende_oz = named in a change, not in the LV; mehrdeutige_oz = several positions have it, nothing was changed
 */
export function aenderungenAnwenden(positionen, liste) {
  const alle = positionen || [], suche = positionSucher(alle);
  /** @type {Map<any, any>} */
  const kopien = new Map();   // record → changed copy
  /** @type {Set<string>} */
  const fehlend = new Set(), mehrdeutig = new Set();
  for (const a of liste) {
    const { position, grund } = suche(a);
    if (!position) { (grund === 'mehrdeutig' ? mehrdeutig : fehlend).add(a.oz || String(a.position_id)); continue; }
    const p = kopien.get(position) || { ...position };
    if (a.quantity !== undefined) p.quantity = a.quantity;
    if (a.unit_price !== undefined) p.unit_price = a.unit_price;
    kopien.set(position, p);
  }
  return { positionen: alle.map((p) => kopien.get(p) || p), geaendert: new Map([...kopien].map(([alt, neu]) => [neu, alt])),
    fehlende_oz: [...fehlend], mehrdeutige_oz: [...mehrdeutig] };
}

/**
 * The changes of a block, package or design that could not be applied, as text ("" = all applied).
 * @param {{fehlende_oz: string[], mehrdeutige_oz: string[]}} e @param {(s: string) => string} [t] translator (default: German) @returns {string}
 */
export const ozHinweis = (e, t = (s) => s) => [e.fehlende_oz.length ? t('OZ {oz} fehlt im LV').replace('{oz}', e.fehlende_oz.join(', ')) : '',
  e.mehrdeutige_oz.length ? t('OZ {oz} mehrfach im LV, nicht gerechnet').replace('{oz}', e.mehrdeutige_oz.join(', ')) : ''].filter(Boolean).join('; ');

/**
 * The escalation context for changed copies: they are escalated like the record they were made from, because a changed unit price must
 * not lose the price layer (price level) it belongs to.
 * @template {import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null} T
 * @param {T} kontext @param {Map<any, any>} geaendert copy → record @returns {T}
 */
export function mitOriginalen(kontext, geaendert) {
  return kontext && geaendert.size ? { ...kontext, fuer: (/** @type {any} */ p) => kontext.fuer(geaendert.get(p) || p) } : kontext;
}

/**
 * @typedef {object} PaketErgebnis
 * @property {string} id
 * @property {string} titel
 * @property {string[]} bausteine ids
 * @property {number} netto euros, with the escalation when it is counted in
 * @property {number} brutto euros, with the escalation when it is counted in
 * @property {number} brutto_preisstand euros gross at the price level (without escalation)
 * @property {{niedrig: number, hoch: number}} spanne gross in the lowest and highest scenario, euros (both = brutto when not counted in)
 * @property {number} ersparnis_brutto basis gross − package gross, euros (positive = cheaper)
 * @property {number|null} zum_deckel package gross − ceiling, euros (negative = below the ceiling); null without a ceiling
 * @property {boolean|null} unter_deckel
 * @property {string[]} fehlende_oz
 * @property {string[]} mehrdeutige_oz
 */

/**
 * The cost of the basis, each building block alone and each package.
 * @param {{positionen: any[], zuschlaege: import('./kostenschaetzungLv.js').KostenZuschlaege, plan: Sparplan,
 *   preissteigerung?: import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null}} e
 * @returns {{basis: {netto: number, brutto: number, brutto_preisstand: number, spanne: {niedrig: number, hoch: number}, zum_deckel: number|null,
 *     fehlende_oz: string[], mehrdeutige_oz: string[], preissteigerung: import('./kostenschaetzungLv.js').Preissteigerung|null,
 *     ohne_preis: number, bedarf: {anzahl: number, netto: number}},
 *   bausteine: Array<{id: string, titel: string, ersparnis_brutto: number, fehlende_oz: string[], mehrdeutige_oz: string[]}>, pakete: PaketErgebnis[],
 *   deckel_brutto: number|null}}
 */
export function sparpaketeRechnen({ positionen, zuschlaege, plan, preissteigerung = null }) {
  const deckel = plan.deckel_brutto;
  const rechne = (/** @type {Aenderung[]} */ liste) => {
    const { positionen: neu, geaendert, fehlende_oz, mehrdeutige_oz } = aenderungenAnwenden(positionen, [...plan.basis, ...liste]);
    const k = kostenschaetzungAusLv({ positionen: neu, zuschlaege, preissteigerung: mitOriginalen(preissteigerung, geaendert) });
    return { netto: k.gesamt.netto, brutto: k.gesamt.brutto, brutto_preisstand: k.brutto, spanne: k.gesamt.spanne, preissteigerung: k.preissteigerung, fehlende_oz, mehrdeutige_oz,
      ohne_preis: k.ohne_preis, bedarf: k.bedarf };
  };
  const basis = rechne([]);
  const nachId = new Map(plan.bausteine.map((b) => [b.id, b]));
  const bausteine = plan.bausteine.map((b) => {
    const e = rechne(b.aenderungen);
    return { id: b.id, titel: b.titel, ersparnis_brutto: r2(basis.brutto - e.brutto), fehlende_oz: e.fehlende_oz, mehrdeutige_oz: e.mehrdeutige_oz };
  });
  const pakete = plan.pakete.map((p) => {
    const liste = p.bausteine.flatMap((id) => nachId.get(id)?.aenderungen || []);
    const e = rechne(liste);
    const zum = deckel === null ? null : r2(e.brutto - deckel);
    return { id: p.id, titel: p.titel, bausteine: [...p.bausteine], netto: e.netto, brutto: e.brutto, brutto_preisstand: e.brutto_preisstand, spanne: e.spanne,
      ersparnis_brutto: r2(basis.brutto - e.brutto), zum_deckel: zum, unter_deckel: zum === null ? null : zum <= 0, fehlende_oz: e.fehlende_oz, mehrdeutige_oz: e.mehrdeutige_oz };
  });
  return { basis: { ...basis, zum_deckel: deckel === null ? null : r2(basis.brutto - deckel) }, bausteine, pakete, deckel_brutto: deckel };
}
