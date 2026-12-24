// preissteigerung.js — how much a unit price rises from its price level until the work is carried out, per BoQ position (plan
// 23.12.2026, part A): price level of the position → month of execution of its trade → factor of the construction price index in the
// three scenarios, through indexFaktor() (kataloge.js). No flat surcharge: every position has its own two dates.
//
// Price level: the price layer the unit price comes from (index layer: its target month), else Project.preissteigerung.preisstand.
// Execution:   schedule tasks that name the position, else tasks of the same trade, else the middle between Project.start_date and
//              Project.completion_date [ASSUMED for all trades alike].
// A factor of 1 always has a reason (GRUND); nothing is left out silently. Commissioned or billed prices are not escalated.
//
// In:  project, office catalogues, ScheduleTask, PreisSchicht and Tender rows, LVPosition. Periods "YYYY-MM", dates ISO (UTC days),
//      factors dimensionless. Out: GRUND, PS_HINWEISE, periodeAus(), preisstandFuer(), ausfuehrungFuer(), preissteigerungKontext().
//      Pure — no React, no API.

import { indexFaktor } from '../kataloge.js';
import { SZENARIEN, indexArtFuer, reiheFuer, reiheMitSzenario, szenarioVon } from '../baupreisindex.js';
import { STLB_LB } from '../bauteil/gewerke.js';
import { aktiveSchicht, rangfolge } from './priceStack.js';

/** @typedef {import('../baupreisindex.js').Szenario} Szenario */
/** @typedef {'kg_ausgenommen'|'beauftragt'|'preisstand_fehlt'|'termin_fehlt'|'vor_preisstand'|'reihe_fehlt'} Grund */
/** @typedef {{periode: string|null, quelle: 'schicht'|'projekt'|null, art: string|null}} Preisstand */
/** @typedef {{periode: string|null, von: string|null, bis: string|null, quelle: 'position'|'gewerk'|'projekt'|null, vorgaenge: number}} Ausfuehrung */
/**
 * @typedef {object} PositionsSteigerung
 * @property {{niedrig: number, mittel: number, hoch: number}} faktor price at execution / price at the price level
 * @property {Preisstand} preisstand
 * @property {Ausfuehrung} ausfuehrung
 * @property {Grund|null} grund why the factor is 1; null = escalated
 * @property {boolean} geklemmt a date lies outside the series, its edge value was used
 */
/**
 * @typedef {object} PreissteigerungKontext
 * @property {boolean} aktiv the project counts the escalation in (Project.preissteigerung.aktiv)
 * @property {Szenario} szenario chosen scenario
 * @property {any} reihe catalogue row used, null when none
 * @property {boolean} eingebaut the shipped series was used because the office catalogue has none
 * @property {string[]} hinweise German texts (i18n keys)
 * @property {(position: any) => PositionsSteigerung} fuer
 */

/** Reasons for a factor of 1, as shown (i18n keys). */
export const GRUND = /** @type {Readonly<Record<Grund, string>>} */ (Object.freeze({
  kg_ausgenommen: 'KG 100 und 700: folgen nicht dem Baupreisindex',
  beauftragt: 'beauftragt oder abgerechnet: Preis steht fest',
  preisstand_fehlt: 'Preisstand fehlt',
  termin_fehlt: 'Termin fehlt (Bauzeitenplan oder Baubeginn und Fertigstellung)',
  vor_preisstand: 'Ausführung liegt nicht nach dem Preisstand',
  reihe_fehlt: 'keine passende Indexreihe',
}));

const EINGEBAUT = 'Der Büro-Katalog hat für diese Gebäudeart noch keine amtliche Reihe – gerechnet mit der mitgelieferten (AVA › Mengenregeln › Katalog-Update).';
const OHNE_SZENARIEN = 'Die Indexreihe hat keine Szenarien – gerechnet nur mit ihren eigenen Punkten.';
/** Hints of the context and of the result (i18n keys). */
export const PS_HINWEISE = Object.freeze({
  eingebaut: EINGEBAUT, ohneSzenarien: OHNE_SZENARIEN,
  geklemmt: 'Preisstand oder Ausführung liegt außerhalb der Indexreihe – dort gilt der Randwert.',
});

