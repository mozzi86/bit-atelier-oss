// zahlEingabe.js — reads a number typed by a person (plan 23.12.2026, part B1). The number fields of the document chain converted every
// keystroke with Number(text.replace(",", ".")): "12," became 12, so "12,5" could not be typed, and "850.000" was stored as 850.
//
// German notation first: a comma is the decimal separator; dots in groups of three without a comma are thousands ("850.000" = 850000,
// "1.234,56" = 1234.56). A single dot in any other place is a decimal point ("12.5" = 12.5, "0.125" = 0.125).
//
// In:  text of an input field. Out: zahlLesen(), zahlSchreiben(), ungueltigeEingabe(). No React; ungueltigeEingabe() reads the DOM.

/**
 * The number in a text, German or plain notation; a trailing "€", "%" and spaces are ignored.
 * @param {unknown} text
 * @returns {number|null} null = empty; NaN = not a number
 */
export function zahlLesen(text) {
  if (typeof text === 'number') return Number.isFinite(text) ? text : NaN;
  const s = String(text ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/[€%]$/, '').replace(/^−/, '-');
  if (s === '') return null;
  if (/^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(s)) return Number(s.replace(',', '.'));
  return NaN;
}

/**
 * A stored number as text for an input field: decimal comma, no thousands separators; zahlLesen() reads it back unchanged.
 * @param {unknown} wert number (or stored text) @returns {string} '' for a missing value
 */
export function zahlSchreiben(wert) {
  if (wert === null || wert === undefined || wert === '') return '';
  const n = typeof wert === 'number' ? wert : zahlLesen(wert);
  return n === null || !Number.isFinite(n) ? String(wert) : String(n).replace('.', ',');
}

/**
 * Is there a field with an unreadable number inside an element? Asked before saving, so the old value is not stored silently.
 * @param {Element|null|undefined} bereich
 * @returns {boolean}
 */
export const ungueltigeEingabe = (bereich) => Boolean(bereich?.querySelector('[data-zahl-ungueltig="ja"]'));
