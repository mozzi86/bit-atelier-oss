// kostenJeBauteil.js — what each element of the model costs: the priced BoQ (LV) spread over the classified elements, for the cost lens
// ("Kosten-Brille") of the 3D view (user 23.12.2026: every element carries its share as a pattern on its surface, the colour shows how much).
//
// How a position finds its elements (decision of the user, 23.12.2026: per BoQ position), in this order:
//   1. linked    — the position names elements (bim_element_ids, nachweis_element_ids, ifc_guids) that exist in the list;
//   2. filter    — the position takes its quantity from a model filter (mengen_modus "filter" + filter_ref): the filter's hits;
//   3. cost group — the elements whose kind carries the position's cost group DIN 276 (a window position goes to windows, an outer wall
//                  position to outer walls), table KG_ARTEN below.
// The amount of the position is split by the elements' quantity (the position's quantity basis, else its unit). A position that finds no
// element is NOT spread: it is listed under "nicht zuordenbar" per first-level cost group (site setup KG 391, building services without
// a model, ancillary costs KG 700, positions without cost group …), together with the reserve, the general contractor surcharge and the
// further KG 700 of the estimate. So: Σ elements + Σ "nicht zuordenbar" = the total of the cost estimate (kostenschaetzungAusLv).
//
// The numbers of a position are read by @core/lib/lvWerte.js, the reading of the document chain: contingency items (Bedarfspositionen)
// are in no sum and on no element, VAT per position. With the escalation context of the chain (ketteRechnen().preissteigerung) each
// position carries its own factor until execution; the lens can show the amounts with or without it, whatever the project counts in.
//
// In:  classified elements (@core/lib/bimClassification.js classifiedElements: {id, kind, kg, mengen}), LVPosition records, AvaFilter
//      records, the project's rates, optionally the escalation context and the estimate of the chain. Out: kostenVerteilen() (the split
//      alone), kostenJeBauteil() (with the amounts of the estimate), kostenJeBauteilAusKette() (on the records of the document chain),
//      kgDerPosition(), basisAusEinheit(), traegtKostengruppe(). Euros.
//      Pure — no React, no API.

import { kgFromKind } from '@core/lib/bimClassification';
import { istBedarfsposition, positionNetto, ustSatz } from '@core/lib/lvWerte';
import { matchElement } from './avaFilters.js';
import { ketteRechnen } from './kette.js';
import { kostenschaetzungAusLv } from './kostenschaetzungLv.js';

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/** @typedef {'area'|'volume'|'length'|'count'} Mengenbasis */
/** @typedef {{id: string, kind?: string, kg?: string, guid?: string, mengen?: Partial<Record<string, number>>, qty?: Partial<Record<string, number>>}} Bauteil */
/** @typedef {'verknuepft'|'filter'|'kostengruppe'} Herkunft  how a position found its elements */
/** @typedef {'ohne_kg'|'nur_erste_ebene'|'kein_bauteil'|'zuschlag'} Grund  why an amount is on no element */

/**
 * @typedef {object} Anteil one position's share on one element
 * @property {string|null} position_id @property {string} oz @property {string} titel
 * @property {string|null} kg cost group of the position, three digits
 * @property {Herkunft} herkunft
 * @property {number} betrag euros (unrounded share)
 * @property {number} anteil share of the position's amount on this element, 0…1
 */

/**
 * @typedef {object} NichtZuordenbar one row of amounts that are on no element
 * @property {string} schluessel "kg-100" … "kg-700", "ohne-kg", or the key of an extra row ("reserve", "gu", "kg700_weitere")
 * @property {string|null} kg first-level cost group, null for rows without one
 * @property {string} label German text (i18n key)
 * @property {number} betrag euros, rounded to cents
 * @property {number} anzahl number of positions in the row (0 for extra rows)
 * @property {Array<{position_id: string|null, oz: string, titel: string, kg: string|null, betrag: number, grund: Grund}>} positionen
 */