/** Price kinds that are fixed by contract or bill (preisschichten.js ARTEN). */
const FESTE_ARTEN = new Set(['vertrag', 'nachtrag', 'schlussrechnung']);
/** Tolerance when a unit price is matched with a layer, euros. */
const PREIS_TOLERANZ = 0.005;
const TAG_MS = 24 * 3600 * 1000;

const arr = (/** @type {any} */ v) => (Array.isArray(v) ? v : []);
const norm = (/** @type {unknown} */ s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');

/**
 * The month of a price level in any of the stored notations: "2026-08", "2026-08-23", ISO time stamp, "08/2026", "23.08.2026".
 * @param {unknown} wert
 * @returns {string|null} "YYYY-MM"; null when not readable (free text counts as missing)
 */
export function periodeAus(wert) {
  const s = String(wert ?? '').trim();
  const m = /^(\d{4})-(\d{1,2})(?:-\d{1,2}(?:T.*)?)?$/.exec(s);
  const d = m ? null : /^(?:\d{1,2}\.)?(\d{1,2})[./](\d{4})$/.exec(s);
  const jahr = Number(m ? m[1] : d?.[2]), monat = Number(m ? m[2] : d?.[1]);
  if (!(jahr >= 1950 && jahr <= 2200 && monat >= 1 && monat <= 12)) return null;
  return `${jahr}-${String(monat).padStart(2, '0')}`;
}

/** ISO date or time stamp → UTC day number, null when not readable. @param {unknown} wert */
function tagAus(wert) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(wert ?? ''));
  const ms = m ? Date.parse(`${m[1]}T00:00:00Z`) : NaN;
  return Number.isFinite(ms) ? ms / TAG_MS : null;
}
const isoTag = (/** @type {number} */ tag) => new Date(Math.round(tag) * TAG_MS).toISOString().slice(0, 10);
const monatVon = (/** @type {number} */ tag) => new Date(tag * TAG_MS).toISOString().slice(0, 7);

/**
 * The price level of a position: 1. the layer named by preis_schicht_id, 2. the active layer when its price equals the unit price,
 * 3. the project's price level, 4. none.
 * @param {any} position LVPosition {preis_schicht_id, preis_art, unit_price}
 * @param {{schichten?: any[], projekt?: any, reihen?: any, rangfolge?: any[]}} e
 *   schichten = price layers of THIS position; reihen = index series by id; rangfolge = catalogue rows PreisRangfolge
 * @returns {Preisstand} art = price kind of the layer (also when its price level is not readable)
 */
export function preisstandFuer(position, { schichten = [], projekt = null, reihen = null, rangfolge: rangKatalog = [] }) {
  let s = position?.preis_schicht_id != null ? arr(schichten).find((x) => x?.id === position.preis_schicht_id) : null;
  if (!s && arr(schichten).length) {
    const a = aktiveSchicht(schichten, reihen, rangfolge(rangKatalog));
    if (a.schicht && a.ep != null && Math.abs(Number(a.ep) - Number(position?.unit_price)) <= PREIS_TOLERANZ + 1e-9) s = a.schicht;
  }
  const art = s?.art ?? position?.preis_art ?? null;
  const ausSchicht = s ? periodeAus(s.art === 'index' ? s.basis?.bis : s.stand) : null;
  if (ausSchicht) return { periode: ausSchicht, quelle: 'schicht', art };
  const ausProjekt = periodeAus(projekt?.preissteigerung?.preisstand);
  return { periode: ausProjekt, quelle: ausProjekt ? 'projekt' : null, art };
}

/**
 * Start and end of a task in UTC days: actual dates before planned ones; a task that started after its planned end keeps its planned
 * duration.
 * @param {any} v ScheduleTask @returns {{von: number, bis: number}|null}
 */
