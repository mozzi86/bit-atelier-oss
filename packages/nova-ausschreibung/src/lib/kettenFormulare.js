import { zeilenAusFeld } from '@core/lib/druck/textBausteine';
// kettenFormulare.js — the four forms of the document chain in the cost control: rates, savings plan, price escalation, approval papers.
// Per form: what it shows for a stored project (…AlsForm), and the project fields it stores (…Patch). Kept apart from the cards because all
// cards calculate with the open drafts of all forms (useKettenEntwuerfe.js), and so it can be tested without React (plan 23.12.2026, B1/B3).
//
// In:  Project record, form values (texts as typed). Out: forms, patches for Project.update(); a patch throws an Error with a German
//      sentence (i18n key) when the input is not valid. Rates in forms are percent, in patches fractions; amounts euros. Pure.

import { szenarioVon } from '@core/lib/baupreisindex';
import { reserveVorgabe, zuschlaegeAusProjekt, zuschlaegeZumSpeichern } from '@core/lib/kostenZuschlaege';
import { periodeAus } from '@core/lib/rules/preissteigerung';
import { zahlLesen, zahlSchreiben } from '@core/lib/zahlEingabe';
import { istBeispiel } from './sparpakete.js';

/** Messages of invalid input (i18n keys). */
export const FORM_FEHLER = Object.freeze({
  saetze: 'Sätze in Prozent zwischen 0 und 100, Beträge als Zahl ≥ 0',
  preisstand: 'Preisstand als Monat angeben (JJJJ-MM)',
  termine: 'Die Fertigstellung liegt vor dem Baubeginn',
});

const alsProzent = (/** @type {number} */ v) => zahlSchreiben(Math.round(v * 10000) / 100);

/** @typedef {{reserve: string|null, ohne: string, gu: string, ust: string, weitere: string}} SaetzeForm reserve null = the default of the building task applies */

/** The rates as text fields. @param {any} projekt @returns {SaetzeForm} */
export function saetzeAlsForm(projekt) {
  const z = zuschlaegeAusProjekt(projekt);
  return { reserve: z.reserve_quelle === 'projekt' ? alsProzent(z.reserve_satz) : null, ohne: z.reserve_ohne_kg.join(', '), gu: alsProzent(z.gu_satz), ust: alsProzent(z.ust_satz),
    weitere: zahlSchreiben(z.kg700_weitere_netto || 0) };
}

/** The reserve field as shown: the own rate, else the default as text. @param {SaetzeForm} f @param {any} projekt */
export const reserveText = (f, projekt) => f.reserve ?? alsProzent(reserveVorgabe(projekt));

/**
 * @param {SaetzeForm} f @param {any} projekt
 * @returns {{kosten_zuschlaege: ReturnType<typeof zuschlaegeZumSpeichern>}}
 */
export function saetzePatch(f, projekt) {
  const satz = (/** @type {string} */ s) => { const v = zahlLesen(s); if (v === null || !(v >= 0 && v <= 100)) throw new Error(FORM_FEHLER.saetze); return v / 100; };
  const weitere = zahlLesen(f.weitere) ?? 0;
  if (!(weitere >= 0)) throw new Error(FORM_FEHLER.saetze);
  return { kosten_zuschlaege: zuschlaegeZumSpeichern({
    reserve_satz: f.reserve === null ? reserveVorgabe(projekt) : satz(f.reserve), reserve_ohne_kg: String(f.ohne).split(/[,;\s]+/).filter(Boolean),
    gu_satz: satz(f.gu), ust_satz: satz(f.ust), kg700_weitere_netto: weitere,
  }, projekt) };
}

/** A project without a savings plan: nothing, no example (until 23.12.2026 the example stood in printed documents). */
export const LEERER_PLAN = Object.freeze({ deckel_brutto: null, basis: Object.freeze([]), bausteine: Object.freeze([]), pakete: Object.freeze([]) });

