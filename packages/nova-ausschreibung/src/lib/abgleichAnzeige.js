// abgleichAnzeige.js — what a person reads about the comparison of model and BoQ (plan PLAN-MODELLABGLEICH-2026-12-23.md § 3). The card
// "Kettenstand" and scripts/dokumentkette.mjs both take their sentence and their list from here, so app and script name the same state.
//
// In:  the result of modellAbgleich() (@core/lib/modellAbgleich). Out: abgleichAnzeige(), aenderungText(). Pure; texts are German i18n keys
//      (English in @core/lib/i18nTeile/kettenstand.js).

/** @typedef {import('@core/lib/modellAbgleich').Abgleich} Abgleich */
/**
 * @typedef {object} AbgleichAnzeige
 * @property {string} text German i18n key; {d} = date of the last check
 * @property {string|null} geprueft_am ISO time stamp for {d}
 * @property {boolean} warnung the model differs from the state the BoQ was checked against
 * @property {boolean} pruefbar a person can confirm the BoQ now ("LV geprüft")
 * @property {Abgleich['aenderungen']} aenderungen
 */

/** Sentence per state (German = i18n key). @type {Readonly<Record<'unbekannt'|'nie'|'gleich'|'anders', string>>} */
export const ABGLEICH_TEXT = Object.freeze({
  unbekannt: 'Ob das LV zum Modell passt, ist nicht bestimmbar: Das Modell ist nicht geladen.',
  nie: 'LV noch nicht mit dem Modell abgeglichen',
  gleich: 'LV passt zum geprüften Modellstand vom {d}',
  anders: 'Modell geändert, LV prüfen',
});

/**
 * @param {Abgleich|null} abgleich null = no project
 * @returns {AbgleichAnzeige|null} null = nothing to say: the project has no model (also when its removal was confirmed)
 */
export function abgleichAnzeige(abgleich) {
  if (!abgleich || abgleich.status === 'kein_modell') return null;
  const { status, geprueft_am, aenderungen, gruppen } = abgleich;
  if (status === 'gleich' && !Object.keys(gruppen).length) return null;
  return { text: ABGLEICH_TEXT[status], geprueft_am, warnung: status === 'anders', pruefbar: status === 'anders' || status === 'nie', aenderungen };
}

/**
 * One change as a line: "Fenster: 4 × Dreiflügelig … → 4 × Zweiflügelig …".
 * @param {Abgleich['aenderungen'][number]} aenderung @param {(text: string) => string} [t] translation
 */
export function aenderungText({ titel, vorher, nachher }, t = (x) => x) {
  return `${t(titel)}: ${vorher === nachher ? `${t(nachher)} (${t('Einzelheiten geändert')})` : `${t(vorher)} → ${t(nachher)}`}`;
}