function zeitraum(v) {
  const planVon = tagAus(v?.start_date), planBis = tagAus(v?.end_date), istVon = tagAus(v?.ist_beginn), istBis = tagAus(v?.ist_ende);
  const von = istVon ?? planVon;
  let bis = istBis ?? planBis;
  if (von === null || bis === null) return null;
  if (bis < von && istBis === null && planVon !== null && planBis !== null && planBis >= planVon) bis = von + (planBis - planVon);
  return bis < von ? null : { von, bis };
}

/** Tasks with valid dates, without summary tasks (their planner_gliederung starts another one of the same file). @param {any[]} vorgaenge */
function auswertbar(vorgaenge) {
  const alle = arr(vorgaenge);
  const oberpunkte = new Set();
  for (const v of alle) {
    const teile = String(v?.planner_gliederung ?? '').split('.').filter(Boolean);
    for (let i = 1; i < teile.length; i += 1) oberpunkte.add(`${v?.planner_datei ?? ''}|${teile.slice(0, i).join('.')}`);
  }
  return alle.flatMap((v) => {
    if (v?.planner_gliederung && oberpunkte.has(`${v.planner_datei ?? ''}|${String(v.planner_gliederung).split('.').filter(Boolean).join('.')}`)) return [];
    const z = zeitraum(v);
    return z ? [{ ...z, vorgang: v }] : [];
  });
}

/**
 * STLB trades named by a position's trade text: a leading three-digit number or the full catalogue name inside the text. No guessing:
 * "Rohbau" names none.
 * @param {string} gewerk normalised text @returns {string[]} LB numbers
 */
function lbAus(gewerk) {
  const nr = /^(?:lb\s*)?(\d{3})(?!\d)/.exec(gewerk)?.[1];
  if (nr) return [nr];
  return STLB_LB.filter((g) => gewerk.includes(norm(g.name))).map((g) => g.lb);
}

/** Middle of several periods weighted by duration (at least one day each), on the month. @param {Array<{von: number, bis: number}>} liste */
function mitte(liste) {
  let summe = 0, gewicht = 0;
  for (const z of liste) {
    const dauer = Math.max(1, z.bis - z.von);
    summe += dauer * ((z.von + z.bis) / 2); gewicht += dauer;
  }
  return { periode: monatVon(summe / gewicht), von: isoTag(Math.min(...liste.map((z) => z.von))), bis: isoTag(Math.max(...liste.map((z) => z.bis))) };
}

/**
 * When a position is carried out.
 * @param {any} position LVPosition {id, trade}
 * @param {{vorgaenge?: any[], projekt?: any}} e ScheduleTask rows of the project; Project {start_date, completion_date}
 * @returns {Ausfuehrung} von/bis ISO dates; vorgaenge = number of tasks used
 */
export function ausfuehrungFuer(position, { vorgaenge = [], projekt = null }) {
  return ausfuehrungAus(position, auswertbar(vorgaenge), projekt);
}

/** @param {any} position @param {ReturnType<typeof auswertbar>} termine @param {any} projekt @returns {Ausfuehrung} */
function ausfuehrungAus(position, termine, projekt) {
  const genannt = position?.id == null ? [] : termine.filter((z) => arr(z.vorgang.lv_position_ids).includes(position.id));
  if (genannt.length) return { ...mitte(genannt), quelle: 'position', vorgaenge: genannt.length };
  const gewerk = norm(position?.trade);
  if (gewerk) {
    const lbs = lbAus(gewerk);
    const gleich = termine.filter((z) => norm(z.vorgang.trade) === gewerk || (z.vorgang.gewerk_lb && lbs.includes(String(z.vorgang.gewerk_lb))));
    if (gleich.length) return { ...mitte(gleich), quelle: 'gewerk', vorgaenge: gleich.length };
  }
  const von = tagAus(projekt?.start_date), bis = tagAus(projekt?.completion_date);
  if (von !== null && bis !== null && bis >= von) return { ...mitte([{ von, bis }]), quelle: 'projekt', vorgaenge: 0 };
  return { periode: null, von: null, bis: null, quelle: null, vorgaenge: 0 };
}

