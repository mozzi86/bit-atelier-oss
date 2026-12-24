// kettenEingaben.js — the inputs of the document chain, machine-readable (plan 23.12.2026 § 7, part B5): one entry per group with its title,
// the entities and fields it comes from, the values a document depends on (lies), and one line that tells a person what they are now
// (kennzahl). The register (dokumentKetten.js) names the groups of each link; the fingerprint (kettenStand.js) hashes what lies() returns.
//
// Rules: a group holds what the calculation and the documents use, not the raw record — the update stamp, the order of the records and the
// notation of a number ("12,5" / 12.5) never make a document outdated. While the price escalation is not counted in, its groups are null,
// so a moved task or a new price level outdates nothing.
//
// In:  KettenDaten (@ava/lib/kette.js): {projekt, positionen, staende, vorgaenge, schichten, ausschreibungen, kataloge}, stored records only.
// Out: KETTEN_EINGABEN, eingabeNachId(). The titles are i18n keys; the kennzahl texts are German like the documents (they are stored
//      with the project). Pure — no React, no API.

import { INDEX_ARTEN } from './baupreisindex.js';
import { eur } from './druck/druckSeite.js';
import { platzhalterFuellen, zeilenAusFeld } from './druck/textBausteine.js';
import { zuschlaegeAusProjekt } from './kostenZuschlaege.js';
import { istBedarfsposition, positionNetto, ustSatz, zahl } from './lvWerte.js';
import { periodeAus, preissteigerungKontext } from './rules/preissteigerung.js';

/** @typedef {{projekt: any, positionen: any[], staende?: any[], vorgaenge?: any[], schichten?: any[], ausschreibungen?: any[], kataloge?: Record<string, any[]>|null}} KettenDaten */
/**
 * @typedef {object} KettenEingabe
 * @property {string} id
 * @property {string} titel German, i18n key
 * @property {ReadonlyArray<{entitaet: string, felder: string[]}>} quelle entity (or catalogue) and fields; an empty list = the whole record
 * @property {(d: KettenDaten) => any} lies the values that decide, JSON; null = not used
 * @property {(d: KettenDaten) => string} kennzahl one line for a person, German
 */

const arr = (/** @type {any} */ v) => (Array.isArray(v) ? v : []);
const text = (/** @type {unknown} */ v) => { const s = String(v ?? '').trim(); return s === '' ? null : s; };
const prozent = (/** @type {number} */ s) => `${(s * 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} %`;
const anzahl = (/** @type {number} */ n, /** @type {string} */ eins, /** @type {string} */ viele) => `${n} ${n === 1 ? eins : viele}`;
const tag = (/** @type {unknown} */ v) => text(String(v ?? '').slice(0, 10));
const monat = (/** @type {string|null|undefined} */ p) => (p ? `${p.slice(5, 7)}/${p.slice(0, 4)}` : '—');
/** Records in an order of their own, whatever order they came in. @param {any[]} liste */
const sortiert = (liste) => liste.map((e) => /** @type {const} */ ([JSON.stringify(e), e])).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, e]) => e);
/** Each different entry once. @param {any[]} liste */
const einmalig = (liste) => sortiert([...new Map(liste.map((e) => [JSON.stringify(e), e])).values()]);
const kennung = (/** @type {any} */ p) => String(p?.id ?? p?.oz ?? '');

/** The escalation context of one set of records, built once. @type {WeakMap<object, ReturnType<typeof preissteigerungKontext>>} */
const kontexte = new WeakMap();
/** @param {KettenDaten} d @returns {ReturnType<typeof preissteigerungKontext>|null} null = not counted in */
function steigerung(d) {
  if (d.projekt?.preissteigerung?.aktiv !== true) return null;
  let k = kontexte.get(d);
  if (!k) { k = preissteigerungKontext(d); kontexte.set(d, k); }
  return k;
}
/** Positions the index can apply to: neither exempt (KG 100, 700) nor fixed by contract. @param {{grund: any}} f */
const folgtIndex = (f) => f.grund !== 'kg_ausgenommen' && f.grund !== 'beauftragt';
/** Does any position take its price level or its dates from the project? @param {KettenDaten} d @param {ReturnType<typeof preissteigerungKontext>} k */
function vomProjekt(d, k) {
  const l = arr(d.positionen).map((p) => k.fuer(p)).filter(folgtIndex);
  return { preisstand: l.some((f) => f.preisstand.quelle === 'projekt'), bauzeit: l.some((f) => f.ausfuehrung.quelle === 'projekt') };
}
const VORSCHAU = 'nicht eingerechnet';

/** Changes of the savings plan; the example OZ of older versions is no change. @param {any} liste */
const aenderungen = (liste) => arr(liste).filter((a) => a && String(a.oz ?? '').trim() !== '000.00' && (text(a.oz) || a.position_id != null))
  .map((a) => ({ id: text(a.position_id), oz: text(a.oz), menge: zahl(a.quantity), ep: zahl(a.unit_price) }));
