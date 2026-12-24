// kette.js — the ONE calculation of the document chain (plan 23.12.2026, part A): from the stored records of a project to the rates,
// the savings plan, the price escalation, the cost estimate and the savings packages. The cost control cards, the prints, the script
// scripts/dokumentkette.mjs and the harness tool all call ketteRechnen(), so they cannot show different totals.
//
// 23.12.2026 (part B3): the changes of the current design (Project.sparpakete.basis) are applied once, here. Estimate, BoQ print, sheets
// and packages all start from `entwurf.positionen`; before, only the packages knew them, and the estimate showed another total.
//
// In:  KettenDaten: records as the API returns them (nothing is loaded here). A card with an unsaved form passes the project with the
//      draft in it. Out: ketteRechnen(), preissteigerungJeGewerk() and the texts of the
//      escalation line used by cards and prints (steigerungText(), steigerungOhne(), szenarioHerkunft(), steigerungHinweisHtml()). Euros, rates as fractions. Pure — no React, no API.

import { esc, eur } from '@core/lib/druck/druckSeite';
import { GRUND, preissteigerungKontext } from '@core/lib/rules/preissteigerung';
import { INDEX_ARTEN } from '@core/lib/baupreisindex';
import { istBedarfsposition, positionNetto } from '@core/lib/lvWerte';
import { kostenschaetzungAusLv, zuschlaegeAusProjekt } from './kostenschaetzungLv.js';
import { aenderungenAnwenden, mitOriginalen, sparpaketeRechnen, sparplanAusProjekt } from './sparpakete.js';

/**
 * @typedef {object} KettenDaten
 * @property {any} projekt Project record
 * @property {any[]} positionen LVPosition
 * @property {any[]} [staende] KostenStand (read by the cost page only)
 * @property {any[]} [vorgaenge] ScheduleTask of the project
 * @property {any[]} [schichten] PreisSchicht of the project
 * @property {any[]} [ausschreibungen] Tender of the project
 * @property {Record<string, any[]>|null} [kataloge] office catalogues (/api/catalogs)
 */

/**
 * @typedef {object} Entwurf the BoQ as designed: the stored positions with the changes of the savings plan's basis
 * @property {any[]} positionen changed positions are copies
 * @property {Map<any, any>} geaendert changed copy → stored position
 * @property {string[]} fehlende_oz @property {string[]} mehrdeutige_oz changes of the basis that found no or several positions
 * @property {number} differenz_brutto total of the design − total of the stored BoQ, euros gross
 */

/**
 * @param {KettenDaten} daten
 * @returns {{entwurf: Entwurf, zuschlaege: import('./kostenschaetzungLv.js').KostenZuschlaege, plan: import('./sparpakete.js').Sparplan,
 *   preissteigerung: import('@core/lib/rules/preissteigerung').PreissteigerungKontext,
 *   schaetzung: import('./kostenschaetzungLv.js').KostenschaetzungLv, pakete: ReturnType<typeof sparpaketeRechnen>}}
 */
export function ketteRechnen({ projekt, positionen, vorgaenge = [], schichten = [], ausschreibungen = [], kataloge = null }) {
  const zuschlaege = zuschlaegeAusProjekt(projekt);
  const plan = sparplanAusProjekt(projekt);
  const roh = preissteigerungKontext({ projekt, kataloge, vorgaenge, schichten, ausschreibungen });
  const e = aenderungenAnwenden(positionen || [], plan.basis);
  const preissteigerung = mitOriginalen(roh, e.geaendert);
  const schaetzung = kostenschaetzungAusLv({ positionen: e.positionen, zuschlaege, preissteigerung });
  const lvBrutto = e.geaendert.size ? kostenschaetzungAusLv({ positionen: positionen || [], zuschlaege, preissteigerung: roh }).gesamt.brutto : schaetzung.gesamt.brutto;
  const pakete = sparpaketeRechnen({ positionen: e.positionen, zuschlaege, plan: { ...plan, basis: [] }, preissteigerung });
  return {
    entwurf: { ...e, differenz_brutto: Math.round((schaetzung.gesamt.brutto - lvBrutto) * 100) / 100 },
    zuschlaege, plan, preissteigerung, schaetzung,
    pakete: { ...pakete, basis: { ...pakete.basis, fehlende_oz: e.fehlende_oz, mehrdeutige_oz: e.mehrdeutige_oz } },
  };
}

