// kostenJeBauteil.test.js — the cost lens' split of the priced BoQ over the elements of the model (@ava/lib/kostenJeBauteil.js):
// hand-computed amounts per element and per "nicht zuordenbar" row, the sum check against the cost estimate (kostenschaetzungAusLv),
// an element without a position, an empty BoQ, a model without elements, awkward prices, the real ids of classifiedElements, and the
// binding to the document chain (escalation until execution, contingency items) on "Prüfmodell A" of tests/unit/kette.test.js.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kostenJeBauteil, kostenJeBauteilAusKette, kostenVerteilen, kgDerPosition, basisAusEinheit, traegtKostengruppe } from '@ava/lib/kostenJeBauteil';
import { kostenschaetzungAusLv, zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';
import { ketteRechnen } from '@ava/lib/kette';
import { classifiedElements } from '@core/lib/bimClassification';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';

const mengen = (/** @type {Partial<Record<'area'|'volume'|'length'|'count', number>>} */ m) => ({ area: 0, volume: 0, length: 0, count: 1, ...m });

// a small house as classifiedElements would list it: hull (one element per kind), two inner walls, openings, a stair, a room
const BAUTEILE = [
  { id: 'hull-wall', kind: 'wall-hull', kg: '330', mengen: mengen({ area: 200, volume: 48 }) },
  { id: 'hull-floor', kind: 'floorplate', kg: '320', mengen: mengen({ area: 100, volume: 25 }) },
  { id: 'hull-slab', kind: 'slab', kg: '350', mengen: mengen({ area: 100, volume: 25 }) },
  { id: 'hull-roof', kind: 'roof', kg: '360', mengen: mengen({ area: 120 }) },
  { id: 'wall-0', kind: 'wall-inner', kg: '340', mengen: mengen({ area: 30, volume: 7.2, length: 10 }) },
  { id: 'wall-1', kind: 'wall-inner', kg: '340', mengen: mengen({ area: 10, volume: 2.4, length: 3.33 }) },
  { id: 'env-window-0', kind: 'window', kg: '330', mengen: mengen({}) },
  { id: 'env-window-1', kind: 'window', kg: '330', mengen: mengen({}) },
  { id: 'door-0', kind: 'door', kg: '340', mengen: mengen({}) },
  { id: 'stair-0', kind: 'stair', kg: '351', mengen: mengen({ volume: 2 }) },
  { id: 'column-0', kind: 'column', kg: '330', mengen: mengen({ volume: 0.27, length: 3 }) },
  { id: 'zone-0', kind: 'zone', kg: '390', mengen: mengen({ area: 20 }) },
];

const FILTER = [{ id: 'f1', name: 'Innenwände', was: { kg: ['340'] } }];

// net: KG 300 = 55 800, KG 400 = 25 000 (10 000 of it PV without reserve and without VAT), KG 700 = 4 000, without KG = 200 → 85 000
const LV = [
  { id: 'p1', oz: '01.01', title: 'Baustelleneinrichtung', din276: '391', unit: 'psch', quantity: 1, unit_price: 5000 },
  { id: 'p2', oz: '02.01', title: 'Bodenplatte', din276: '322', unit: 'm³', quantity: 25, unit_price: 200 },
  { id: 'p3', oz: '03.01', title: 'Außenwand', din276: '331', unit: 'm²', quantity: 200, unit_price: 100 },
  { id: 'p4', oz: '03.02', title: 'Fenster', din276: '334', unit: 'St', quantity: 2, unit_price: 800 },
  { id: 'p5', oz: '04.01', title: 'Innenwand', din276: '341', unit: 'm²', quantity: 40, unit_price: 50 },
  { id: 'p6', oz: '04.02', title: 'Innentür', din276: '344', unit: 'St', quantity: 1, unit_price: 600 },
  { id: 'p7', oz: '05.01', title: 'Decke', din276: '351', unit: 'm²', quantity: 100, unit_price: 120 },
  { id: 'p8', oz: '06.01', title: 'Dachdeckung', din276: '363', unit: 'm²', quantity: 120, unit_price: 60 },
  { id: 'p9', oz: '07.01', title: 'Heizung', din276: '421', unit: 'psch', quantity: 1, unit_price: 15000 },
  { id: 'p10', oz: '07.02', title: 'PV-Anlage', din276: '442', unit: 'psch', quantity: 1, unit_price: 10000, ust_satz: 0 },
  { id: 'p11', oz: '08.01', title: 'Tragwerksplanung', din276: '735', unit: 'psch', quantity: 1, unit_price: 4000 },
  { id: 'p12', oz: '09.01', title: 'Sonstiges', unit: 'St', quantity: 2, unit_price: 100 },
  { id: 'p13', oz: '10.01', title: 'Innenputz', din276: '345', unit: 'm²', quantity: 80, unit_price: 20, mengen_modus: 'filter', filter_ref: 'f1', mengenbasis: 'area' },
  { id: 'p14', oz: '11.01', title: 'Bodenbelag Wohnen', din276: '353', unit: 'm²', quantity: 20, unit_price: 40, bim_element_ids: ['zone-0'] },
];

const Z = zuschlaegeAusProjekt(null); // reserve 10 % without KG 442, general contractor 12 %, VAT 19 %
const betragVon = (/** @type {string} */ id, /** @type {any} */ k) => k.bauteile.find((/** @type {any} */ b) => b.id === id)?.betrag ?? null;
const zeile = (/** @type {string} */ s, /** @type {any} */ k) => k.nicht_zuordenbar.find((/** @type {any} */ z) => z.schluessel === s) ?? null;

describe('kostenJeBauteil — hand-computed house', () => {
  const k = kostenJeBauteil({ bauteile: BAUTEILE, positionen: LV, filter: FILTER, zuschlaege: Z });

  it('puts each position on the elements of its cost group, gross with the position\'s VAT', () => {
    assert.equal(betragVon('hull-floor', k), 5950);      // 25 m³ × 200 € × 1,19
    assert.equal(betragVon('hull-wall', k), 23800);      // 200 m² × 100 € × 1,19 — windows and columns of KG 330 get nothing of it
    assert.equal(betragVon('env-window-0', k), 952);     // 2 St × 800 € × 1,19 / 2
    assert.equal(betragVon('env-window-1', k), 952);
    assert.equal(betragVon('door-0', k), 714);           // 600 € × 1,19 — the inner door, not the windows
    assert.equal(betragVon('hull-slab', k), 14280);      // 100 m² × 120 € × 1,19 — the stair has no area and gets no share
    assert.equal(betragVon('hull-roof', k), 8568);       // 120 m² × 60 € × 1,19
  });

  it('splits by quantity: inner wall 30 m² : 10 m², from the cost group and from the filter', () => {
    // wall position 2 000 € net → 1 500 / 500; plaster position (filter KG 340, basis area) 1 600 € net → 1 200 / 400; × 1,19
    assert.equal(betragVon('wall-0', k), 3213);
    assert.equal(betragVon('wall-1', k), 1071);
    const w0 = k.bauteile.find((b) => b.id === 'wall-0');
    assert.deepEqual(w0?.anteile.map((a) => [a.oz, a.herkunft, a.betrag, a.anteil]), [['04.01', 'kostengruppe', 1785, 0.75], ['10.01', 'filter', 1428, 0.75]]);
  });

  it('follows a position that names its elements, even onto a room', () => {
    assert.equal(betragVon('zone-0', k), 952);           // 20 m² × 40 € × 1,19
    assert.equal(k.bauteile.find((b) => b.id === 'zone-0')?.anteile[0].herkunft, 'verknuepft');
  });

  it('leaves an element without a position out — no amount, no colour', () => {
    assert.equal(betragVon('stair-0', k), null);
    assert.equal(betragVon('column-0', k), null);
  });

  it('lists what has no element per first-level cost group, with reserve and surcharge as rows of their own', () => {
    assert.equal(zeile('kg-300', k)?.betrag, 5950);      // site setup KG 391
    assert.equal(zeile('kg-300', k)?.positionen[0].grund, 'kein_bauteil');
    assert.equal(zeile('kg-400', k)?.betrag, 27850);     // heating 15 000 × 1,19 + PV 10 000 at 0 % VAT
    assert.equal(zeile('kg-400', k)?.anzahl, 2);
    assert.equal(zeile('kg-700', k)?.betrag, 4760);
    assert.equal(zeile('ohne-kg', k)?.betrag, 238);
    assert.equal(zeile('ohne-kg', k)?.positionen[0].grund, 'ohne_kg');
    assert.equal(zeile('reserve', k)?.betrag, 8425.2);   // 10 % of (55 800 + 25 000 − 10 000) = 7 080 × 1,19
    assert.equal(zeile('gu', k)?.betrag, 11538.24);      // 12 % of 80 800 = 9 696 × 1,19
    assert.equal(zeile('kg700_weitere', k), null);       // 0 € is not a row
  });

  it('sum check: elements + "nicht zuordenbar" = the total of the cost estimate', () => {
    const schaetzung = kostenschaetzungAusLv({ positionen: LV, zuschlaege: Z });
    assert.equal(schaetzung.brutto, 119213.44);
    assert.deepEqual(k.summe, { bauteile: 60452, nicht_zuordenbar: 58761.44, gesamt: 119213.44 });
    assert.equal(k.summe.gesamt, schaetzung.brutto);
    assert.equal(k.abweichung, 0);
    const jeBauteil = k.bauteile.reduce((s, b) => s + b.betrag, 0), jeZeile = k.nicht_zuordenbar.reduce((s, z) => s + z.betrag, 0);
    assert.equal(Math.round(jeBauteil * 100) / 100, 60452);
    assert.equal(Math.round(jeZeile * 100) / 100, 58761.44);
    assert.equal(k.positionen_verteilt, 9);
    assert.equal(k.leer, false);
  });

  it('net view: the same split on net amounts, total = net total of the estimate', () => {
    const n = kostenJeBauteil({ bauteile: BAUTEILE, positionen: LV, filter: FILTER, zuschlaege: Z, brutto: false });
    assert.equal(betragVon('hull-wall', n), 20000);
    assert.equal(betragVon('wall-0', n), 2700);
    assert.deepEqual(n.summe, { bauteile: 50800, nicht_zuordenbar: 50976, gesamt: 101776 });
    assert.equal(n.summe.gesamt, n.schaetzung.netto);
    assert.equal(n.abweichung, 0);
  });

  it('lists the elements most expensive first', () => {
    assert.deepEqual(k.bauteile.slice(0, 3).map((b) => b.id), ['hull-wall', 'hull-slab', 'hull-roof']);
  });
});

describe('kostenJeBauteil — edge cases', () => {
  it('empty BoQ: nothing on any element, marked empty (the lens shows a hint instead of colours)', () => {
    for (const positionen of [[], null, [{ id: 'x', din276: '331', unit: 'm²', quantity: 10 }]]) {
      const k = kostenJeBauteil({ bauteile: BAUTEILE, positionen: /** @type {any} */ (positionen), zuschlaege: Z });
      assert.equal(k.leer, true);
      assert.deepEqual(k.bauteile, []);
      assert.deepEqual(k.summe, { bauteile: 0, nicht_zuordenbar: 0, gesamt: 0 });
      assert.equal(k.positionen_ohne_betrag, positionen?.length ?? 0); // the unpriced position is counted, not coloured
    }
  });

  it('model without elements: the whole estimate is "nicht zuordenbar", the total stays the estimate\'s', () => {
    const k = kostenJeBauteil({ bauteile: [], positionen: LV, zuschlaege: Z });
    assert.deepEqual(k.bauteile, []);
    assert.deepEqual(k.summe, { bauteile: 0, nicht_zuordenbar: 119213.44, gesamt: 119213.44 });
    assert.equal(zeile('kg-300', k)?.anzahl, 10);
    assert.equal(k.leer, false);
  });

  it('awkward prices: the three sums add up to the cent and the total is the estimate\'s', () => {
    const lv = [
      { id: 'a', din276: '331', unit: 'm²', quantity: 187.337, unit_price: 93.17 },
      { id: 'b', din276: '341', unit: 'm²', quantity: 41.913, unit_price: 57.83, ust_satz: 0.07 },
      { id: 'c', din276: '421', unit: 'psch', quantity: 1, unit_price: 14999.99 },
      { id: 'd', din276: '300', unit: 'psch', quantity: 3, unit_price: 333.33 },
    ];
    const k = kostenJeBauteil({ bauteile: BAUTEILE, positionen: lv, zuschlaege: Z });
    const schaetzung = kostenschaetzungAusLv({ positionen: lv, zuschlaege: Z });
    assert.equal(k.summe.gesamt, schaetzung.brutto);
    assert.equal(Math.round((k.summe.bauteile + k.summe.nicht_zuordenbar) * 100), Math.round(k.summe.gesamt * 100));
    assert.ok(Math.abs(k.abweichung) <= 0.02, `rounding of the extra rows only, got ${k.abweichung}`);
    assert.equal(zeile('kg-300', k)?.positionen[0].grund, 'nur_erste_ebene'); // "300" names no element
  });

  it('a filter without hits and unknown linked ids fall back to the cost group', () => {
    const lv = [
      { id: 'a', din276: '341', unit: 'm²', quantity: 1, unit_price: 100, mengen_modus: 'filter', filter_ref: 'gibt-es-nicht' },
      { id: 'b', din276: '363', unit: 'm²', quantity: 1, unit_price: 100, bim_element_ids: ['floor-0'] },
    ];
    const k = kostenJeBauteil({ bauteile: BAUTEILE, positionen: lv, filter: FILTER, zuschlaege: Z, brutto: false });
    assert.equal(betragVon('wall-0', k), 75);
    assert.equal(betragVon('hull-roof', k), 100);
    assert.equal(k.bauteile.find((b) => b.id === 'hull-roof')?.anteile[0].herkunft, 'kostengruppe');
  });

  it('weights fall back when the unit\'s basis is missing: pieces on columns, m² on windows → equal shares', () => {
    const els = [...BAUTEILE, { id: 'column-1', kind: 'column', kg: '330', mengen: mengen({ volume: 0.54, length: 6 }) }];
    const lv = [
      { id: 'a', din276: '333', unit: 'm', quantity: 9, unit_price: 100 },   // by length 3 : 6
      { id: 'b', din276: '334', unit: 'm²', quantity: 4, unit_price: 100 },  // windows have no area → by count
    ];
    const k = kostenJeBauteil({ bauteile: els, positionen: lv, zuschlaege: Z, brutto: false });
    assert.equal(betragVon('column-0', k), 300);
    assert.equal(betragVon('column-1', k), 600);
    assert.equal(betragVon('env-window-0', k), 200);
    assert.equal(betragVon('env-window-1', k), 200);
  });
});

describe('kostenVerteilen — the split alone', () => {
  it('skips positions whose amount is null (not part of any sum) and adds extra rows', () => {
    const k = kostenVerteilen({
      bauteile: BAUTEILE,
      positionen: [{ id: 'a', din276: '331', unit: 'm²' }, { id: 'b', din276: '363', unit: 'm²', bedarf: true }],
      betragVon: (p) => (p.bedarf ? null : 1000),
      zusatz: [{ schluessel: 'reserve', label: 'Reserve', betrag: 100 }, { schluessel: 'nichts', label: 'Null', betrag: 0 }],
    });
    assert.deepEqual(k.bauteile.map((b) => [b.id, b.betrag]), [['hull-wall', 1000]]);
    assert.deepEqual(k.nicht_zuordenbar.map((z) => [z.schluessel, z.betrag]), [['reserve', 100]]);
    assert.deepEqual(k.summe, { bauteile: 1000, nicht_zuordenbar: 100, gesamt: 1100 });
  });
});

describe('cost group helpers', () => {
  it('kgDerPosition reads the cost group like the estimate: leading digits 1…7, padded to three', () => {
    assert.equal(kgDerPosition({ din276: '331' }), '331');
    assert.equal(kgDerPosition({ din276: ' 33 ' }), '330');
    assert.equal(kgDerPosition({ din276: 3 }), '300');
    assert.equal(kgDerPosition({ din276: '331.1' }), '331');
    assert.equal(kgDerPosition({ din276: 'KG 331' }), null);
    assert.equal(kgDerPosition({ din276: '800' }), null);
    assert.equal(kgDerPosition({}), null);
  });

  it('basisAusEinheit maps the usual units', () => {
    assert.equal(basisAusEinheit('m²'), 'area');
    assert.equal(basisAusEinheit('m2'), 'area');
    assert.equal(basisAusEinheit('m³'), 'volume');
    assert.equal(basisAusEinheit('lfm'), 'length');
    assert.equal(basisAusEinheit('m'), 'length');
    assert.equal(basisAusEinheit('St.'), 'count');
    assert.equal(basisAusEinheit('psch'), 'count');
    assert.equal(basisAusEinheit('h'), null);
    assert.equal(basisAusEinheit(null), null);
  });

  it('traegtKostengruppe: kind table, second-level positions, hand-set cost groups, building services', () => {
    const wand = { id: 'hull-wall', kind: 'wall-hull', kg: '330' }, fenster = { id: 'env-window-0', kind: 'window', kg: '330' };
    assert.equal(traegtKostengruppe(wand, '335'), true);       // cladding goes on the outer wall
    assert.equal(traegtKostengruppe(wand, '334'), false);      // openings do not
    assert.equal(traegtKostengruppe(fenster, '334'), true);
    assert.equal(traegtKostengruppe(fenster, '335'), false);
    assert.equal(traegtKostengruppe(wand, '330'), true);       // second level: every kind of the group
    assert.equal(traegtKostengruppe(fenster, '330'), true);
    assert.equal(traegtKostengruppe(wand, '300'), false);      // first level names no element
    assert.equal(traegtKostengruppe(wand, null), false);
    assert.equal(traegtKostengruppe({ id: 'window-3', kind: 'window', kg: '330' }, '344'), true);  // a window in a drawn inner wall
    assert.equal(traegtKostengruppe({ id: 'env-door-0', kind: 'door', kg: '340' }, '334'), true);  // a door placed in the hull
    assert.equal(traegtKostengruppe({ id: 'zone-0', kind: 'zone', kg: '390' }, '391'), false);     // site setup never lands on rooms
    // an element classified by hand is matched by its own group only
    const vonHand = { id: 'wall-7', kind: 'wall-inner', kg: '331' };
    assert.equal(traegtKostengruppe(vonHand, '331'), true);
    assert.equal(traegtKostengruppe(vonHand, '341'), false);
    assert.equal(traegtKostengruppe(vonHand, '330'), true);
    // building services: by the element's cost group (no kind table for KG 400)
    const kessel = { id: 'k', kind: 'boiler', kg: '420' }, rohr = { id: 'r', kind: 'pipesegment', kg: '400' };
    assert.equal(traegtKostengruppe(kessel, '421'), true);
    assert.equal(traegtKostengruppe(kessel, '411'), false);
    assert.equal(traegtKostengruppe(rohr, '411'), true);
    assert.equal(traegtKostengruppe(rohr, '331'), false);
  });
});

describe('kostenJeBauteil — on the real element list of a model record', () => {
  it('the generated hull of a 10 × 8 m house with two storeys carries its positions', () => {
    const modell = { footprintM: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }], storeys: 2, storeyHeight: 3 };
    const bauteile = classifiedElements(modell, null);
    const lv = [
      { id: 'a', din276: '322', unit: 'm²', quantity: 80, unit_price: 100 },
      { id: 'b', din276: '331', unit: 'm²', quantity: 216, unit_price: 100 },
      { id: 'c', din276: '351', unit: 'm²', quantity: 160, unit_price: 100 },
      { id: 'd', din276: '363', unit: 'm²', quantity: 80, unit_price: 100 },
    ];
    const k = kostenJeBauteil({ bauteile, positionen: lv, zuschlaege: Z, brutto: false });
    assert.equal(betragVon('hull-floor', k), 8000);
    assert.equal(betragVon('hull-wall', k), 21600);
    assert.equal(betragVon('hull-slab', k), 16000);
    assert.equal(betragVon('hull-roof', k), 8000);
    assert.equal(k.summe.bauteile, 53600);
    assert.equal(k.summe.gesamt, k.schaetzung.netto);
  });
});