/**
 * @typedef {object} KostenVerteilung
 * @property {Array<{id: string, betrag: number, anteile: Anteil[]}>} bauteile elements with an amount, most expensive first; euros, cents
 * @property {NichtZuordenbar[]} nicht_zuordenbar
 * @property {{bauteile: number, nicht_zuordenbar: number, gesamt: number}} summe euros, cents; bauteile + nicht_zuordenbar = gesamt
 * @property {number} positionen_verteilt number of positions that found elements
 * @property {number} positionen_ohne_betrag number of positions with an amount of 0 € (unpriced or quantity 0): on no element, in no row
 */

/** First level of DIN 276:2018-12 (labels are i18n keys). */
export const KG_EBENE1 = Object.freeze({
  '100': 'Grundstück', '200': 'Vorbereitende Maßnahmen', '300': 'Bauwerk – Baukonstruktionen', '400': 'Bauwerk – Technische Anlagen',
  '500': 'Außenanlagen und Freiflächen', '600': 'Ausstattung und Kunstwerke', '700': 'Baunebenkosten',
});

/**
 * Which element kinds carry a cost group of DIN 276:2018-12, per second level; "*" = every third-level group not named.
 * [ASSUMED] office reading of the standard's third level against the kinds of classifiedElements — not a normative mapping:
 * 333/343 columns, 334/344 openings (doors and windows) in outer / inner walls, 339 other (canopy), 351 slab structures incl. stairs,
 * 352–354 openings, floorings and linings of slabs, 359 other (railings). KG 390 (site setup 391, scaffolding 392 …) and rooms (zones)
 * carry nothing: such positions stay "nicht zuordenbar". Groups not listed here (KG 400) match by the element's own cost group.
 * "aussen-oeffnung" / "innen-oeffnung" are the kinds window and door split by their wall (artVon).
 */
const KG_ARTEN = Object.freeze(/** @type {Record<string, Record<string, readonly string[]>>} */ ({
  '31': { '*': ['earthwork'] },
  '32': { '*': ['floorplate'] },
  '33': { '*': ['wall-hull'], '333': ['column'], '334': ['aussen-oeffnung'], '339': ['canopy'] },
  '34': { '*': ['wall-inner'], '343': ['column'], '344': ['innen-oeffnung'] },
  '35': { '*': ['slab'], '351': ['slab', 'stair'], '359': ['railing'] },
  '36': { '*': ['roof', 'dormer'] },
  '39': { '*': [] },
}));

/**
 * Kind of an element for the cost group table: doors and windows are split by the wall they sit in. The ids of classifiedElements tell
 * it ("env-…" placed in the hull, "auto-…" rule windows and entrance); without such an id a window counts as outer and a door as inner
 * [ASSUMED], the same default as kgFromKind (window KG 330, door KG 340).
 * @param {Bauteil} el @returns {string}
 */
function artVon(el) {
  const kind = String(el?.kind ?? '');
  if (kind !== 'window' && kind !== 'door') return kind;
  const id = String(el?.id ?? '');
  if (/^(env-|auto-)/.test(id)) return 'aussen-oeffnung';
  if (/^(window-|door-|wt-door-)/.test(id)) return 'innen-oeffnung';
  return kind === 'window' ? 'aussen-oeffnung' : 'innen-oeffnung';
}

/**
 * Cost group of a position as three digits, read like the cost estimate does (the text must start with a digit 1…7): "331" → "331",
 * "33" → "330", "3" → "300"; anything else → null (the estimate's row "ohne").
 * @param {any} p LVPosition @returns {string|null}
 */
export function kgDerPosition(p) {
  const m = /^[1-7]\d{0,2}/.exec(String(p?.din276 ?? '').trim());
  return m ? `${m[0]}00`.slice(0, 3) : null;
}

/**
 * Does the element's own cost group cover the position's? Equal, or one of them is the second-level group of the other
 * ("420" covers "421"; a position "420" reaches an element "421"), or the element is classified on the first level only ("400").
 * @param {string} elKg @param {string} kg both three digits
 */