/**
 * @typedef {object} GewerkSteigerung
 * @property {string} gewerk trade text, "" = none
 * @property {number} netto euros at the price level
 * @property {number} anzahl positions with an amount
 * @property {string|null} von first start, ISO date @property {string|null} bis last end, ISO date
 * @property {Array<'position'|'gewerk'|'projekt'>} quellen where the dates come from
 * @property {string[]} preisstaende months "YYYY-MM"
 * @property {{niedrig: number, mittel: number, hoch: number}} faktor escalated amount / amount at the price level
 * @property {Array<import('@core/lib/rules/preissteigerung').Grund>} gruende reasons of positions that are not escalated
 */

/**
 * Dates, source and factor per trade, for the card and the script.
 * @param {{positionen: any[], preissteigerung: import('@core/lib/rules/preissteigerung').PreissteigerungKontext}} e
 * @returns {GewerkSteigerung[]} in the order of the BoQ; positions without an amount are left out
 */
export function preissteigerungJeGewerk({ positionen, preissteigerung }) {
  /** @type {Map<string, any>} */
  const m = new Map();
  for (const p of positionen || []) {
    const n = positionNetto(p);
    if (n === 0 || istBedarfsposition(p)) continue;
    const gewerk = String(p?.trade ?? '').trim();
    const f = preissteigerung.fuer(p);
    const z = m.get(gewerk) || { gewerk, netto: 0, anzahl: 0, von: null, bis: null, quellen: new Set(), preisstaende: new Set(), summe: { niedrig: 0, mittel: 0, hoch: 0 }, gruende: new Set() };
    z.netto += n; z.anzahl += 1;
    const { von, bis, quelle } = f.ausfuehrung;
    if (von && (!z.von || von < z.von)) z.von = von;
    if (bis && (!z.bis || bis > z.bis)) z.bis = bis;
    if (quelle) z.quellen.add(quelle);
    if (f.preisstand.periode) z.preisstaende.add(f.preisstand.periode);
    if (f.grund) z.gruende.add(f.grund);
    z.summe.niedrig += n * f.faktor.niedrig; z.summe.mittel += n * f.faktor.mittel; z.summe.hoch += n * f.faktor.hoch;
    m.set(gewerk, z);
  }
  return [...m.values()].map(({ summe, quellen, preisstaende, gruende, ...z }) => ({
    ...z, netto: Math.round(z.netto * 100) / 100, quellen: [...quellen], preisstaende: [...preisstaende].sort(), gruende: [...gruende],
    faktor: { niedrig: summe.niedrig / z.netto, mittel: summe.mittel / z.netto, hoch: summe.hoch / z.netto },
  }));
}

/** "2026-08" or "2026-08-23" → "08/2026". @param {string|null|undefined} p */
export const monatText = (p) => (p ? `${p.slice(5, 7)}/${p.slice(0, 4)}` : '—');
/** "08/2026" or "06/2027–09/2028". @param {{von: string|null, bis: string|null}} s */
export const spanneText = ({ von, bis }) => (monatText(von) === monatText(bis) ? monatText(von) : `${monatText(von)}–${monatText(bis)}`);

/**
 * Price level, execution period, series and scenario of the escalation line, e.g.
 * "Preisstand 08/2026 → Ausführung 06/2027–09/2028, Wohngebäude, mittel".
 * @param {import('./kostenschaetzungLv.js').Preissteigerung} ps
 * @param {(s: string) => string} [t] translator (default: German)
 */
