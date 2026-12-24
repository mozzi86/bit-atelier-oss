// sparBausteinBibliothek.js — office library of savings building blocks (12.12.2026, PLAN-10X "Bürobibliothek"): a block that saved
// money in one project (single carport instead of a double one, fitted cupboard later …) is kept once for the office and taken over
// by the next project without typing it again.
//
// A project block (sparpakete.js) changes LV positions by OZ, and OZ differ from project to project. A library block therefore
// names the position by what it IS: the LV short text (and the StLB key where the LV has one) plus the unit. Taking it over maps
// each change back to the position of the project's LV (OZ, and its id since 23.12.2026, because an OZ can occur twice); what cannot be mapped (no matching position, or several) is reported as open
// instead of being guessed. A change may give a quantity factor (`menge_faktor`, e.g. 0.6 = paving reduced by 40 %) that is turned
// into the absolute quantity of the matched position.
//
// Data: entity SparBaustein, office-wide (scope "buero", no project_id) {schluessel, titel, notiz?, blatt?, aenderungen: [{kurztext,
//   stlb?, einheit?, quantity?, unit_price?, menge_faktor?}]}; plus the read-only base stock START_BAUSTEINE (neutral, no project).
// The sheet (`blatt`) comes from the object templates (@core/lib/bauteil/objektVorlagen.js, vorlageAlsBlatt) — library first.
//
// In:  library rows, LVPosition records, a project block. Out: bibliothekMitStart(), bausteinAusBibliothek(), bausteinFuerBibliothek(),
//      textNormal(). Pure — no React, no API (script, harness, app).

import { positionSucher } from './sparpakete.js';
import { zahl } from '@core/lib/lvWerte';
import { GRUNDBESTAND, vorlageAlsBlatt } from '@core/lib/bauteil/objektVorlagen';

/** @typedef {{kurztext: string, stlb?: string, einheit?: string, quantity?: number, unit_price?: number, menge_faktor?: number}} BibAenderung */
/** @typedef {{schluessel: string, titel: string, notiz?: string, blatt?: Record<string, any>, aenderungen: BibAenderung[], herkunft?: 'grundbestand'|'buero', id?: string, scope?: 'buero'}} SparBaustein */

const vorlage = (/** @type {string} */ s) => GRUNDBESTAND.find((v) => v.schluessel === s);
const blattVon = (/** @type {string} */ s) => { const v = vorlage(s); return v ? vorlageAlsBlatt(v) : undefined; };
const preisVon = (/** @type {string} */ s) => vorlage(s)?.lv.ep_netto;

/**
 * Base stock: six neutral starter blocks (no project, no OZ). Prices of the replacing objects come from the
 * object templates; [ASSUMED] the paving factor 0.6 and the backfill price 18 €/m³ (own excavated soil instead of delivered gravel).
 * @type {ReadonlyArray<SparBaustein>}
 */
export const START_BAUSTEINE = Object.freeze(/** @type {SparBaustein[]} */ ([
  { schluessel: 'carport-einzel-statt-doppel', titel: 'Einzelcarport statt Doppelcarport', notiz: 'Ein Stellplatz überdacht, der zweite offen',
    blatt: blattVon('carport-einzel'), aenderungen: [{ kurztext: 'Carport', einheit: 'St', unit_price: preisVon('carport-einzel') }] },
  { schluessel: 'einbauschrank-spaeter', titel: 'Einbauschrank später', notiz: 'Nach Einzug durch den Bauherrn',
    blatt: blattVon('einbauschrank-240'), aenderungen: [{ kurztext: 'Einbauschrank', quantity: 0 }] },
  { schluessel: 'verfuellung-mit-aushub', titel: 'Verfüllung mit Aushub', notiz: 'Geeigneten Aushub wieder einbauen statt Kies liefern',
    aenderungen: [{ kurztext: 'Verfüllung', einheit: 'm³', unit_price: 18 }] },
  { schluessel: 'einfriedung-spaeter', titel: 'Einfriedung später', notiz: 'Zaun nach Bezug in Eigenleistung oder 2. Bauabschnitt',
    blatt: blattVon('zaun-stabgitter-120'), aenderungen: [{ kurztext: 'zaun', quantity: 0 }] },
  { schluessel: 'kaminofen-statt-kachelofen', titel: 'Kaminofen statt Kachelofen', notiz: 'Gleicher Schornstein, kleinerer Ofen',
    blatt: blattVon('kaminofen'), aenderungen: [{ kurztext: 'ofen', einheit: 'St', unit_price: preisVon('kaminofen') }] },
  { schluessel: 'pflaster-reduziert', titel: 'Pflaster reduziert', notiz: 'Wege schmaler, Rest Rasen oder Schotterrasen',
    aenderungen: [{ kurztext: 'Pflaster', menge_faktor: 0.6 }] },
].map((b) => Object.freeze({ ...b, herkunft: /** @type {const} */ ('grundbestand') }))));

/**
 * Base stock plus the office rows; an office row with the key of a base block replaces it (the office adapted it).
 * @param {any[]} [buero] SparBaustein records
 * @returns {SparBaustein[]}
 */
export function bibliothekMitStart(buero = []) {
  const eigene = (Array.isArray(buero) ? buero : []).filter((b) => b && b.schluessel && Array.isArray(b.aenderungen))
    .map((b) => ({ ...b, herkunft: /** @type {const} */ ('buero') }));
  const ersetzt = new Set(eigene.map((b) => b.schluessel));
  return [...START_BAUSTEINE.filter((b) => !ersetzt.has(b.schluessel)), ...eigene];
}

