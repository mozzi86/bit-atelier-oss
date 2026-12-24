// vorlagen.js — drafts of the approval paperwork filled from project data: the request for exemption from the development plan
// (§ 31 Abs. 2 BauGB) and the neighbours' consent sheet.
// Every project fact comes from the record; whatever is missing stays a [Platzhalter] and is highlighted, and both
// documents carry a "draft" box — nothing leaves the office unchecked.
//
// Data (additive, all optional):
//   Project.name, .address, .city, .client (Bauherr)
//   Project.genehmigung = {bundesland ('BY', 'BW', …), behoerde, gemeinde, flurnummer, gemarkung, bebauungsplan, verfasser}
//   Project.befreiungen = [{festsetzung, plan_wert, antrag_wert, begruendung: [string], skizze_parameter?: {art: 'schlepp'|'spitz',
//     kniestock, dachneigung, neigung, spannweite, breite} (m / °, drawn by gaubenSchnitt), skizze?: {svg} (ready-made, wins)}]
//   Project.vorgelegte_unterlagen = [string]   (neighbour sheet; default: site plan + drawings + exemption request)
//   Project.nachbar_erklaerung = string        (declaration above the signatures; default: consent including the exemptions)
// Reasons, declaration and document list may hold placeholders of the text library (textBausteine.js), filled here on print.
// The neighbour participation rule differs per Land; NACHBAR_NORM names it where known, else a placeholder.
//
// In:  project record (+ optional SVG sketches, e.g. gaubenSchnitt()). Out: befreiungsantragHtml(), nachbarbeteiligungHtml().
//      Pure; the browser prints the HTML to PDF.

import { esc, platzhalter, druckDokument } from './druckSeite.js';
import { gaubenSchnitt } from './isoSkizze.js';
import { platzhalterFuellen, zeilenAusFeld, GRUNDTEXTE } from './textBausteine.js';

/** Neighbour participation per Land (Landesbauordnung). [ASSUMED] article numbers as of 2026 — check the current version. */
export const NACHBAR_NORM = Object.freeze(/** @type {Record<string, string>} */ ({
  BY: 'Art. 66 BayBO', BW: '§ 55 LBO BW', NW: '§ 72 BauO NRW', HE: '§ 70 HBO', NI: '§ 68 NBauO', SN: '§ 70 SächsBO',
  BE: '§ 70 BauO Bln', HH: '§ 71 HBauO', RP: '§ 68 LBauO RP', TH: '§ 70 ThürBO', ST: '§ 69 BauO LSA', BB: '§ 70 BbgBO',
  SH: '§ 70 LBO SH', MV: '§ 70 LBauO M-V', SL: '§ 71 LBO SL', HB: '§ 70 BremLBO',
}));

/** Value or a placeholder text. @param {unknown} v @param {string} p */
const oder = (v, p) => (v == null || String(v).trim() === '' ? `[${p}]` : String(v));

/** @param {any} projekt */
function fakten(projekt) {
  const g = projekt?.genehmigung && typeof projekt.genehmigung === 'object' ? projekt.genehmigung : {};
  return {
    vorhaben: oder(projekt?.name, 'Bauvorhaben'),
    adresse: oder([projekt?.address, projekt?.city].filter(Boolean).join(', '), 'Anschrift Baugrundstück'),
    flur: `Fl.-Nr. ${oder(g.flurnummer, 'Flurnummer')}, Gemarkung ${oder(g.gemarkung, 'Gemarkung')}`,
    bauherr: oder(projekt?.client, 'Bauherr: Name, Anschrift'),
    verfasser: oder(g.verfasser, 'Entwurfsverfasser: Name, Anschrift, Listennummer'),
    behoerde: oder(g.behoerde, 'Untere Bauaufsichtsbehörde, Anschrift'),
    gemeinde: oder(g.gemeinde, 'Gemeinde'),
    bplan: oder(g.bebauungsplan, 'Bebauungsplan'),
    norm: NACHBAR_NORM[String(g.bundesland || '').toUpperCase()] || '[Vorschrift der Landesbauordnung zur Nachbarbeteiligung]',
  };
}

/** Non-empty lines of a list field, also when it was stored as one text. @param {unknown} v @returns {string[]} */
const gefuellt = (v) => zeilenAusFeld(v).filter((z) => z.trim());

