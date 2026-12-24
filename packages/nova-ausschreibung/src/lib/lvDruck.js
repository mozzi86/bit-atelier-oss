// lvDruck.js — readable print of the cost estimate DIN 276 with the LV grouped by trade, for the clients. The numbers
// come from the project's LV and its rates through kostenschaetzungAusLv(), so print and cost card show the same figures.
// Internal notes of a position (note / din276_hinweis / sources) are never printed; positions with quantity 0 are listed (they
// stand for "later", e.g. battery or wallbox) and are named in a note under the table.
//
// 23.12.2026: price escalation until execution as a row of its own, or the note that it is not included. Amounts with cents, so prices
// below one euro stay readable and the totals add up; a missing unit price is "offen", not 0 €; contingency items are listed and marked, with
// a sum of their own; values changed by the current design name the stored one.
//
// In:  project, LVPosition records (as designed: ketteRechnen().entwurf), KostenZuschlaege, escalation context (ketteRechnen().preissteigerung).
//      Out: lvDruckHtml() → complete HTML document (druckSeite.js), nachGewerk(), mengenHinweis(). Pure.

import { esc, eurCent, zahlText, druckDokument } from '@core/lib/druck/druckSeite';
import { istBedarfsposition, ohnePreis, positionNetto, zahl } from '@core/lib/lvWerte';
import { kostenschaetzungAusLv } from './kostenschaetzungLv.js';
import { steigerungAusgewiesen, steigerungHinweisHtml, steigerungText } from './kette.js';