function kgDeckt(elKg, kg) {
  if (!/^\d{3}$/.test(elKg)) return false;
  if (elKg === kg) return true;
  if (elKg.endsWith('00')) return elKg[0] === kg[0];
  if (elKg.endsWith('0') && kg.startsWith(elKg.slice(0, 2))) return true;
  return kg.endsWith('0') && elKg.startsWith(kg.slice(0, 2));
}

/**
 * Can this element carry a position of this cost group? A position on the first level only ("300") names no element. An element whose
 * cost group was set by hand (it differs from the default of its kind) is matched by that group alone; otherwise the table KG_ARTEN
 * decides by kind, and groups the table does not know (KG 400) by the element's cost group.
 * @param {Bauteil} el @param {string|null} kg three digits (kgDerPosition)
 * @returns {boolean}
 */
export function traegtKostengruppe(el, kg) {
  if (!kg || kg.endsWith('00')) return false;
  const elKg = String(el?.kg ?? '');
  const tabelle = KG_ARTEN[kg.slice(0, 2)];
  const vonHand = Boolean(elKg) && elKg !== kgFromKind(String(el?.kind ?? ''));
  if (vonHand || !tabelle) return kgDeckt(elKg, kg);
  const arten = kg.endsWith('0') ? Object.values(tabelle).flat() : (tabelle[kg] || tabelle['*']);
  return arten.includes(artVon(el));
}

/**
 * Quantity basis a unit of measure stands for: m² area, m³ volume, m length, pieces and lump sums count.
 * @param {unknown} einheit LVPosition.unit @returns {Mengenbasis|null} null = unit not recognised
 */
export function basisAusEinheit(einheit) {
  const s = String(einheit ?? '').toLowerCase().replace(/[\s.]/g, '');
  if (/^(m²|m2|qm)$/.test(s)) return 'area';
  if (/^(m³|m3|cbm)$/.test(s)) return 'volume';
  if (/^(m|lfm|lfdm|lm)$/.test(s)) return 'length';
  if (/^(st|stk|stck|stück|psch|pau|pauschal)$/.test(s)) return 'count';
  return null;
}