describe('kostenJeBauteilAusKette — on the document chain, Prüfmodell A', () => {
  // The chain's test model (kette.test.js): Rohbau 100.000 € (KG 331, 06–10/2027), Maler 20.000 € (KG 345, 07–09/2028), price level
  // 08/2026, scenario "mittel": factors 1,043 and 1,087849; reserve 10 %, surcharge 12 %, VAT 19 %.
  const projekt = {
    id: 'pa', name: 'Prüfmodell A', bauaufgabe: { gebaeudeart: 'efh', massnahme: 'neubau', standard: 'mittel' },
    kosten_zuschlaege: { reserve_satz: 0.1, reserve_ohne_kg: ['442'], gu_satz: 0.12, ust_satz: 0.19 },
    preissteigerung: { aktiv: true, szenario: 'mittel', preisstand: '2026-08' },
  };
  const positionen = [
    { id: 'a', oz: '01.01', trade: 'Rohbau', short_text: 'Rohbau', din276: '331', quantity: 1, unit_price: 100000, ust_satz: 0.19 },
    { id: 'b', oz: '02.01', trade: 'Malerarbeiten', short_text: 'Maler', din276: '345', quantity: 1, unit_price: 20000, ust_satz: 0.19 },
  ];
  const vorgaenge = [
    { trade: 'Rohbau', start_date: '2027-06-01', end_date: '2027-10-31' },
    { trade: 'Malerarbeiten', start_date: '2028-07-01', end_date: '2028-09-30' },
  ];
  const daten = { projekt, positionen, vorgaenge, kataloge: catalogSeed() };
  const bauteile = [
    { id: 'hull-wall', kind: 'wall-hull', kg: '330', mengen: mengen({ area: 200 }) },
    { id: 'wall-0', kind: 'wall-inner', kg: '340', mengen: mengen({ area: 30 }) },
  ];
  const betraege = (/** @type {any} */ r) => Object.fromEntries(r.bauteile.map((/** @type {any} */ b) => [b.id, b.betrag]));

  it('with the escalation of the project: every position at its own factor, the total is the chain\'s', () => {
    const r = kostenJeBauteilAusKette(daten, { bauteile });
    // Rohbau 100.000 × 1,043 × 1,19 = 124.117,00; Maler 20.000 × 1,087849 × 1,19 = 25.890,8062
    assert.deepEqual(betraege(r), { 'hull-wall': 124117, 'wall-0': 25890.81 });
    // reserve (12.000 + 605,70) × 1,19 = 15.000,78; surcharge (14.400 + 726,84) × 1,19 = 18.000,94
    assert.deepEqual(r.nicht_zuordenbar.map((z) => [z.schluessel, z.betrag]), [['reserve', 15000.78], ['gu', 18000.94]]);
    assert.equal(r.summe.gesamt, ketteRechnen(daten).schaetzung.gesamt.brutto);
    assert.deepEqual(r.summe, { bauteile: 150007.81, nicht_zuordenbar: 33001.71, gesamt: 183009.52 });
    assert.deepEqual(r.steigerung, { verfuegbar: true, eingerechnet: true, projekt: true, szenario: 'mittel', mehr: 8793.52 });
    assert.ok(Math.abs(r.abweichung) <= 0.02, `rounding only, got ${r.abweichung}`);
  });

  it('switched off in the lens: the amounts at the price level, total 174.216 €', () => {
    const r = kostenJeBauteilAusKette(daten, { bauteile, mitSteigerung: false });
    assert.deepEqual(betraege(r), { 'hull-wall': 119000, 'wall-0': 23800 });
    assert.deepEqual(r.summe, { bauteile: 142800, nicht_zuordenbar: 31416, gesamt: 174216 });
    assert.equal(r.steigerung.eingerechnet, false);
    assert.equal(r.steigerung.mehr, 0);
  });

  it('a project that does not count the escalation in starts without it, the lens can switch it on', () => {
    const ohne = { ...daten, projekt: { ...projekt, preissteigerung: { ...projekt.preissteigerung, aktiv: false } } };
    assert.equal(kostenJeBauteilAusKette(ohne, { bauteile }).summe.gesamt, 174216);
    assert.equal(kostenJeBauteilAusKette(ohne, { bauteile }).steigerung.projekt, false);
    assert.equal(kostenJeBauteilAusKette(ohne, { bauteile, mitSteigerung: true }).summe.gesamt, 183009.52);
  });

  it('net: 104.300 + 21.756,98 on the elements, total 153.789,52', () => {
    const r = kostenJeBauteilAusKette(daten, { bauteile, brutto: false });
    assert.deepEqual(betraege(r), { 'hull-wall': 104300, 'wall-0': 21756.98 });
    assert.equal(r.summe.gesamt, 153789.52);
  });

  it('a contingency item (Bedarfsposition) is on no element and in no sum, like in the estimate', () => {
    const mitBedarf = { ...daten, positionen: [...positionen, { id: 'c', oz: '01.02', trade: 'Rohbau', din276: '331', quantity: 1, unit_price: 5000, kennz: 'Bedarfsposition' }] };
    const r = kostenJeBauteilAusKette(mitBedarf, { bauteile, mitSteigerung: false });
    assert.deepEqual(betraege(r), { 'hull-wall': 119000, 'wall-0': 23800 });
    assert.equal(r.summe.gesamt, 174216);
    assert.deepEqual(r.schaetzung.bedarf, { anzahl: 1, netto: 5000 });
  });
});