/** The stored plan as the form edits it, without the example older versions stored. @param {any} projekt */
export function planAlsForm(projekt) {
  const p = projekt?.sparpakete;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return LEERER_PLAN;
  return Array.isArray(p.bausteine) && p.bausteine.some(istBeispiel) ? { ...p, bausteine: p.bausteine.filter((/** @type {any} */ b) => !istBeispiel(b)) } : p;
}

/**
 * The plan as stored: changes without a position (a row just added, the OZ "000.00" of the old example) are left out, unknown keys stay.
 * @param {any} plan @returns {{sparpakete: any}}
 */
export function planPatch(plan) {
  const gueltig = (/** @type {any} */ liste) => (Array.isArray(liste) ? liste : []).filter((a) => a && String(a.oz ?? '').trim() !== '000.00' && (String(a.oz ?? '').trim() || a.position_id));
  const bausteine = Array.isArray(plan?.bausteine) ? plan.bausteine : [];
  return { sparpakete: { ...plan, basis: gueltig(plan?.basis), bausteine: bausteine.map((/** @type {any} */ b) => ({ ...b, aenderungen: gueltig(b?.aenderungen) })),
    pakete: Array.isArray(plan?.pakete) ? plan.pakete : [] } };
}

/** @typedef {{aktiv: boolean, szenario: import('@core/lib/baupreisindex').Szenario, preisstand: string, beginn: string, fertig: string}} SteigerungForm */

/** The escalation fields; the tick is preset for a project that has not decided yet. @param {any} p @returns {SteigerungForm} */
export function steigerungAlsForm(p) {
  const ps = p?.preissteigerung && typeof p.preissteigerung === 'object' ? p.preissteigerung : {};
  return { aktiv: ps.aktiv !== false, szenario: szenarioVon(ps.szenario), preisstand: periodeAus(ps.preisstand) || '',
    beginn: String(p?.start_date || '').slice(0, 10), fertig: String(p?.completion_date || '').slice(0, 10) };
}

/**
 * The dates only when they changed here: they belong to the project form as well.
 * @param {SteigerungForm} f @param {any} projekt
 * @returns {{preissteigerung: any, start_date?: string|null, completion_date?: string|null}}
 */
export function steigerungPatch(f, projekt) {
  if (f.preisstand && !periodeAus(f.preisstand)) throw new Error(FORM_FEHLER.preisstand);
  if (f.beginn && f.fertig && f.fertig < f.beginn) throw new Error(FORM_FEHLER.termine);
  const alt = steigerungAlsForm(projekt);
  return { preissteigerung: { ...(projekt?.preissteigerung || {}), aktiv: f.aktiv, szenario: f.szenario, preisstand: periodeAus(f.preisstand) },
    ...(alt.beginn === f.beginn ? {} : { start_date: f.beginn || null }), ...(alt.fertig === f.fertig ? {} : { completion_date: f.fertig || null }) };
}

const zeilenAus = (/** @type {string} */ s) => String(s).split('\n').map((z) => z.trim()).filter(Boolean);
/** @typedef {{genehmigung: Record<string, any>, befreiungen: any[], erklaerung: string, unterlagen: string, einleitung: string}} UnterlagenForm */

/** Approval papers and report introduction. @param {any} p @returns {UnterlagenForm} */
export const unterlagenAlsForm = (p) => ({ genehmigung: p?.genehmigung || {}, befreiungen: Array.isArray(p?.befreiungen) ? p.befreiungen.map((/** @type {any} */ b) => ({ ...b, begruendung: zeilenAusFeld(b?.begruendung) })) : [], erklaerung: p?.nachbar_erklaerung || '',
  unterlagen: zeilenAusFeld(p?.vorgelegte_unterlagen).join('\n'), einleitung: p?.bericht_einleitung || '' });

/** @param {UnterlagenForm} f */
export const unterlagenPatch = (f) => ({ genehmigung: f.genehmigung, befreiungen: f.befreiungen.map((b) => ({ ...b, begruendung: zeilenAus((b?.begruendung || []).join('\n')) })),
  nachbar_erklaerung: f.erklaerung.trim(), vorgelegte_unterlagen: zeilenAus(f.unterlagen), bericht_einleitung: f.einleitung.trim() });
