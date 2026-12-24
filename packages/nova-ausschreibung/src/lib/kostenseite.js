// kostenseite.js — the clients' cost page of a project: cost history (cost stages DIN 276), the building blocks of the savings
// plan with their gross effect, the packages against the budget ceiling, and the sheets (isometric drawings with dimensions and
// price).
//
// A building block may carry a sheet: baustein.blatt = {art: 'schrank'|'carport'|'zaun', titel?, ...parameters of isoSkizze.js
// in metres}. Its price is the gross amount of the LV position the block's first change names, as it stands in the design
// (so the sheet shows what the item costs now and what dropping or changing it saves).
//
// 23.12.2026: the design and the packages include the price escalation until execution once the project counts it in, with the price
// level, the range low to high and the source; a sheet names the price at the price level and the escalated one below it.
//
// 23.12.2026 (part B2/B3): a sheet prices the position as designed (basis changes included) at the VAT rate the estimate uses; changes that
// find no or several positions are named.
//
// In:  project, LVPosition (as designed, ketteRechnen().entwurf.positionen) and KostenStand records, rates, escalation context (ketteRechnen().preissteigerung). Out: blattFuerBaustein(), kostenseiteHtml() → HTML document. Pure.

import { esc, eur, druckDokument } from '@core/lib/druck/druckSeite';
import { schrankBlatt, carportBlatt, zaunBlatt, ofenBlatt } from '@core/lib/druck/isoSkizze';
import { ohnePreis, positionBrutto } from '@core/lib/lvWerte';
import { ozHinweis, positionSucher, sparplanAusProjekt, sparpaketeRechnen } from './sparpakete.js';
import { kostenstaendeZusammenstellen } from './kostenstaende.js';
import { monatText, spanneText, steigerungAusgewiesen, steigerungHinweisHtml, steigerungText } from './kette.js';
import { mengenHinweis } from './lvDruck.js';

/**
 * The sheet of a building block, or null when it has none or names an unknown kind.
 * @param {any} rohBaustein the block as stored (with .blatt)
 * @param {any[]} positionen LVPosition records (for the price)
 * @param {number} ustStandard VAT fraction when the position has none
 * @param {import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null} [preissteigerung] adds the escalated price when counted in
 * @returns {string|null} SVG
 */
export function blattFuerBaustein(rohBaustein, positionen, ustStandard, preissteigerung = null) {
  const b = rohBaustein?.blatt;
  if (!b || typeof b !== 'object') return null;
  const { position: p } = positionSucher(positionen)(rohBaustein?.aenderungen?.[0]);
  const preis = p && !ohnePreis(p) ? positionBrutto(p, ustStandard) : null;
  const titel = String(b.titel || rohBaustein.titel || '');
  const zeilen = p ? [`LV ${p.oz}: ${p.short_text || p.title || ''}`, preis === null ? 'Preis offen' : 'Preis brutto im aktuellen Entwurf'] : [];
  const f = p && preissteigerung?.aktiv ? preissteigerung.fuer(p) : null;
  if (f && preis !== null && !f.grund) {
    zeilen.push(`Preisstand ${monatText(f.preisstand.periode)}; bis zur Ausführung ${monatText(f.ausfuehrung.periode)}: ${eur(preis * f.faktor[preissteigerung?.szenario || 'mittel'])} (Szenario ${preissteigerung?.szenario})`);
  }
  if (b.art === 'schrank') return schrankBlatt({ ...b, titel, preis, zeilen });
  if (b.art === 'carport') return carportBlatt({ ...b, titel, preis, zeilen });
  if (b.art === 'zaun') return zaunBlatt({ ...b, titel, preis, zeilen });
  if (b.art === 'ofen') return ofenBlatt({ ...b, titel, preis, zeilen });
  return null;
}

/**
 * The cost page.
 * @param {{projekt: any, positionen: any[], staende?: any[], zuschlaege: import('./kostenschaetzungLv.js').KostenZuschlaege, stand?: string,
 *   preissteigerung?: import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null}} e
 *   staende = KostenStand records; stand = date text (default today)
 * @returns {string} complete HTML document
 */
