// lvWerte.js — how the numbers of one BoQ position (LVPosition) are read (plan 23.12.2026, part B2). One reading for the document chain
// (@ava/lib/kostenschaetzungLv.js, lvDruck.js, kostenseite.js), the BoQ table (avaUtils.js) and the client portal (bauherrProjektion.js).
// Before, each had its own: a VAT rate of null counted 0 % on a sheet and 19 % in the estimate, "7" was 7 % in the portal and 19 % in
// the estimate, contingency items were outside the BoQ sum but inside the estimate.
//
// In:  LVPosition {quantity, unit_price, ust_satz, kennz}, numbers or text. Out: zahl(), ustSatz(), istBedarfsposition(),
//      positionNetto(), positionBrutto(), ohnePreis(). Euros, rates as fractions (0.19). Pure — no React, no API.

import { zahlLesen } from './zahlEingabe.js';

/**
 * A stored number: plain notation as JSON writes it ("12.345" = 12.345), else German notation ("12,5", "1.234,56").
 * @param {unknown} v @returns {number|null} null = missing or not readable
 */
export function zahl(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'string' && /^\s*[+-]?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : zahlLesen(v);
  return n === null || !Number.isFinite(n) ? null : n;
}

/**
 * VAT rate of a position as a fraction. Stored as fraction (0.19) or percent (19), as number or text; missing, negative or above 100 % →
 * the standard rate. 0 is a rate of its own (PV under § 12 Abs. 3 UStG, public charges).
 * @param {unknown} v LVPosition.ust_satz
 * @param {number} standard standard rate, fraction
 * @returns {number} fraction, e.g. 0.19
 */
export function ustSatz(v, standard) {
  const s = zahl(v);
  if (s === null || s < 0 || s > 100) return standard;
  return s > 1 ? s / 100 : s;
}

/**
 * Contingency item (Bedarfs-/Eventualposition ohne Gesamtbetrag, VOB; 73-08): priced, but not part of any sum. Recognised from our own
 * value ("Bedarfsposition") and imported marks (GAEB 90 kennz text, GAEB XML Provis "WithoutTotal") [ASSUMED spellings].
 * @param {{kennz?: string|null}|null|undefined} p
 * @returns {boolean}
 */
export const istBedarfsposition = (p) => /bedarf|eventual|withouttotal/i.test(String(p?.kennz || ''));

/**
 * Net amount of a position, euros: quantity × unit price, a missing number counts 0. Also for contingency items; whoever sums up leaves
 * them out with istBedarfsposition().
 * @param {any} p @returns {number}
 */
export function positionNetto(p) {
  return (zahl(p?.quantity) ?? 0) * (zahl(p?.unit_price) ?? 0);
}

/** Gross amount of a position, euros. @param {any} p @param {number} standard standard VAT rate, fraction @returns {number} */
export const positionBrutto = (p, standard) => positionNetto(p) * (1 + ustSatz(p?.ust_satz, standard));

/**
 * Has the position a quantity but no unit price? Imports without prices (GAEB X83, D83) store null; 0 € is a price ("in another position").
 * @param {any} p @returns {boolean}
 */
export const ohnePreis = (p) => zahl(p?.unit_price) === null && zahl(p?.quantity) !== 0;