/** @param {any} projekt */
function sparplan(projekt) {
  const p = projekt?.sparpakete && typeof projekt.sparpakete === 'object' ? projekt.sparpakete : {};
  const bausteine = arr(p.bausteine).filter((b) => b && !(arr(b.aenderungen).length && !aenderungen(b.aenderungen).length))
    .map((b) => ({ id: text(b.id), titel: text(b.titel), notiz: text(b.notiz), aenderungen: aenderungen(b.aenderungen), blatt: b.blatt || null }));
  const pakete = arr(p.pakete).map((x) => ({ id: text(x?.id), titel: text(x?.titel), bausteine: arr(x?.bausteine).map(String) }));
  return { basis: aenderungen(p.basis), bausteine, pakete, deckel: zahl(p.deckel_brutto) };
}
const GENEHMIGUNG = ['bundesland', 'behoerde', 'gemeinde', 'flurnummer', 'gemarkung', 'bebauungsplan', 'verfasser'];

/** @type {ReadonlyArray<KettenEingabe>} */
export const KETTEN_EINGABEN = Object.freeze(/** @type {KettenEingabe[]} */ ([
  { id: 'lv', titel: 'Leistungsverzeichnis',
    quelle: [{ entitaet: 'LVPosition', felder: ['oz', 'trade', 'short_text', 'title', 'unit', 'quantity', 'unit_price', 'din276', 'ust_satz', 'kennz'] }],
    lies: (d) => sortiert(arr(d.positionen).map((p) => ({ id: kennung(p), oz: text(p.oz), gewerk: text(p.trade), kurztext: text(p.short_text) || text(p.title), einheit: text(p.unit),
      menge: zahl(p.quantity), ep: zahl(p.unit_price), kg: text(p.din276), ust: zahl(p.ust_satz) === null ? null : ustSatz(p.ust_satz, 0), bedarf: istBedarfsposition(p) }))),
    kennzahl: (d) => { const l = arr(d.positionen); return `${anzahl(l.length, 'Position', 'Positionen')}, ${eur(l.reduce((s, p) => s + (istBedarfsposition(p) ? 0 : positionNetto(p)), 0))} netto`; } },
  { id: 'saetze', titel: 'Zuschläge und Umsatzsteuer', quelle: [{ entitaet: 'Project', felder: ['kosten_zuschlaege'] }],
    lies: (d) => { const z = zuschlaegeAusProjekt(d.projekt); return { reserve: z.reserve_quelle === 'projekt' ? z.reserve_satz : null, ohne: z.reserve_ohne_kg, gu: z.gu_satz, ust: z.ust_satz, weitere: z.kg700_weitere_netto }; },
    kennzahl: (d) => { const z = zuschlaegeAusProjekt(d.projekt); return `${z.reserve_quelle === 'projekt' ? `Reserve ${prozent(z.reserve_satz)}, ` : ''}GU ${prozent(z.gu_satz)}, USt ${prozent(z.ust_satz)}${z.kg700_weitere_netto ? `, weitere KG 700 ${eur(z.kg700_weitere_netto)}` : ''}`; } },
  { id: 'reserve_vorgabe', titel: 'Reserve-Vorgabe der Bauaufgabe', quelle: [{ entitaet: 'Project', felder: ['bauaufgabe'] }],
    lies: (d) => { const z = zuschlaegeAusProjekt(d.projekt); return z.reserve_quelle === 'projekt' ? null : z.reserve_satz; },
    kennzahl: (d) => { const z = zuschlaegeAusProjekt(d.projekt); return z.reserve_quelle === 'projekt' ? 'eigener Satz' : `Reserve ${prozent(z.reserve_satz)}`; } },
  { id: 'sparplan_basis', titel: 'Änderungen am Entwurf', quelle: [{ entitaet: 'Project', felder: ['sparpakete.basis'] }],
    lies: (d) => sparplan(d.projekt).basis,
    kennzahl: (d) => anzahl(sparplan(d.projekt).basis.length, 'Änderung', 'Änderungen') },
  { id: 'sparplan', titel: 'Sparplan', quelle: [{ entitaet: 'Project', felder: ['sparpakete'] }],
    lies: (d) => sparplan(d.projekt),
    kennzahl: (d) => { const p = sparplan(d.projekt); return `${anzahl(p.bausteine.length, 'Baustein', 'Bausteine')}, ${anzahl(p.pakete.length, 'Paket', 'Pakete')}${p.deckel ? `, Grenze ${eur(p.deckel)}` : ''}`; } },
  { id: 'kostenstaende', titel: 'Kostenstände', quelle: [{ entitaet: 'KostenStand', felder: ['stufe', 'betrag', 'datum'] }],
    // sorted by stage and date only: of two records of one day the later in the list counts (kostenstaende.js)
    lies: (d) => arr(d.staende).map((s) => ({ stufe: text(s?.stufe), betrag: zahl(s?.betrag), datum: tag(s?.datum) }))
      .sort((a, b) => `${a.stufe}|${a.datum}`.localeCompare(`${b.stufe}|${b.datum}`)),
    kennzahl: (d) => anzahl(arr(d.staende).length, 'Kostenstand', 'Kostenstände') },
  { id: 'ps_auswahl', titel: 'Preissteigerung: Szenario, Preisstand, Bauzeit', quelle: [{ entitaet: 'Project', felder: ['preissteigerung', 'start_date', 'completion_date'] }],
    // price level and construction time of the project count only while a position takes them from the project
    lies: (d) => { const k = steigerung(d); if (!k) return { aktiv: false }; const p = d.projekt, nutzt = vomProjekt(d, k);
      return { aktiv: true, szenario: k.szenario, preisstand: nutzt.preisstand ? periodeAus(p.preissteigerung.preisstand) : null,
        beginn: nutzt.bauzeit ? tag(p.start_date) : null, fertig: nutzt.bauzeit ? tag(p.completion_date) : null }; },
    kennzahl: (d) => { const k = steigerung(d); if (!k) return VORSCHAU; const p = d.projekt, nutzt = vomProjekt(d, k);
      return [k.szenario, nutzt.preisstand && `Preisstand ${monat(periodeAus(p.preissteigerung.preisstand))}`,
        nutzt.bauzeit && `Bau ${monat(tag(p.start_date))}–${monat(tag(p.completion_date))}`].filter(Boolean).join(', '); } },
  { id: 'ps_reihe', titel: 'Preissteigerung: Indexreihe', quelle: [{ entitaet: 'Preisindexreihe', felder: ['reihe', 'index_art', 'basis', 'quelle', 'abruf', 'lizenz', 'punkte', 'szenarien'] }, { entitaet: 'Project', felder: ['bauaufgabe'] }],
    lies: (d) => { const k = steigerung(d); const r = k?.reihe; return k ? { hinweise: k.hinweise, reihe: r && { name: text(r.reihe), art: text(r.index_art), basis: text(r.basis), quelle: text(r.quelle), abruf: text(r.abruf), lizenz: text(r.lizenz),
      punkte: arr(r.punkte).map((p) => [periodeAus(p?.periode), zahl(p?.wert), p?.prognose === true]),
      szenarien: arr(r.szenarien).map((s) => [text(s?.key), arr(s?.raten).map((x) => [zahl(x?.ab_jahr), zahl(x?.satz), text(x?.herkunft)])]) } } : null; },
    kennzahl: (d) => { const k = steigerung(d); const r = k?.reihe; if (!k) return VORSCHAU; if (!r) return 'keine Reihe';
      const letzter = arr(r.punkte).filter((p) => !p?.prognose).at(-1);
      return `${/** @type {Record<string, string>} */ (INDEX_ARTEN)[r.index_art] || r.reihe}${letzter ? `, ${monat(periodeAus(letzter.periode))}: ${Number(letzter.wert).toLocaleString('de-DE')}` : ''}`; } },
  { id: 'ps_termine', titel: 'Preissteigerung: Termine', quelle: [{ entitaet: 'ScheduleTask', felder: ['trade', 'gewerk_lb', 'lv_position_ids', 'planner_gliederung', 'planner_datei', 'start_date', 'end_date', 'ist_beginn', 'ist_ende'] }],
    // the execution period per trade as the calculation finds it (per position where a task names positions); a task of a trade the BoQ
    // does not have changes nothing
    lies: (d) => { const k = steigerung(d); return k && einmalig(arr(d.positionen).flatMap((p) => { const f = k.fuer(p); if (!folgtIndex(f)) return [];
      const { periode, von, bis, quelle } = f.ausfuehrung; return [{ fuer: quelle === 'position' ? kennung(p) : text(p.trade), periode, von, bis }]; })); },
    kennzahl: (d) => { const k = steigerung(d); if (!k) return VORSCHAU; const l = arr(d.positionen).map((p) => k.fuer(p)).filter(folgtIndex).map((f) => f.ausfuehrung).filter((a) => a.von && a.bis);
      return l.length ? `Ausführung ${monat(l.map((a) => String(a.von)).sort()[0])}–${monat(l.map((a) => String(a.bis)).sort().at(-1))}` : 'keine Termine'; } },
  { id: 'ps_preisstaende', titel: 'Preissteigerung: Preisstand und Vergabe je Position', quelle: [{ entitaet: 'PreisSchicht', felder: ['art', 'stand', 'basis', 'ep'] }, { entitaet: 'Tender', felder: ['status', 'awarded_bid_id', 'position_ids'] }],
    // positions at the project's price level are left out: that level is in ps_auswahl, and a new BoQ position is no new price level
    lies: (d) => { const k = steigerung(d); return k && sortiert(arr(d.positionen).flatMap((p) => { const f = k.fuer(p);
      if (f.grund === 'kg_ausgenommen') return []; // never escalated, whatever its price level
      if (f.grund === 'beauftragt') return [{ id: kennung(p), stand: 'beauftragt' }];
      return f.preisstand.quelle === 'schicht' ? [{ id: kennung(p), stand: String(f.preisstand.periode) }] : []; })); },
    kennzahl: (d) => { const k = steigerung(d); if (!k) return VORSCHAU; const f = arr(d.positionen).map((p) => k.fuer(p)).filter((x) => x.grund !== 'kg_ausgenommen');
      return `${f.filter((x) => x.grund === 'beauftragt').length} beauftragt, ${f.filter((x) => x.grund !== 'beauftragt' && x.preisstand.quelle === 'schicht').length} mit eigenem Preisstand`; } },
  // three groups, not one: the cost documents print only the name, the title page of the report name and client
  { id: 'projektname', titel: 'Projektname', quelle: [{ entitaet: 'Project', felder: ['name'] }],
    lies: (d) => text(d.projekt?.name),
    kennzahl: (d) => text(d.projekt?.name) || 'leer' },
  { id: 'bauherr', titel: 'Bauherr', quelle: [{ entitaet: 'Project', felder: ['client'] }],
    lies: (d) => text(d.projekt?.client),
    kennzahl: (d) => text(d.projekt?.client) || 'leer' },
  { id: 'anschrift', titel: 'Anschrift', quelle: [{ entitaet: 'Project', felder: ['address', 'city'] }],
    lies: (d) => ['address', 'city'].map((k) => text(d.projekt?.[k])),
    kennzahl: (d) => ['address', 'city'].map((k) => text(d.projekt?.[k])).filter(Boolean).join(', ') || 'leer' },
  { id: 'genehmigung', titel: 'Angaben zur Genehmigung', quelle: [{ entitaet: 'Project', felder: GENEHMIGUNG.map((k) => `genehmigung.${k}`) }],
    lies: (d) => GENEHMIGUNG.map((k) => text(d.projekt?.genehmigung?.[k])),
    kennzahl: (d) => `${GENEHMIGUNG.filter((k) => text(d.projekt?.genehmigung?.[k])).length} von ${GENEHMIGUNG.length} Angaben` },
  { id: 'befreiungen', titel: 'Befreiungen', quelle: [{ entitaet: 'Project', felder: ['befreiungen'] }],
    lies: (d) => arr(d.projekt?.befreiungen).map((b) => ({ festsetzung: text(b?.festsetzung), plan: text(b?.plan_wert), antrag: text(b?.antrag_wert), begruendung: zeilenAusFeld(b?.begruendung).map(text).filter(Boolean),
      skizze: b?.skizze?.svg || b?.skizze_parameter || null })),
    kennzahl: (d) => anzahl(arr(d.projekt?.befreiungen).length, 'Befreiung', 'Befreiungen') },
  { id: 'nachbar_texte', titel: 'Erklärung und Unterlagen für die Nachbarn', quelle: [{ entitaet: 'Project', felder: ['nachbar_erklaerung', 'vorgelegte_unterlagen'] }],
    lies: (d) => ({ erklaerung: text(d.projekt?.nachbar_erklaerung), unterlagen: zeilenAusFeld(d.projekt?.vorgelegte_unterlagen).map(text).filter(Boolean) }),
    kennzahl: (d) => `${text(d.projekt?.nachbar_erklaerung) ? 'eigene' : 'übliche'} Erklärung, ${anzahl(zeilenAusFeld(d.projekt?.vorgelegte_unterlagen).map(text).filter(Boolean).length, 'eigene Unterlage', 'eigene Unterlagen')}` },
  { id: 'einleitung', titel: 'Einleitung des Berichts', quelle: [{ entitaet: 'Project', felder: ['bericht_einleitung'] }],
    // with the project facts filled in: a new municipality changes the printed text
    lies: (d) => text(platzhalterFuellen(String(d.projekt?.bericht_einleitung || ''), { projekt: d.projekt })),
    kennzahl: (d) => { const n = String(d.projekt?.bericht_einleitung || '').trim().length; return n ? anzahl(n, 'Zeichen', 'Zeichen') : 'keine'; } },
]).map((g) => Object.freeze(g)));

const NACH_ID = new Map(KETTEN_EINGABEN.map((g) => [g.id, g]));
/** One group by id. @param {string} id @returns {KettenEingabe|null} */
export const eingabeNachId = (id) => NACH_ID.get(id) || null;