export function kostenseiteHtml({ projekt, positionen, staende = [], zuschlaege, stand, preissteigerung = null }) {
  const plan = sparplanAusProjekt(projekt);
  const r = sparpaketeRechnen({ positionen, zuschlaege, plan, preissteigerung });
  const ps = r.basis.preissteigerung, mitSteigerung = steigerungAusgewiesen(ps);
  const name = projekt?.name || '[Projekt]';
  const obergrenze = Number(projekt?.baukostenobergrenze);
  const zeilen = kostenstaendeZusammenstellen({ records: staende, obergrenze: Number.isFinite(obergrenze) && obergrenze > 0 ? obergrenze : null });
  const h = [`<h1>Kosten und Sparmöglichkeiten</h1><div class="meta">${esc(name)}<br>Stand ${esc(stand || new Date().toLocaleDateString('de-DE'))}</div>`];

  h.push('<h2>1  Kostenverlauf</h2><table><thead><tr><th>Stufe</th><th>Leistungsphase</th><th>Datum</th><th class="r">Betrag netto</th><th class="r">Änderung</th></tr></thead><tbody>');
  const mitWert = zeilen.filter((z) => z.betrag != null);
  for (const z of mitWert) {
    const d = z.deltaVorstufe;
    h.push(`<tr><td>${esc(z.label)}</td><td>${esc(z.lph)}</td><td>${esc(z.datum ? new Date(z.datum).toLocaleDateString('de-DE') : '')}</td>`
      + `<td class="r">${eur(z.betrag)}</td><td class="r">${d == null ? '' : `${d > 0 ? '+' : ''}${eur(d)}`}</td></tr>`);
  }
  if (!mitWert.length) h.push('<tr><td colspan="5">Noch keine Kostenstände erfasst.</td></tr>');
  if (mitSteigerung) {
    h.push(`<tr><td colspan="3">Entwurf aus dem LV zum Preisstand ${esc(spanneText(ps.preisstand))}, brutto</td><td class="r">${eur(r.basis.brutto_preisstand)}</td><td></td></tr>`);
    h.push(`<tr><td colspan="3">Preissteigerung bis Ausführung, brutto (${esc(steigerungText(ps))}; niedrig ${eur(ps.je.niedrig.brutto)} bis hoch ${eur(ps.je.hoch.brutto)})</td><td class="r">${eur(ps.je[ps.szenario].brutto)}</td><td></td></tr>`);
  }
  h.push(`<tr class="sum"><td colspan="3">Aktueller Entwurf (aus dem LV, brutto)</td><td class="r">${eur(r.basis.brutto)}</td><td></td></tr></tbody></table>`, steigerungHinweisHtml(ps));

  const offen = mengenHinweis(r.basis);
  if (offen) h.push(`<p class="hinweis">${esc(offen)}</p>`);
  const ozOffen = ozHinweis(r.basis);
  if (ozOffen) h.push(`<p class="hinweis"><span class="schlecht">Änderungen am Entwurf nicht vollständig gerechnet: ${esc(ozOffen)}.</span></p>`);

  if (plan.bausteine.length) {
    h.push('<h2>2  Bausteine</h2><table><thead><tr><th>Baustein</th><th>Was sich ändert</th><th class="r">Ersparnis brutto</th></tr></thead><tbody>');
    for (const b of r.bausteine) {
      const roh = plan.bausteine.find((x) => x.id === b.id);
      h.push(`<tr><td>${esc(b.titel)}</td><td>${esc(roh?.notiz || '')}${ozHinweis(b) ? ` <span class="schlecht">(${esc(ozHinweis(b))})</span>` : ''}</td>`
        + `<td class="r">${eur(b.ersparnis_brutto)}</td></tr>`);
    }
    h.push(`</tbody></table><p class="hinweis">Jeder Baustein einzeln gegen den aktuellen Entwurf gerechnet, mit Reserve, GU-Zuschlag${mitSteigerung ? ', Preissteigerung bis zur Ausführung' : ''} und Umsatzsteuer je Position.</p>`);
  }

  if (plan.pakete.length) {
    h.push(`<h2>3  Pakete${r.deckel_brutto ? ` gegen die Budgetgrenze ${eur(r.deckel_brutto)} brutto` : ''}</h2>`
      + '<table><thead><tr><th>Paket</th><th>Bausteine</th><th class="r">Kosten brutto</th>'
      + (mitSteigerung ? '<th class="r">niedrig bis hoch</th>' : '') + '<th class="r">Ersparnis</th><th class="r">zur Grenze</th></tr></thead><tbody>');
    const titelVon = new Map(plan.bausteine.map((b) => [b.id, b.titel]));
    for (const p of r.pakete) {
      const klasse = p.unter_deckel == null ? '' : p.unter_deckel ? 'gut' : 'schlecht';
      h.push(`<tr><td>${esc(p.titel)}</td><td>${esc(p.bausteine.map((id) => titelVon.get(id) || id).join(', '))}</td><td class="r">${eur(p.brutto)}</td>`
        + (mitSteigerung ? `<td class="r">${eur(p.spanne.niedrig)} – ${eur(p.spanne.hoch)}</td>` : '')
        + `<td class="r">${eur(p.ersparnis_brutto)}</td><td class="r ${klasse}">${p.zum_deckel == null ? '' : `${p.zum_deckel > 0 ? '+' : ''}${eur(p.zum_deckel)}`}</td></tr>`);
    }
    h.push('</tbody></table>');
  }

  const gueltig = new Set(plan.bausteine.map((b) => b.id));
  const roh = (Array.isArray(projekt?.sparpakete?.bausteine) ? projekt.sparpakete.bausteine : []).filter((/** @type {any} */ b) => gueltig.has(String(b?.id ?? '').trim()));
  const blaetter = roh.map((/** @type {any} */ b) => blattFuerBaustein(b, positionen, zuschlaege.ust_satz, preissteigerung)).filter(Boolean);
  if (blaetter.length) {
    h.push('<h2>4  Blätter</h2>');
    for (const svg of blaetter) h.push(`<figure>${svg}</figure>`);
  }
  h.push('<p class="hinweis">Kostenschätzung: Genauigkeit ± 20–30 %, Preise ohne Angebote. Reserve und GU-Zuschlag sind Annahmen des Büros.</p>');
  return druckDokument({ titel: `Kosten und Sparmöglichkeiten – ${name}`, inhalt: h.join('\n') });
}