/** @param {any} projekt @param {string} [datum] date text for [Datum]; without it the placeholder stays @returns {Array<{festsetzung: string, plan_wert: string, antrag_wert: string, begruendung: string[], skizze: string|null}>} */
function befreiungen(projekt, datum) {
  const l = Array.isArray(projekt?.befreiungen) ? projekt.befreiungen : [];
  return l.map((/** @type {any} */ b) => { const gruende = gefuellt(b?.begruendung); return {
    festsetzung: oder(b?.festsetzung, 'Festsetzung'), plan_wert: oder(b?.plan_wert, 'Wert laut Plan'), antrag_wert: oder(b?.antrag_wert, 'beantragter Wert'),
    begruendung: gruende.length ? gruende.map((z) => platzhalterFuellen(z, { projekt, befreiung: b, datum })) : ['[Begründung: Grundzüge der Planung nicht berührt, städtebaulich vertretbar, nachbarliche Interessen gewahrt]'],
    skizze: typeof b?.skizze?.svg === 'string' ? b.skizze.svg : skizzeAusParametern(b),
  }; });
}

/** Number from a form value; '' or not a number → default. @param {unknown} v @param {number} d */
const zahl = (v, d) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : d; };

/**
 * The dormer section of an exemption from its stored parameters (the card stores parameters, never SVG, in the record).
 * Defaults [ASSUMED]: house 9 m wide, roof 38°, knee wall 0,50 m, shed dormer 15° / gable dormer 42°, 2,5 m wide.
 * @param {any} b exemption record @returns {string|null} SVG
 */
function skizzeAusParametern(b) {
  const s = b?.skizze_parameter;
  if (!s?.art) return null;
  const spitz = s.art === 'spitz';
  return gaubenSchnitt({ titel: String(b.festsetzung || 'Skizze'), spannweite: zahl(s.spannweite, 9), kniestock: zahl(s.kniestock, 0.5),
    dachneigung: zahl(s.dachneigung, 38), gaube: { art: spitz ? 'spitz' : 'schlepp', neigung: zahl(s.neigung, spitz ? 42 : 15), breite: zahl(s.breite, 2.5) } });
}

/** Declaration when the project has none of its own. */
const ERKLAERUNG_STANDARD = /** @type {{text: string}} */ (GRUNDTEXTE.find((b) => b.schluessel === 'nb-mit-befreiung')).text;

const ENTWURF = (/** @type {string} */ t) => `<div class="kasten">${platzhalter(t)}</div>`;
const p = (/** @type {string} */ t) => `<p>${platzhalter(t)}</p>`;

/**
 * Request for exemption from the development plan (§ 31 Abs. 2 BauGB), one section per exemption with plan value, requested
 * value, reasons and an optional sketch.
 * @param {{projekt: any, datum?: string}} e datum = date text (default: placeholder)
 * @returns {string} complete HTML document
 */
export function befreiungsantragHtml({ projekt, datum }) {
  const f = fakten(projekt);
  const liste = befreiungen(projekt, datum);
  const h = [ENTWURF('ENTWURF, intern. Vor dem Einreichen die gelben Stellen klären und diesen Kasten löschen.')];
  h.push(p(f.verfasser), `<p>${platzhalter(f.behoerde)}<br>über die Gemeinde ${platzhalter(f.gemeinde)}</p>`, `<p style="text-align:right">${platzhalter(`[Ort], ${datum || '[Datum]'}`)}</p>`);
  h.push(`<h1>Antrag auf Befreiung nach § 31 Abs. 2 BauGB</h1><div class="meta">vom Bebauungsplan ${platzhalter(f.bplan)}</div>`);
  h.push('<h2>Bauvorhaben</h2>', p(f.vorhaben), p(`Baugrundstück: ${f.adresse}, ${f.flur}`), p(f.bauherr));
  if (!liste.length) h.push(p('[Keine Befreiung im Projekt erfasst – Project.befreiungen ergänzen]'));
  liste.forEach((b, i) => {
    h.push(`<h2>${i + 1}  Befreiung: ${platzhalter(b.festsetzung)}</h2>`);
    h.push(`<table><thead><tr><th>Festsetzung</th><th>laut Bebauungsplan</th><th>beantragt</th></tr></thead><tbody><tr><td>${platzhalter(b.festsetzung)}</td><td>${platzhalter(b.plan_wert)}</td><td>${platzhalter(b.antrag_wert)}</td></tr></tbody></table>`);
    h.push('<h3>Begründung</h3><ul>', ...b.begruendung.map((t) => `<li>${platzhalter(t)}</li>`), '</ul>');
    if (b.skizze) h.push(`<figure>${b.skizze}<figcaption>Skizze zu Befreiung ${i + 1}</figcaption></figure>`);
  });
  h.push('<h2>Anlagen</h2><ul><li>Lageplan</li><li>Bauzeichnungen</li><li>Unterschriften der Nachbarn</li></ul>');
  h.push(`<p style="margin-top:28px">${platzhalter('[Unterschrift Bauherr]')} &nbsp;&nbsp;&nbsp; ${platzhalter('[Unterschrift Entwurfsverfasser]')}</p>`);
  return druckDokument({ titel: `Antrag auf Befreiung – ${f.vorhaben}`, inhalt: h.join('\n') });
}

