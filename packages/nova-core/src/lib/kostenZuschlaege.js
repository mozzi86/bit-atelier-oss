// kostenZuschlaege.js — the rates of a project's cost estimate: contingency reserve, general contractor surcharge, VAT for both, further
// KG 700 (moved here from @ava/lib/kostenschaetzungLv.js on 23.12.2026, because the fingerprint of the document chain, kettenEingaben.js,
// reads them too; the old module still exports them).
//
// Stored additively as Project.kosten_zuschlaege {reserve_satz?, reserve_ohne_kg, gu_satz, ust_satz, kg700_weitere_netto}. The reserve is
// only stored when it differs from the default of the building task (bauaufgaben.js); before, saving any rate froze the default of that
// day, and a later change of the building task had no effect.
//
// In:  Project record. Out: KOSTEN_ZUSCHLAG_STANDARD, reserveVorgabe(), zuschlaegeAusProjekt(), zuschlaegeZumSpeichern(). Rates as
//      fractions, amounts in euros net. Pure.

import { ketteFuer } from './bauaufgaben.js';
import { zahl } from './lvWerte.js';

/**
 * Default rates. [ASSUMED] office values, assumption, not from a standard: reserve 10 % on KG 300 + 400
 * without PV and battery (KG 442, bought-in kit at 0 % VAT under § 12 Abs. 3 UStG), general contractor surcharge 12 % on
 * KG 300 + 400 ("usual 10–15 %", replaced by the offer), VAT 19 % for the surcharges.
 */
export const KOSTEN_ZUSCHLAG_STANDARD = Object.freeze({
  reserve_satz: 0.10,
  reserve_ohne_kg: Object.freeze(['442']),
  gu_satz: 0.12,
  ust_satz: 0.19,
  kg700_weitere_netto: 0,      // KG 700 beyond the surcharge (planners, reports, fees) that is not in the LV, euros net; VAT at ust_satz
});

/**
 * @typedef {{reserve_satz: number, reserve_ohne_kg: string[], gu_satz: number, ust_satz: number, kg700_weitere_netto: number}} Saetze
 * @typedef {Saetze & {angenommen: boolean, reserve_quelle: 'projekt'|'bauaufgabe'|'buero'}} KostenZuschlaege
 *   angenommen = the project has no rates of its own; reserve_quelle = where the reserve comes from
 */

const istSatz = (/** @type {number|null} */ v) => v !== null && v >= 0 && v <= 1;

/** The reserve that applies without an own rate: the building task's, else the office default. @param {any} projekt @returns {number} fraction */
export const reserveVorgabe = (projekt) => (projekt?.bauaufgabe ? ketteFuer(projekt).reserve_satz : KOSTEN_ZUSCHLAG_STANDARD.reserve_satz);

/**
 * The rates of a project: Project.kosten_zuschlaege over the defaults; rates outside 0…1 fall back to the default.
 * @param {any} projekt Project record (or null)
 * @returns {KostenZuschlaege}
 */
export function zuschlaegeAusProjekt(projekt) {
  const roh = projekt?.kosten_zuschlaege;
  const eigen = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : null;
  const satz = (/** @type {'gu_satz'|'ust_satz'} */ k) => { const v = zahl(eigen?.[k]); return istSatz(v) ? /** @type {number} */ (v) : KOSTEN_ZUSCHLAG_STANDARD[k]; };
  const reserve = zahl(eigen?.reserve_satz), eigeneReserve = istSatz(reserve);
  const ohne = Array.isArray(eigen?.reserve_ohne_kg)
    ? eigen.reserve_ohne_kg.map((/** @type {any} */ k) => String(k).trim()).filter(Boolean)
    : [...KOSTEN_ZUSCHLAG_STANDARD.reserve_ohne_kg];
  const weitere = zahl(eigen?.kg700_weitere_netto);
  return {
    reserve_satz: eigeneReserve ? /** @type {number} */ (reserve) : reserveVorgabe(projekt), reserve_ohne_kg: ohne, gu_satz: satz('gu_satz'), ust_satz: satz('ust_satz'),
    kg700_weitere_netto: weitere !== null && weitere >= 0 ? weitere : 0, angenommen: !eigen,
    reserve_quelle: eigeneReserve ? 'projekt' : projekt?.bauaufgabe ? 'bauaufgabe' : 'buero',
  };
}

/**
 * The record field to store: the reserve only when it differs from the default, so a later change of the building task still applies.
 * @param {Saetze} s @param {any} projekt
 * @returns {{reserve_satz?: number, reserve_ohne_kg: string[], gu_satz: number, ust_satz: number, kg700_weitere_netto: number}}
 */
export function zuschlaegeZumSpeichern(s, projekt) {
  const rest = { reserve_ohne_kg: s.reserve_ohne_kg, gu_satz: s.gu_satz, ust_satz: s.ust_satz, kg700_weitere_netto: s.kg700_weitere_netto };
  return Math.abs(s.reserve_satz - reserveVorgabe(projekt)) < 1e-9 ? rest : { reserve_satz: s.reserve_satz, ...rest };
}