const EINS = Object.freeze({ niedrig: 1, mittel: 1, hoch: 1 });

/**
 * Everything the escalation of a project needs, once: the series, the scenario, the hints, and fuer(position).
 * @param {{projekt: any, kataloge?: Record<string, any[]>|null, vorgaenge?: any[], schichten?: any[], ausschreibungen?: any[]}} e
 *   schichten = all PreisSchicht rows of the project; ausschreibungen = Tender rows (awarded ones fix the price of their positions)
 * @returns {PreissteigerungKontext}
 */
export function preissteigerungKontext({ projekt, kataloge = null, vorgaenge = [], schichten = [], ausschreibungen = [] }) {
  const einstellung = projekt?.preissteigerung && typeof projekt.preissteigerung === 'object' ? projekt.preissteigerung : {};
  const { art, hinweise } = indexArtFuer(projekt);
  const { reihe, eingebaut } = reiheFuer(kataloge, art, projekt?.id ?? null);
  const jeSzenario = SZENARIEN.map((s) => /** @type {const} */ ([s, reiheMitSzenario(reihe, s)]));
  const termine = auswertbar(vorgaenge);
  /** @type {Map<any, any[]>} */
  const schichtenVon = new Map();
  for (const s of arr(schichten)) schichtenVon.set(s?.position_id, [...(schichtenVon.get(s?.position_id) || []), s]);
  const vergeben = new Set(arr(ausschreibungen).filter((a) => a?.status === 'awarded' && a.awarded_bid_id).flatMap((a) => arr(a.position_ids)));
  const reihenNachId = Object.fromEntries(arr(kataloge?.Preisindexreihe).map((r) => [r.id ?? r.reihe, reiheMitSzenario(r, szenarioVon(einstellung.szenario))]));

  /** @param {any} p @returns {PositionsSteigerung} */
  const rechne = (p) => {
    const preisstand = preisstandFuer(p, { schichten: schichtenVon.get(p?.id) || [], projekt, reihen: reihenNachId, rangfolge: kataloge?.PreisRangfolge || [] });
    const ausfuehrung = ausfuehrungAus(p, termine, projekt);
    const ohne = (/** @type {Grund} */ grund) => ({ faktor: { ...EINS }, preisstand, ausfuehrung, grund, geklemmt: false });
    if (/^[17]/.test(String(p?.din276 ?? '').trim())) return ohne('kg_ausgenommen');
    if (FESTE_ARTEN.has(String(preisstand.art)) || p?.im_vertrag_enthalten === true || (p?.id != null && vergeben.has(p.id))) return ohne('beauftragt');
    if (!preisstand.periode) return ohne('preisstand_fehlt');
    if (!ausfuehrung.periode) return ohne('termin_fehlt');
    if (ausfuehrung.periode <= preisstand.periode) return ohne('vor_preisstand');
    const faktor = /** @type {Record<Szenario, number>} */ ({ ...EINS });
    let geklemmt = false;
    for (const [s, r] of jeSzenario) {
      const f = indexFaktor(r, preisstand.periode, ausfuehrung.periode);
      if (f.faktor === null) return ohne('reihe_fehlt');
      faktor[s] = f.faktor;
      geklemmt = geklemmt || f.warnungen.some((w) => w.includes('geklemmt'));
    }
    return { faktor, preisstand, ausfuehrung, grund: null, geklemmt };
  };
  /** @type {WeakMap<object, PositionsSteigerung>} */
  const merker = new WeakMap();
  return {
    aktiv: einstellung.aktiv === true, szenario: szenarioVon(einstellung.szenario), reihe, eingebaut,
    hinweise: [...hinweise, ...(eingebaut ? [EINGEBAUT] : []), ...(arr(reihe?.szenarien).length ? [] : [OHNE_SZENARIEN])],
    fuer: (position) => {
      if (!position || typeof position !== 'object') return rechne(position);
      const da = merker.get(position);
      if (da) return da;
      const neu = rechne(position);
      merker.set(position, neu);
      return neu;
    },
  };
}