export function steigerungText(ps, t = (s) => s) {
  const reihe = /** @type {Record<string, string>} */ (INDEX_ARTEN)[ps.reihe?.index_art] || ps.reihe?.reihe || '—';
  return `${t('Preisstand')} ${spanneText(ps.preisstand)} → ${t('Ausführung')} ${spanneText(ps.ausfuehrung)}, ${t(reihe)}, ${t(ps.szenario)}`;
}

/**
 * Is there an escalation line with an amount? (counted in and at least one position escalated)
 * @param {import('./kostenschaetzungLv.js').Preissteigerung|null|undefined} ps
 * @returns {ps is import('./kostenschaetzungLv.js').Preissteigerung}
 */
export const steigerungAusgewiesen = (ps) => Boolean(ps?.aktiv && ps.fortgeschrieben > 0);

/**
 * The positions that keep their price, one text per reason: "Termin fehlt …: 2 Positionen, 120.000 € netto".
 * @param {import('./kostenschaetzungLv.js').Preissteigerung} ps
 * @param {(s: string) => string} [t]
 * @returns {string[]}
 */
export const steigerungOhne = (ps, t = (s) => s) => ps.nicht.map((z) => `${t(GRUND[z.grund])}: ${z.anzahl} ${t(z.anzahl === 1 ? 'Position' : 'Positionen')}, ${eur(z.netto)} ${t('netto')}`);

/**
 * Where the rates of the chosen scenario come from, up to the last execution year ("[ASSUMED]" is written "Annahme:").
 * @param {import('./kostenschaetzungLv.js').Preissteigerung} ps
 * @returns {string} "" when the series has no scenarios
 */
export function szenarioHerkunft(ps) {
  const raten = (ps.reihe?.szenarien || []).find((/** @type {any} */ s) => s.key === ps.szenario)?.raten || [];
  const jahr = Number(String(ps.ausfuehrung.bis || '').slice(0, 4)) || Infinity;
  // the interpolation reaches into the following year's point
  return raten.filter((/** @type {any} */ r, /** @type {number} */ i) => i === 0 || r.ab_jahr <= jahr + 1)
    .map((/** @type {any} */ r) => `ab ${r.ab_jahr} ${(r.satz * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} % je Jahr (${String(r.herkunft || '').replace('[ASSUMED] ', 'Annahme: ')})`).join('; ');
}

/**
 * The note under a printed cost table: what the escalation is based on, or that it is not included.
 * @param {import('./kostenschaetzungLv.js').Preissteigerung|null} ps null = no context given (nothing is printed)
 * @returns {string} HTML paragraph(s), German
 */
export function steigerungHinweisHtml(ps) {
  if (!ps) return '';
  if (!ps.aktiv) return '<p class="hinweis">Preissteigerung bis zur Ausführung nicht enthalten.</p>';
  const ohne = ps.nicht.length ? `<p class="hinweis">Ohne Preissteigerung gerechnet – ${esc(steigerungOhne(ps).join('; '))}.</p>` : '';
  if (!steigerungAusgewiesen(ps)) return `<p class="hinweis">Preissteigerung bis zur Ausführung nicht enthalten.</p>${ohne}`;
  const r = ps.reihe || {};
  const quelle = [r.quelle, r.basis, r.abruf ? `Abruf ${r.abruf.split('-').reverse().join('.')}` : '', r.lizenz].filter(Boolean).join(', ');
  const herkunft = szenarioHerkunft(ps);
  return `<p class="hinweis">Preissteigerung: je Position vom Preisstand bis zur Ausführung ihres Gewerks, einschließlich des Anteils an Reserve und GU-Zuschlag. `
    + `Prognose, keine Zusage.${herkunft ? ` Szenario ${esc(ps.szenario)}: ${esc(herkunft)}.` : ''} Quelle der Indexreihe: ${esc(quelle)}.${ps.hinweise.length ? ` ${esc(ps.hinweise.join(' '))}` : ''}</p>${ohne}`;
}
