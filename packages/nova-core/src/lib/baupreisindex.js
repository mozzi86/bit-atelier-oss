// baupreisindex.js — which construction price index applies to a project and how it goes on after the last published value (plan
// 23.12.2026, part A). The rows are the office catalogue "Preisindexreihe" (editable; shipped data: server/baupreisindex-daten.js).
//
// A row holds actual points (index 2021 = 100) and, per scenario, annual rates. Forecast points are CALCULATED here and never stored:
// once the office enters a newer actual value, every scenario runs from that value on.
//   point(year J, month of the last actual value) = point(J − 1) × (1 + rate of year J)
// The rate is therefore the change against the same month of the previous year, as Destatis publishes it. The BBSR forecast gives
// annual averages; using them on a single month is an approximation [ASSUMED].
//
// In:  catalogue rows {reihe, index_art, punkte: [{periode 'YYYY-MM', wert, prognose}], szenarien: [{key, raten: [{ab_jahr, satz,
//      assumed, herkunft}]}]}, the project (Project.bauaufgabe). Out: SZENARIEN, INDEX_ARTEN, szenarioVon(), prognosePunkte(),
//      reiheMitSzenario(), indexArtFuer(), reiheFuer(), istAlteAnnahmeReihe(). Pure — no React, no API.

import { BAUPREISINDEX_REIHEN, ALTE_ANNAHME_PUNKTE, ALTE_ANNAHME_REIHE } from '../../server/baupreisindex-daten.js';
import { bauaufgabeAusProjekt } from './bauaufgaben.js';

/** @typedef {'niedrig'|'mittel'|'hoch'} Szenario */
/** @typedef {{periode: string, wert: number, prognose: boolean, assumed?: boolean, herkunft?: string}} Indexpunkt */

/** The scenarios, from the lowest to the highest increase. */
export const SZENARIEN = /** @type {ReadonlyArray<Szenario>} */ (Object.freeze(['niedrig', 'mittel', 'hoch']));

/** Building kinds of the official series; the names are i18n keys. */
export const INDEX_ARTEN = Object.freeze({
  wohngebaeude: 'Wohngebäude',
  buerogebaeude: 'Bürogebäude',
  gewerbe: 'gewerbliche Betriebsgebäude',
});

/**
 * A stored scenario name, "mittel" when missing or unknown.
 * @param {unknown} wert @returns {Szenario}
 */
export const szenarioVon = (wert) => SZENARIEN.find((s) => s === wert) || 'mittel';

const PERIODE = /^(\d{4})-(\d{1,2})$/;

/**
 * Actual points of a row in time order (unreadable ones left out).
 * @param {any} reihe @returns {Array<{jahr: number, monat: number, wert: number}>}
 */
function istPunkte(reihe) {
  return (Array.isArray(reihe?.punkte) ? reihe.punkte : []).flatMap((/** @type {any} */ p) => {
    const m = PERIODE.exec(String(p?.periode ?? '').trim());
    if (!m || p.prognose || typeof p.wert !== 'number' || !Number.isFinite(p.wert) || p.wert <= 0) return [];
    return [{ jahr: Number(m[1]), monat: Number(m[2]), wert: p.wert }];
  }).sort((a, b) => a.jahr * 12 + a.monat - (b.jahr * 12 + b.monat));
}

/**
 * The forecast points of a scenario: one per year after the last actual value, in the same month.
 * @param {any} reihe catalogue row with `szenarien`
 * @param {Szenario} szenario
 * @param {number} [jahre] number of points (years), default 10
 * @returns {Indexpunkt[]} empty without rates or actual points; assumed = this rate or an earlier one of the chain is an assumption
 */
export function prognosePunkte(reihe, szenario, jahre = 10) {
  const raten = ((Array.isArray(reihe?.szenarien) ? reihe.szenarien : []).find((/** @type {any} */ s) => s?.key === szenario)?.raten || [])
    .filter((/** @type {any} */ r) => Number.isFinite(Number(r?.ab_jahr)) && typeof r?.satz === 'number' && Number.isFinite(r.satz))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => a.ab_jahr - b.ab_jahr);
  const letzter = istPunkte(reihe).at(-1);
  if (!letzter || !raten.length) return [];
  const out = [];
  let wert = letzter.wert, assumed = false;
  for (let i = 1; i <= jahre; i += 1) {
    const jahr = letzter.jahr + i;
    const passend = raten.filter((/** @type {any} */ r) => Number(r.ab_jahr) <= jahr).at(-1);
    // a year before the first rate takes the first one: only when the rates start later than the actual values end [ASSUMED]
    const rate = passend || raten[0];
    wert *= 1 + rate.satz;
    assumed = assumed || !passend || Boolean(rate.assumed);
    out.push({ periode: `${jahr}-${String(letzter.monat).padStart(2, '0')}`, wert, prognose: true, assumed, herkunft: String(rate.herkunft || '') });
  }
  return out;
}

/**
 * A row with actual and calculated forecast points, ready for indexFaktor() (kataloge.js). A row without `szenarien` (an own row of
 * the office, the old assumed row) is returned unchanged: its own points apply.
 * @param {any} reihe @param {Szenario} [szenario]
 * @returns {any}
 */