/** @param {Bauteil} el @param {string} basis @returns {number} quantity of the element on a basis, 0 when missing */
const menge = (el, basis) => {
  const v = Number(el?.qty?.[basis] ?? el?.mengen?.[basis]);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/**
 * Weights of the elements for one position: their quantity on the first basis that any of them has (the wanted basis, then area,
 * volume, length, count); no quantity at all → equal weights.
 * @param {Bauteil[]} els @param {string|null} basis
 * @returns {number[]} one weight per element, sum > 0
 */
function gewichte(els, basis) {
  for (const b of [basis, 'area', 'volume', 'length', 'count']) {
    if (!b) continue;
    const g = els.map((el) => menge(el, b));
    if (g.some((v) => v > 0)) return g;
  }
  return els.map(() => 1);
}

/**
 * The elements of one position and how they were found.
 * @param {any} p LVPosition @param {Bauteil[]} bauteile @param {Map<string, any>} filterJeId
 * @returns {{els: Bauteil[], herkunft: Herkunft, basis: string|null}|null} null = no element
 */
function bauteileDerPosition(p, bauteile, filterJeId) {
  const einheit = basisAusEinheit(p?.unit);
  const genannt = new Set([p?.bim_element_ids, p?.nachweis_element_ids, p?.ifc_guids].flatMap((l) => (Array.isArray(l) ? l : [])).map(String));
  if (genannt.size) {
    const els = bauteile.filter((el) => genannt.has(String(el.id)) || (el.guid != null && genannt.has(String(el.guid))));
    if (els.length) return { els, herkunft: 'verknuepft', basis: p?.mengenbasis || einheit };
  }
  const f = p?.mengen_modus === 'filter' && p?.filter_ref != null ? filterJeId.get(String(p.filter_ref)) : null;
  if (f) {
    const els = bauteile.filter((el) => matchElement(f, el));
    if (els.length) return { els, herkunft: 'filter', basis: p?.mengenbasis || f.mengenbasis || einheit };
  }
  const kg = kgDerPosition(p);
  const els = bauteile.filter((el) => traegtKostengruppe(el, kg));
  return els.length ? { els, herkunft: 'kostengruppe', basis: einheit } : null;
}

/**
 * The split alone: spreads the amount of every position over its elements; what finds no element is collected per first-level cost
 * group. Amounts stay unrounded inside and are rounded to cents in the result; the total is the rounded sum of all amounts, and
 * "nicht_zuordenbar" in the sums is total − elements, so the three sums always add up to the cent.
 * @param {object} e
 * @param {Bauteil[]} e.bauteile classified elements of the model
 * @param {any[]} e.positionen LVPosition records
 * @param {any[]} [e.filter] AvaFilter records of the project
 * @param {(p: any) => number|null} e.betragVon amount of a position in euros; null = the position is in no sum (left out entirely)
 * @param {Array<{schluessel: string, label: string, betrag: number}>} [e.zusatz] amounts that never go on elements (reserve, surcharge …), euros
 * @returns {KostenVerteilung}
 */
export function kostenVerteilen({ bauteile, positionen, filter = [], betragVon, zusatz = [] }) {
  const liste = (Array.isArray(bauteile) ? bauteile : []).filter((el) => el && el.id != null);
  const filterJeId = new Map((Array.isArray(filter) ? filter : []).filter((f) => f?.id != null).map((f) => [String(f.id), f]));
  /** @type {Map<string, {id: string, betrag: number, anteile: Anteil[]}>} */
  const je = new Map();
  /** @type {Map<string, NichtZuordenbar>} */
  const ohne = new Map();
  let aufBauteilen = 0, gesamt = 0, verteilt = 0, ohneBetrag = 0;
  for (const p of Array.isArray(positionen) ? positionen : []) {
    const betrag = betragVon(p);
    if (betrag === null || !Number.isFinite(betrag)) continue;
    // a position without an amount (no price yet, quantity 0) colours nothing and is no row; it is only counted
    if (betrag === 0) { ohneBetrag += 1; continue; }
    gesamt += betrag;
    const kg = kgDerPosition(p);
    const kopf = { position_id: p?.id != null ? String(p.id) : null, oz: String(p?.oz ?? ''), titel: String(p?.title || p?.short_text || ''), kg };
    const treffer = bauteileDerPosition(p, liste, filterJeId);
    if (!treffer) {
      const ebene1 = kg ? `${kg[0]}00` : null;
      const schluessel = ebene1 ? `kg-${ebene1}` : 'ohne-kg';
      const zeile = ohne.get(schluessel) || { schluessel, kg: ebene1, label: ebene1 ? KG_EBENE1[/** @type {keyof typeof KG_EBENE1} */ (ebene1)] : 'Positionen ohne Kostengruppe', betrag: 0, anzahl: 0, positionen: [] };
      zeile.betrag += betrag; zeile.anzahl += 1;
      zeile.positionen.push({ ...kopf, betrag: r2(betrag), grund: !kg ? 'ohne_kg' : kg.endsWith('00') ? 'nur_erste_ebene' : 'kein_bauteil' });
      ohne.set(schluessel, zeile);
      continue;
    }
    verteilt += 1;
    aufBauteilen += betrag;
    const g = gewichte(treffer.els, treffer.basis);
    const summeG = g.reduce((s, v) => s + v, 0);
    treffer.els.forEach((el, i) => {
      if (g[i] === 0) return;
      const id = String(el.id);
      const z = je.get(id) || { id, betrag: 0, anteile: [] };
      const anteil = g[i] / summeG;
      z.betrag += betrag * anteil;
      z.anteile.push({ ...kopf, herkunft: treffer.herkunft, betrag: betrag * anteil, anteil });
      je.set(id, z);
    });
  }
  const zeilen = [...ohne.values()].sort((a, b) => a.schluessel.localeCompare(b.schluessel)).map((z) => ({ ...z, betrag: r2(z.betrag) }));
  for (const z of Array.isArray(zusatz) ? zusatz : []) {
    if (!Number.isFinite(z?.betrag) || z.betrag === 0) continue;
    gesamt += z.betrag;
    zeilen.push({ schluessel: z.schluessel, kg: null, label: z.label, betrag: r2(z.betrag), anzahl: 0, positionen: [] });
  }
  const summeBauteile = r2(aufBauteilen), summeGesamt = r2(gesamt);
  return {
    bauteile: [...je.values()].map((z) => ({ ...z, betrag: r2(z.betrag), anteile: z.anteile.map((a) => ({ ...a, betrag: r2(a.betrag) })).sort((a, b) => b.betrag - a.betrag) }))
      .sort((a, b) => b.betrag - a.betrag || a.id.localeCompare(b.id)),
    nicht_zuordenbar: zeilen,
    summe: { bauteile: summeBauteile, nicht_zuordenbar: r2(summeGesamt - summeBauteile), gesamt: summeGesamt },
    positionen_verteilt: verteilt,
    positionen_ohne_betrag: ohneBetrag,
  };
}

/**
 * @typedef {object} KostenSteigerung how the price escalation until execution stands in the amounts of the lens
 * @property {boolean} verfuegbar an escalation context was given (a project without it has no switch)
 * @property {boolean} eingerechnet the amounts of the lens contain the escalation
 * @property {boolean} projekt the project counts the escalation into its totals (Project setting; the lens starts with it)
 * @property {string|null} szenario "niedrig" | "mittel" | "hoch"
 * @property {number} mehr extra amount of the scenario in the lens's amounts (gross or net as the lens), euros; 0 when not counted in
 */

/**
 * Cost per element on the figures of the cost estimate: the amount of a position is quantity × unit price, gross with the position's
 * own VAT rate (0,19 / 0,07 / 0; missing → the rate of the project), times its escalation factor when the escalation is counted in —
 * read exactly like kostenschaetzungAusLv, so the split's total is the estimate's total. Reserve, general contractor surcharge (with
 * their share of the escalation) and further KG 700 come from the estimate and stay "nicht zuordenbar". Contingency items are left out.
 * @param {object} e
 * @param {Bauteil[]} e.bauteile classified elements of the model
 * @param {any[]} e.positionen LVPosition records (with the chain: ketteRechnen().entwurf.positionen)
 * @param {any[]} [e.filter] AvaFilter records
 * @param {import('./kostenschaetzungLv.js').KostenZuschlaege} e.zuschlaege rates of the project (zuschlaegeAusProjekt)
 * @param {import('@core/lib/rules/preissteigerung').PreissteigerungKontext|null} [e.preissteigerung] escalation context of the project
 * @param {import('./kostenschaetzungLv.js').KostenschaetzungLv|null} [e.schaetzung] the estimate of the same positions, rates and context
 *   (ketteRechnen().schaetzung), so it is not calculated twice; without it the estimate is calculated here
 * @param {boolean} [e.brutto] true (default, decision of the user 23.12.2026) = with VAT, false = net
 * @param {boolean|null} [e.mitSteigerung] amounts with the escalation until execution; null (default) = as the project counts it in
 * @returns {KostenVerteilung & {brutto: boolean, schaetzung: import('./kostenschaetzungLv.js').KostenschaetzungLv, steigerung: KostenSteigerung,
 *   abweichung: number, leer: boolean}}
 *   summe.gesamt = the estimate's total (schaetzung.gesamt when the escalation stands as in the project); schaetzung = the estimate the
 *   amounts belong to; abweichung = the split's own total − the estimate's, euros (rounding of the extra rows only, a few cents — more
 *   means the two read the BoQ differently, the lens then says so); leer = the BoQ has no amount at all (the lens shows a hint
 *   instead of colours)
 */
export function kostenJeBauteil({ bauteile, positionen, filter = [], zuschlaege, preissteigerung = null, schaetzung: gegeben = null, brutto = true, mitSteigerung = null }) {
  const schaetzung = gegeben || kostenschaetzungAusLv({ positionen, zuschlaege, preissteigerung });
  const ps = preissteigerung && schaetzung.preissteigerung ? schaetzung.preissteigerung : null;
  const mit = Boolean(ps) && (mitSteigerung ?? Boolean(ps?.aktiv));
  const mehr = mit && ps ? ps.je[ps.szenario] : null;
  /** @param {any} p @returns {number|null} */
  const betragVon = (p) => {
    if (istBedarfsposition(p)) return null;
    let n = positionNetto(p);
    if (!Number.isFinite(n)) return 0;
    if (mit && preissteigerung && n !== 0) {
      const f = preissteigerung.fuer(p);
      if (!f.grund) n *= f.faktor[preissteigerung.szenario];
    }
    return brutto ? n * (1 + ustSatz(p?.ust_satz, zuschlaege.ust_satz)) : n;
  };
  const mitUst = brutto ? 1 + zuschlaege.ust_satz : 1;
  const verteilung = kostenVerteilen({
    bauteile, positionen, filter, betragVon,
    zusatz: [
      { schluessel: 'reserve', label: 'Reserve', betrag: (schaetzung.reserve.netto + (mehr?.reserve || 0)) * mitUst },
      { schluessel: 'gu', label: 'GU-Zuschlag', betrag: (schaetzung.gu.netto + (mehr?.gu || 0)) * mitUst },
      { schluessel: 'kg700_weitere', label: 'Weitere Baunebenkosten (KG 700)', betrag: schaetzung.kg700_weitere_netto * mitUst },
    ],
  });
  // One source for the total: the estimate. The extra rows and the escalation arrive rounded to cents, the estimate adds them
  // unrounded, so the split's own total can differ from it by a few cents; the total shown is the estimate's, "nicht zuordenbar" is
  // total − elements.
  const soll = r2((brutto ? schaetzung.brutto : schaetzung.netto) + (mehr ? (brutto ? mehr.brutto : mehr.netto) : 0));
  const summe = { bauteile: verteilung.summe.bauteile, nicht_zuordenbar: r2(soll - verteilung.summe.bauteile), gesamt: soll };
  /** @type {KostenSteigerung} */
  const steigerung = { verfuegbar: Boolean(ps), eingerechnet: mit, projekt: Boolean(ps?.aktiv), szenario: ps?.szenario ?? null,
    mehr: mehr ? (brutto ? mehr.brutto : mehr.netto) : 0 };
  return { ...verteilung, summe, brutto, schaetzung, steigerung, abweichung: r2(verteilung.summe.gesamt - soll), leer: schaetzung.lv_netto === 0 && soll === 0 };
}

/**
 * Cost per element on the ONE calculation of the document chain (ketteRechnen): the BoQ as designed (with the changes of the savings
 * plan's basis), the project's rates, the escalation context and the estimate all come from it, so the lens shows the total of the
 * cost cards and prints.
 * @param {import('./kette.js').KettenDaten} daten records of the project as the API returns them
 * @param {object} e
 * @param {Bauteil[]} e.bauteile classified elements of the model
 * @param {any[]} [e.filter] AvaFilter records
 * @param {boolean} [e.brutto] with VAT (default true)
 * @param {boolean|null} [e.mitSteigerung] with the escalation until execution; null (default) = as the project counts it in
 * @param {ReturnType<typeof ketteRechnen>} [e.kette] the chain of `daten` when the caller has it already (not calculated twice)
 * @returns {ReturnType<typeof kostenJeBauteil>}
 */
export function kostenJeBauteilAusKette(daten, { bauteile, filter = [], brutto = true, mitSteigerung = null, kette }) {
  const k = kette || ketteRechnen(daten);
  return kostenJeBauteil({ bauteile, positionen: k.entwurf.positionen, filter, zuschlaege: k.zuschlaege, preissteigerung: k.preissteigerung,
    schaetzung: k.schaetzung, brutto, mitSteigerung });
}