/** Text for comparing short texts: lower case, umlauts kept, punctuation and multiple spaces removed. @param {unknown} s */
export function textNormal(s) {
  return String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const einheitNormal = (/** @type {unknown} */ e) => textNormal(e).replace(/^stk?$|^stück$/, 'st').replace(/^m3$/, 'm³').replace(/^m2$/, 'm²');
const positionsText = (/** @type {any} */ p) => textNormal(p?.short_text || p?.title || '');

/**
 * Positions of the LV a library change means: StLB key first (exact), else the short text — equal, or one containing the other
 * as a part — and, where both give one, the same unit. Several matches stay open (the caller reports them).
 * @param {BibAenderung} a
 * @param {any[]} positionen
 * @returns {any[]}
 */
function treffer(a, positionen) {
  const einheit = a.einheit ? einheitNormal(a.einheit) : '';
  const passtEinheit = (/** @type {any} */ p) => !einheit || !p?.unit || einheitNormal(p.unit) === einheit;
  if (a.stlb) {
    const s = positionen.filter((p) => p?.stlb && String(p.stlb).trim() === String(a.stlb).trim() && passtEinheit(p));
    if (s.length) return s;
  }
  const k = textNormal(a.kurztext);
  if (!k) return [];
  const gleich = positionen.filter((p) => positionsText(p) === k && passtEinheit(p));
  if (gleich.length) return gleich;
  // the library text inside the position text ("carport" in "doppelcarport holz"), or the whole position text inside the library text
  return positionen.filter((p) => { const t = positionsText(p); return t && (t.includes(k) || k.includes(t)) && passtEinheit(p); });
}

/**
 * Takes a library block over into a project: each change is mapped to the OZ of the matching LV position.
 * @param {SparBaustein} eintrag
 * @param {any[]} positionen LVPosition records of the project
 * @param {{id?: string}} [opt] id of the new project block (default: the library key)
 * @returns {{baustein: {id: string, titel: string, notiz?: string, blatt?: Record<string, any>, aenderungen: Array<{position_id?: string, oz: string, quantity?: number, unit_price?: number}>, bibliothek_ref: string},
 *            offen: Array<{kurztext: string, grund: 'keine'|'mehrere', kandidaten: string[]}>}}
 */
export function bausteinAusBibliothek(eintrag, positionen, opt = {}) {
  /** @type {Array<{position_id?: string, oz: string, quantity?: number, unit_price?: number}>} */
  const aenderungen = [];
  /** @type {Array<{kurztext: string, grund: 'keine'|'mehrere', kandidaten: string[]}>} */
  const offen = [];
  for (const a of eintrag.aenderungen || []) {
    const t = treffer(a, positionen || []);
    if (t.length !== 1) { offen.push({ kurztext: a.kurztext, grund: t.length ? 'mehrere' : 'keine', kandidaten: t.map((p) => String(p.oz)) }); continue; }
    const p = t[0];
    /** @type {{position_id?: string, oz: string, quantity?: number, unit_price?: number}} */
    const z = { ...(p.id == null ? {} : { position_id: String(p.id) }), oz: String(p.oz) };
    if (a.quantity != null) z.quantity = a.quantity;
    else if (a.menge_faktor != null) z.quantity = Math.round((zahl(p.quantity) ?? 0) * a.menge_faktor * 100) / 100;
    if (a.unit_price != null) z.unit_price = a.unit_price;
    aenderungen.push(z);
  }
  return {
    baustein: { id: opt.id || eintrag.schluessel, titel: eintrag.titel, ...(eintrag.notiz ? { notiz: eintrag.notiz } : {}),
      ...(eintrag.blatt ? { blatt: eintrag.blatt } : {}), aenderungen, bibliothek_ref: eintrag.schluessel },
    offen,
  };
}

/**
 * A project block as library record: each OZ becomes the short text, StLB key and unit of its position; a change whose OZ is not
 * in the LV, or names several positions, is left out and named.
 * @param {{id: string, titel: string, notiz?: string, blatt?: any, aenderungen: Array<{position_id?: string, oz: string, quantity?: number, unit_price?: number}>}} baustein
 * @param {any[]} positionen
 * @returns {{eintrag: SparBaustein & {scope: 'buero'}, fehlende_oz: string[]}}
 */
export function bausteinFuerBibliothek(baustein, positionen) {
  const suche = positionSucher(positionen || []);
  /** @type {BibAenderung[]} */
  const aenderungen = [];
  /** @type {string[]} */
  const fehlende_oz = [];
  for (const a of baustein.aenderungen || []) {
    const p = suche(a).position;
    if (!p) { fehlende_oz.push(String(a.oz)); continue; }
    aenderungen.push({ kurztext: String(p.short_text || p.title || ''), ...(p.stlb ? { stlb: String(p.stlb) } : {}), ...(p.unit ? { einheit: String(p.unit) } : {}),
      ...(a.quantity != null ? { quantity: a.quantity } : {}), ...(a.unit_price != null ? { unit_price: a.unit_price } : {}) });
  }
  const schluessel = textNormal(baustein.titel || baustein.id).replace(/ /g, '-').replace(/[^a-z0-9äöüß-]/g, '') || String(baustein.id);
  return { eintrag: { scope: 'buero', schluessel, titel: baustein.titel, ...(baustein.notiz ? { notiz: baustein.notiz } : {}),
    ...(baustein.blatt ? { blatt: baustein.blatt } : {}), aenderungen }, fehlende_oz };
}