export function reiheMitSzenario(reihe, szenario = 'mittel') {
  if (!Array.isArray(reihe?.szenarien) || !reihe.szenarien.length) return reihe;
  const ist = (reihe.punkte || []).filter((/** @type {any} */ p) => !p?.prognose);
  return { ...reihe, punkte: [...ist, ...prognosePunkte(reihe, szenario)] };
}

const NAECHSTLIEGEND = 'Für diese Gebäudeart gibt es keine eigene Reihe – gerechnet mit der nächstliegenden [Annahme].';
const INGENIEURBAU = 'Ersatzreihe gewerbliche Betriebsgebäude – für Verkehrs- und Ingenieurbau eine eigene Reihe im Katalog pflegen [Annahme].';
const KONVENTIONELL = 'Die Reihe gilt für konventionelle Bauart, nicht für Modulbau [Annahme].';
const ANGENOMMEN = 'Bauaufgabe angenommen (Einfamilienhaus) – Gebäudeart in der Karte Bauaufgabe festlegen.';
const NEUBAU = 'Die Reihe gilt für Neubau; die Maßnahme ist kein Neubau [Annahme].';

/** All hints of indexArtFuer() (i18n keys). */
export const INDEX_HINWEISE = Object.freeze([NAECHSTLIEGEND, INGENIEURBAU, KONVENTIONELL, ANGENOMMEN, NEUBAU]);

/** Building type (bauaufgaben.js) → series and the hint it needs. */
const ART_JE_GEBAEUDE = /** @type {Record<string, [keyof typeof INDEX_ARTEN, string|null]>} */ ({
  efh: ['wohngebaeude', null], dhh_rh: ['wohngebaeude', null], mfh: ['wohngebaeude', null],
  modulbau: ['wohngebaeude', KONVENTIONELL],
  buero: ['buerogebaeude', null], hotel: ['buerogebaeude', NAECHSTLIEGEND], schule_kita: ['buerogebaeude', NAECHSTLIEGEND], krankenhaus: ['buerogebaeude', NAECHSTLIEGEND],
  halle: ['gewerbe', null], einzelhandel: ['gewerbe', NAECHSTLIEGEND], parkhaus: ['gewerbe', NAECHSTLIEGEND],
  bahnhof: ['gewerbe', INGENIEURBAU], flughafen: ['gewerbe', INGENIEURBAU], bruecke: ['gewerbe', INGENIEURBAU],
});

/**
 * The building kind of the index series for a project.
 * @param {any} projekt Project record (or null)
 * @returns {{art: keyof typeof INDEX_ARTEN, hinweise: string[]}} hinweise = German texts (i18n keys)
 */
export function indexArtFuer(projekt) {
  const { gebaeudeart, massnahme } = bauaufgabeAusProjekt(projekt);
  const [art, hinweis] = ART_JE_GEBAEUDE[gebaeudeart.id] || ['wohngebaeude', NAECHSTLIEGEND];
  const hinweise = [];
  if (projekt?.bauaufgabe?.gebaeudeart !== gebaeudeart.id) hinweise.push(ANGENOMMEN);
  if (hinweis) hinweise.push(hinweis);
  if (massnahme.id !== 'neubau') hinweise.push(NEUBAU);
  return { art, hinweise };
}

/**
 * The series for a building kind: project override, then the office row, then the shipped one. Found by `index_art`, never by name,
 * so the old assumed row (no index_art) is never used.
 * @param {Record<string, any[]>|null|undefined} kataloge catalogue snapshot (/api/catalogs)
 * @param {string} art key of INDEX_ARTEN
 * @param {string|null} [projektId]
 * @returns {{reihe: any, eingebaut: boolean}} eingebaut = the office catalogue has no usable row, the shipped one is used
 */
export function reiheFuer(kataloge, art, projektId = null) {
  const zeilen = (Array.isArray(kataloge?.Preisindexreihe) ? kataloge.Preisindexreihe : [])
    .filter((/** @type {any} */ r) => r?.index_art === art && istPunkte(r).length > 0);
  const eigene = projektId ? zeilen.find((/** @type {any} */ r) => r.projekt_override_id === projektId) : null;
  const zeile = eigene || zeilen.find((/** @type {any} */ r) => !r.projekt_override_id);
  if (zeile) return { reihe: zeile, eingebaut: false };
  return { reihe: BAUPREISINDEX_REIHEN.find((r) => r.index_art === art) || null, eingebaut: true };
}

/**
 * Is this the assumed series shipped until 12/2026, unchanged by the office?
 * @param {any} zeile catalogue row @returns {boolean}
 */
export function istAlteAnnahmeReihe(zeile) {
  const p = Array.isArray(zeile?.punkte) ? zeile.punkte : [];
  return zeile?.reihe === ALTE_ANNAHME_REIHE && !zeile.index_art && p.length === ALTE_ANNAHME_PUNKTE.length
    && ALTE_ANNAHME_PUNKTE.every((a, i) => p[i]?.periode === a.periode && Number(p[i]?.wert) === a.wert);
}