/** Cost groups DIN 276:2018-12, first level, as printed. */
const KG = /** @type {Record<string, string>} */ ({
  100: 'Grundstück', 200: 'Vorbereitende Maßnahmen', 300: 'Bauwerk – Baukonstruktionen', 400: 'Bauwerk – Technische Anlagen',
  500: 'Außenanlagen und Freiflächen', 600: 'Ausstattung und Kunstwerke', 700: 'Baunebenkosten (im LV)', ohne: 'ohne Kostengruppe',
});
const prozent = (/** @type {number} */ s) => `${(s * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;
const eur = eurCent;

/**
 * What the total does not contain: positions without a unit price and contingency items ("" = nothing).
 * @param {{ohne_preis: number, bedarf: {anzahl: number, netto: number}}} k
 * @param {(s: string) => string} [t] translator (default: German)
 * @returns {string}
 */
export const mengenHinweis = (k, t = (s) => s) => [
  k.ohne_preis === 1 ? t('1 Position hat noch keinen Einheitspreis und fehlt in der Summe.') : k.ohne_preis ? t('{n} Positionen haben noch keinen Einheitspreis und fehlen in der Summe.') : '',
  k.bedarf.anzahl === 1 ? t('1 Bedarfsposition ({b} netto) ist nicht in der Summe.') : k.bedarf.anzahl ? t('{n} Bedarfspositionen ({b} netto) sind nicht in der Summe.') : '',
].map((s, i) => s.replace('{n}', String(i ? k.bedarf.anzahl : k.ohne_preis)).replace('{b}', eurCent(k.bedarf.netto))).filter(Boolean).join(' ');

/**
 * The positions grouped by trade, in LV order (OZ), with net subtotals (without contingency items).
 * @param {any[]} positionen
 * @returns {Array<{gewerk: string, netto: number, positionen: any[]}>}
 */
export function nachGewerk(positionen) {
  /** @type {Map<string, {gewerk: string, netto: number, positionen: any[]}>} */
  const m = new Map();
  const sortiert = [...(positionen || [])].sort((a, b) => String(a.oz ?? '').localeCompare(String(b.oz ?? ''), 'de', { numeric: true }));
  for (const p of sortiert) {
    const g = String(p.trade || '').trim() || 'ohne Gewerk';
    const e = m.get(g) || { gewerk: g, netto: 0, positionen: [] };
    if (!istBedarfsposition(p)) e.netto += positionNetto(p);
    e.positionen.push(p);
    m.set(g, e);
  }
  return [...m.values()];
}

/**
 * The printable cost estimate + LV.
 * @param {{projekt: any, positionen: any[], zuschlaege: import('./kostenschaetzungLv.js').KostenZuschlaege, stand?: string,
 *   preissteigerung?: import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null, geaendert?: Map<any, any>, hinweis?: string}} e
 *   stand = date text for the header (default: today); geaendert = changed copy → stored position (ketteRechnen().entwurf.geaendert);
 *   hinweis = changes of the design that could not be applied (ozHinweis())
 * @returns {string} complete HTML document
 */
export function lvDruckHtml({ projekt, positionen, zuschlaege, stand, preissteigerung = null, geaendert = new Map(), hinweis = '' }) {
  const k = kostenschaetzungAusLv({ positionen, zuschlaege, preissteigerung });
  const ps = k.preissteigerung;
  const datum = stand || new Date().toLocaleDateString('de-DE');
  const name = projekt?.name || '[Projekt]';
  const h = [];
  h.push(`<h1>Kostenschätzung nach DIN 276 mit Leistungsverzeichnis</h1><div class="meta">${esc(name)}<br>Stand ${esc(datum)}</div>`);

  h.push('<h2>1  Übersicht nach Kostengruppen</h2><table><thead><tr><th>KG</th><th>Bezeichnung</th><th class="r">Betrag netto</th></tr></thead><tbody>');
  for (const z of k.je_kg) h.push(`<tr><td>${esc(z.kg)}</td><td>${esc(KG[z.kg] || z.kg)}</td><td class="r">${eur(z.netto)}</td></tr>`);
  h.push(`<tr><td>—</td><td>Reserve für Unvorhergesehenes (${prozent(k.reserve.satz)} auf KG 300 + 400${k.reserve.ohne_kg.length ? ` ohne KG ${esc(k.reserve.ohne_kg.join(', '))}` : ''})</td><td class="r">${eur(k.reserve.netto)}</td></tr>`);
  h.push(`<tr><td>739</td><td>Generalunternehmer-Zuschlag (${prozent(k.gu.satz)} auf KG 300 + 400)</td><td class="r">${eur(k.gu.netto)}</td></tr>`);
  if (k.kg700_weitere_netto) h.push(`<tr><td>700</td><td>weitere Baunebenkosten (Planer, Gutachten, Gebühren)</td><td class="r">${eur(k.kg700_weitere_netto)}</td></tr>`);
  if (steigerungAusgewiesen(ps)) {
    h.push(`<tr><td>—</td><td>Preissteigerung bis Ausführung (${esc(steigerungText(ps))}; niedrig ${eur(ps.je.niedrig.netto)} bis hoch ${eur(ps.je.hoch.netto)})</td><td class="r">${eur(ps.je[ps.szenario].netto)}</td></tr>`);
  }
  h.push(`<tr class="sum"><td></td><td>Gesamtkosten netto</td><td class="r">${eur(k.gesamt.netto)}</td></tr>`);
  h.push(`<tr><td></td><td>Umsatzsteuer je Position${k.ohne_ust_netto ? ` (davon ${eur(k.ohne_ust_netto)} netto ohne USt)` : ''}</td><td class="r">${eur(k.gesamt.ust)}</td></tr>`);
  h.push(`<tr class="sum"><td></td><td>Gesamtkosten brutto</td><td class="r">${eur(k.gesamt.brutto)}</td></tr>`);
  if (steigerungAusgewiesen(ps)) h.push(`<tr><td></td><td>Spanne brutto, Preissteigerung niedrig bis hoch</td><td class="r">${eur(k.gesamt.spanne.niedrig)} – ${eur(k.gesamt.spanne.hoch)}</td></tr>`);
  h.push('</tbody></table>', steigerungHinweisHtml(ps));
  const offen = mengenHinweis(k);
  if (offen) h.push(`<p class="hinweis">${esc(offen)}</p>`);
  if (hinweis) h.push(`<p class="hinweis"><span class="schlecht">Änderungen am Entwurf nicht vollständig gerechnet: ${esc(hinweis)}.</span></p>`);
  h.push('<p class="hinweis">Genauigkeit einer Kostenschätzung ± 20–30 %; Preise ohne Angebote. Die Umsatzsteuer gilt je Position mit ihrem Satz; Reserve und Zuschläge mit dem Regelsatz.</p>');

  h.push('<h2>2  Leistungsverzeichnis nach Gewerken (netto)</h2><table><thead><tr><th>OZ</th><th>Leistung</th><th class="r">Menge</th><th>Einh.</th><th class="r">EP</th><th class="r">GP</th></tr></thead><tbody>');
  const spaeter = [];
  for (const g of nachGewerk(positionen)) {
    h.push(`<tr class="gew"><td colspan="5">${esc(g.gewerk)}</td><td class="r">${eur(g.netto)}</td></tr>`);
    for (const p of g.positionen) {
      const menge = zahl(p.quantity), ep = zahl(p.unit_price), bedarf = istBedarfsposition(p), offenerPreis = ohnePreis(p), lv = geaendert.get(p);
      if (menge === 0) spaeter.push(p.short_text || p.title || p.oz);
      const lvMenge = lv && zahl(lv.quantity) !== menge ? `<br><span class="hinweis">LV: ${zahlText(zahl(lv.quantity) ?? 0)}${p.unit ? ` ${esc(p.unit)}` : ''}</span>` : '';
      const lvEp = lv && zahl(lv.unit_price) !== ep ? `<br><span class="hinweis">LV: ${eur(zahl(lv.unit_price)) || 'offen'}</span>` : '';
      h.push(`<tr><td class="oz">${esc(p.oz)}</td><td>${esc(p.short_text || p.title || '')}${bedarf ? '<br><span class="hinweis">Bedarfsposition, nicht in der Summe</span>' : ''}</td>`
        + `<td class="r">${zahlText(menge ?? 0)}${lvMenge}</td><td>${esc(p.unit)}</td><td class="r">${ep === null ? 'offen' : eur(ep)}${lvEp}</td>`
        + `<td class="r">${offenerPreis ? 'offen' : bedarf ? `(${eur(positionNetto(p))})` : eur(positionNetto(p))}</td></tr>`);
    }
  }
  h.push(`<tr class="sum"><td></td><td>Summe Leistungsverzeichnis netto</td><td></td><td></td><td></td><td class="r">${eur(k.lv_netto)}</td></tr>`);
  if (k.bedarf.anzahl) h.push(`<tr><td></td><td>Bedarfspositionen, nicht in der Summe</td><td></td><td></td><td></td><td class="r">(${eur(k.bedarf.netto)})</td></tr>`);
  h.push('</tbody></table>');
  if (geaendert.size) h.push(`<p class="hinweis">${geaendert.size === 1 ? 'Eine Position weicht' : `${geaendert.size} Positionen weichen`} im aktuellen Entwurf vom gespeicherten LV ab; der Wert des LV steht darunter („LV: …“).</p>`);
  if (spaeter.length) h.push(`<p class="hinweis">Positionen mit Menge 0 sind für später vorgesehen und in der Summe nicht enthalten: ${esc(spaeter.join(', '))}.</p>`);
  return druckDokument({ titel: `Kostenschätzung und LV – ${name}`, inhalt: h.join('\n') });
}