/**
 * Neighbours' consent sheet: what was shown, the exemptions applied for, a signature table.
 * @param {{projekt: any, zeilen?: number, datum?: string}} e zeilen = empty signature rows (default 5)
 * @returns {string} complete HTML document
 */
export function nachbarbeteiligungHtml({ projekt, zeilen = 5, datum }) {
  const f = fakten(projekt);
  const liste = befreiungen(projekt, datum);
  const eigene = gefuellt(projekt?.vorgelegte_unterlagen);
  const unterlagen = eigene.length
    ? eigene.map((z) => platzhalterFuellen(z, { projekt, datum })) : ['Lageplan', 'Bauzeichnungen (Grundrisse, Schnitt, Ansichten)', ...(liste.length ? ['Antrag auf Befreiung'] : [])];
  const erklaerung = platzhalterFuellen(String(projekt?.nachbar_erklaerung || '').trim() || ERKLAERUNG_STANDARD, { projekt, datum });
  const h = [ENTWURF('ENTWURF, intern. Nachbarn mit Flurnummern und Eigentümern stehen im amtlichen Lageplan. Vor der Vorlage die gelben Stellen ausfüllen und diesen Kasten löschen.')];
  h.push(`<h1>Beteiligung der Nachbarn nach ${platzhalter(f.norm)}</h1><div class="meta">Zustimmung der Eigentümer benachbarter Grundstücke</div>`);
  h.push('<h2>Bauvorhaben</h2>', p(f.vorhaben), p(`Baugrundstück: ${f.adresse}, ${f.flur}`), p(f.bauherr), p(f.verfasser));
  h.push(`<h2>Vorgelegte Unterlagen${datum ? ` (Stand ${esc(datum)})` : ''}</h2><ul>`, ...unterlagen.map((u) => `<li>${platzhalter(u)}</li>`), '</ul>');
  if (liste.length) h.push('<h3>Beantragte Befreiungen</h3><ul>', ...liste.map((b) => `<li>${platzhalter(`${b.festsetzung}: ${b.antrag_wert} statt ${b.plan_wert}`)}</li>`), '</ul>');
  h.push('<h2>Erklärung</h2>', ...erklaerung.split('\n').filter(Boolean).map(p));
  h.push('<table class="unterschrift"><thead><tr><th>Fl.-Nr. Nachbargrundstück</th><th>Eigentümer (Name, Anschrift)</th><th>Zustimmung (ja / nein)</th><th>Ort, Datum, Unterschrift</th></tr></thead><tbody>');
  for (let i = 0; i < zeilen; i++) h.push('<tr><td></td><td></td><td></td><td></td></tr>');
  h.push('</tbody></table>', `<p class="hinweis">Die Zustimmung ist freiwillig. Ohne Unterschrift wird dem Nachbarn die Baugenehmigung zugestellt; er kann sie dann anfechten (${esc(f.norm)}).</p>`);
  return druckDokument({ titel: `Nachbarbeteiligung – ${f.vorhaben}`, inhalt: h.join('\n') });
}
