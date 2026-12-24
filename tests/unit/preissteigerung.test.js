// preissteigerung.test.js — price escalation per BoQ position (@core/lib/rules/preissteigerung.js): price level, execution month,
// factor per scenario and every reason for a factor of 1. Numbers calculated by hand (plan 23.12.2026 § 5), project "Prüfmodell A".

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { periodeAus, preisstandFuer, ausfuehrungFuer, preissteigerungKontext, PS_HINWEISE } from '@core/lib/rules/preissteigerung';
import { GRUND } from '@core/lib/rules/preissteigerung';
import { INDEX_HINWEISE, INDEX_ARTEN } from '@core/lib/baupreisindex';
import { englischePaareAlle } from './helpers/woerterbuch.mjs';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';

const kataloge = catalogSeed();
const projekt = { id: 'pa', bauaufgabe: { gebaeudeart: 'efh', massnahme: 'neubau', standard: 'mittel' }, preissteigerung: { aktiv: true, szenario: 'mittel', preisstand: '2026-08' } };
const ROHBAU = { id: 'a', trade: 'Rohbau', din276: '331', quantity: 1, unit_price: 100000 };
const MALER = { id: 'b', trade: 'Malerarbeiten', din276: '345', quantity: 1, unit_price: 20000 };
const vorgaenge = [
  { trade: 'Rohbau', start_date: '2027-06-01', end_date: '2027-10-31' },          // 152 days, middle 16.08.2027
  { trade: 'Malerarbeiten', start_date: '2028-07-01', end_date: '2028-09-30' },   // 91 days, middle 15.08.2028
];
const nah = (/** @type {number} */ a, /** @type {number} */ b, t = 1e-9) => assert.ok(Math.abs(a - b) <= t, `${a} statt ${b}`);
const kontext = (/** @type {any} */ e = {}) => preissteigerungKontext({ projekt, kataloge, vorgaenge, ...e });

describe('periodeAus', () => {
  it('liest die gespeicherten Schreibweisen, Freitext gilt als fehlend', () => {
    assert.equal(periodeAus('2020-11'), '2020-11');
    assert.equal(periodeAus('2026-8'), '2026-08');
    assert.equal(periodeAus('2026-12-23'), '2026-12');
    assert.equal(periodeAus('2026-12-23T10:00:00.000Z'), '2026-12');
    assert.equal(periodeAus('08/2026'), '2026-08');
    assert.equal(periodeAus('17.12.2020'), '2020-12');
    for (const x of ['', null, undefined, 'Frühjahr 2026', '2026', '2026-13', '13/2026']) assert.equal(periodeAus(x), null, String(x));
  });
});

describe('preisstandFuer', () => {
  const markt = { id: 's1', art: 'markt', ep: 42, stand: '2026-05-10' };
  it('1. verknüpfte Schicht; Index-Schicht nimmt ihr Zieldatum', () => {
    assert.deepEqual(preisstandFuer({ preis_schicht_id: 's1' }, { schichten: [markt], projekt }), { periode: '2026-05', quelle: 'schicht', art: 'markt' });
    const index = { id: 's2', art: 'index', stand: '2020-11', basis: { schicht_id: 's0', reihe_id: 'r', von: '2020-11', bis: '2026-02' } };
    assert.equal(preisstandFuer({ preis_schicht_id: 's2' }, { schichten: [index], projekt }).periode, '2026-02');
  });
  it('2. ohne Verknüpfung die aktive Schicht, wenn ihr Preis dem Einheitspreis entspricht', () => {
    const e = { schichten: [markt], projekt, rangfolge: kataloge.PreisRangfolge };
    assert.equal(preisstandFuer({ unit_price: 42.004 }, e).periode, '2026-05');
    assert.deepEqual(preisstandFuer({ unit_price: 45 }, e), { periode: '2026-08', quelle: 'projekt', art: null });
  });
  it('3. Projekt, auch bei unlesbarem Stand der Schicht; 4. nichts', () => {
    assert.equal(preisstandFuer({ preis_schicht_id: 's1' }, { schichten: [{ ...markt, stand: 'Angebot Sommer' }], projekt }).quelle, 'projekt');
    assert.deepEqual(preisstandFuer({}, { projekt: {} }), { periode: null, quelle: null, art: null });
  });
});

describe('ausfuehrungFuer', () => {
  it('1. Vorgänge, die die Position nennen, vor denen des Gewerks', () => {
    const v = [...vorgaenge, { trade: 'Bau', lv_position_ids: ['a'], start_date: '2029-03-01', end_date: '2029-03-03' }];
    assert.deepEqual(ausfuehrungFuer(ROHBAU, { vorgaenge: v }), { periode: '2029-03', von: '2029-03-01', bis: '2029-03-03', quelle: 'position', vorgaenge: 1 });
  });
  it('2. gleiches Gewerk, ohne Groß/Klein und Leerraum; Mitte 16.08.2027', () => {
    assert.deepEqual(ausfuehrungFuer({ trade: ' ROHBAU ' }, { vorgaenge }), { periode: '2027-08', von: '2027-06-01', bis: '2027-10-31', quelle: 'gewerk', vorgaenge: 1 });
  });
  it('2. Leistungsbereich über Nummer oder Namen, nie geraten', () => {
    const v = [{ trade: 'Wände EG', gewerk_lb: '012', start_date: '2027-05-01', end_date: '2027-05-31' }];
    assert.equal(ausfuehrungFuer({ trade: '012 Mauern' }, { vorgaenge: v }).quelle, 'gewerk');
    assert.equal(ausfuehrungFuer({ trade: 'Mauerarbeiten Neubau' }, { vorgaenge: v }).quelle, 'gewerk');
    assert.equal(ausfuehrungFuer({ trade: 'Rohbau' }, { vorgaenge: v }).quelle, null);
    assert.equal(ausfuehrungFuer({ trade: '' }, { vorgaenge: [{ trade: '', start_date: '2027-05-01', end_date: '2027-05-31' }] }).quelle, null);
  });
  it('nach Dauer gewichtet: 60 Tage um 02.06. und 120 Tage um 31.10. → 02.06. + 151 × 120/180 = 10.09.2027', () => {
    const v = [{ trade: 'X', start_date: '2027-05-03', end_date: '2027-07-02' }, { trade: 'X', start_date: '2027-09-01', end_date: '2027-12-30' }];
    assert.deepEqual(ausfuehrungFuer({ trade: 'x' }, { vorgaenge: v }), { periode: '2027-09', von: '2027-05-03', bis: '2027-12-30', quelle: 'gewerk', vorgaenge: 2 });
  });
  it('Ist-Daten vor Plandaten; Beginn nach dem geplanten Ende behält die geplante Dauer', () => {
    const p = { trade: 'X', start_date: '2027-01-01', end_date: '2027-01-31' };
    assert.deepEqual([ausfuehrungFuer({ trade: 'X' }, { vorgaenge: [{ ...p, ist_beginn: '2027-03-01', ist_ende: '2027-04-30' }] })].map((r) => [r.von, r.bis])[0], ['2027-03-01', '2027-04-30']);
    assert.deepEqual([ausfuehrungFuer({ trade: 'X' }, { vorgaenge: [{ ...p, ist_beginn: '2027-03-01' }] })].map((r) => [r.von, r.bis])[0], ['2027-03-01', '2027-03-31']);
  });
  it('Sammelvorgänge und Vorgänge ohne gültige Daten bleiben außen vor', () => {
    const v = [
      { trade: 'X', planner_gliederung: '1', start_date: '2027-01-01', end_date: '2029-12-31' },
      { trade: 'X', planner_gliederung: '1.2', start_date: '2027-05-01', end_date: '2027-05-31' },
      { trade: 'X', planner_gliederung: '10', start_date: '2027-05-01', end_date: '2027-05-31' },
      { trade: 'X', start_date: null, end_date: '2030-01-01' }, { trade: 'X', start_date: '2030-02-01', end_date: '2030-01-01' },
    ];
    assert.deepEqual(ausfuehrungFuer({ trade: 'X' }, { vorgaenge: v }), { periode: '2027-05', von: '2027-05-01', bis: '2027-05-31', quelle: 'gewerk', vorgaenge: 2 });
  });
  it('3. Projektmitte: 01.04.2027–31.10.2028 = 579 Tage → 15.01.2028; 4. Fertigstellung allein reicht nicht', () => {
    const r = ausfuehrungFuer({ trade: 'Dach' }, { vorgaenge, projekt: { start_date: '2027-04-01', completion_date: '2028-10-31' } });
    assert.deepEqual(r, { periode: '2028-01', von: '2027-04-01', bis: '2028-10-31', quelle: 'projekt', vorgaenge: 0 });
    assert.equal(ausfuehrungFuer({ trade: 'Dach' }, { projekt: { completion_date: '2028-10-31' } }).periode, null);
  });
});

describe('preissteigerungKontext: Prüfmodell A', () => {
  it('Faktoren Rohbau 08/2026 → 08/2027 und Maler 08/2026 → 08/2028', () => {
    const k = kontext();
    assert.deepEqual([k.aktiv, k.szenario, k.eingebaut, k.reihe.index_art, k.hinweise], [true, 'mittel', false, 'wohngebaeude', []]);
    const r = k.fuer(ROHBAU), m = k.fuer(MALER);
    assert.equal(r.grund, null);
    nah(r.faktor.niedrig, 1.027); nah(r.faktor.mittel, 1.043); nah(r.faktor.hoch, 1.055);
    nah(m.faktor.niedrig, 1.052675); // 1,027 × 1,025
    nah(m.faktor.mittel, 1.087849);  // 1,043²
    nah(m.faktor.hoch, 1.113025);    // 1,055²
    assert.equal(k.fuer(ROHBAU), r, 'je Position nur einmal gerechnet');
  });
  it('Ausführung 02/2028: Mitte zwischen 147,7931 und 154,1482 → 150,97065 / 141,7 = 1,065425', () => {
    const k = kontext({ vorgaenge: [{ trade: 'Rohbau', start_date: '2028-02-01', end_date: '2028-02-28' }] });
    nah(k.fuer(ROHBAU).faktor.mittel, 1.065425, 1e-6);
  });
});

describe('Gründe für Faktor 1', () => {
  const grund = (/** @type {any} */ p, /** @type {any} */ e = {}) => {
    const r = kontext(e).fuer(p);
    if (r.grund) assert.deepEqual(r.faktor, { niedrig: 1, mittel: 1, hoch: 1 });
    return r.grund;
  };
  it('KG 100 und 700 ausgenommen, KG 200–600 und ohne Kostengruppe nicht', () => {
    assert.equal(grund({ ...ROHBAU, din276: '110' }), 'kg_ausgenommen');
    assert.equal(grund({ ...ROHBAU, din276: '730' }), 'kg_ausgenommen');
    for (const kg of ['212', '442', '531', '610', '', null]) assert.equal(grund({ ...ROHBAU, din276: kg }), null, String(kg));
  });
  it('beauftragt: Vertrag, Nachtrag, Schlussrechnung, im Vertrag enthalten, Ausschreibung mit Zuschlag', () => {
    for (const art of ['vertrag', 'nachtrag', 'schlussrechnung']) {
      assert.equal(grund({ ...ROHBAU, preis_schicht_id: 's' }, { schichten: [{ id: 's', position_id: 'a', art, ep: 100000 }] }), 'beauftragt', art);
      assert.equal(grund({ ...ROHBAU, preis_art: art }), 'beauftragt');
    }
    assert.equal(grund({ ...ROHBAU, im_vertrag_enthalten: true }), 'beauftragt');
    assert.equal(grund(ROHBAU, { ausschreibungen: [{ status: 'awarded', awarded_bid_id: 'x', position_ids: ['a'] }] }), 'beauftragt');
    assert.equal(grund(ROHBAU, { ausschreibungen: [{ status: 'open', position_ids: ['a'] }] }), null);
  });
  it('Preisstand fehlt, Termin fehlt, Ausführung im Monat des Preisstands oder davor', () => {
    const ohneStand = { ...projekt, preissteigerung: { aktiv: true } };
    assert.equal(grund(ROHBAU, { projekt: ohneStand }), 'preisstand_fehlt');
    assert.equal(grund(ROHBAU, { vorgaenge: [] }), 'termin_fehlt');
    assert.equal(grund(ROHBAU, { vorgaenge: [{ trade: 'Rohbau', start_date: '2026-08-10', end_date: '2026-08-20' }] }), 'vor_preisstand');
    assert.equal(grund(ROHBAU, { vorgaenge: [{ trade: 'Rohbau', start_date: '2025-01-10', end_date: '2025-02-20' }] }), 'vor_preisstand');
  });
  it('Reihe nicht berechenbar', () => {
    const kaputt = { Preisindexreihe: [{ index_art: 'wohngebaeude', punkte: [{ periode: '2026-08', wert: 100 }, { periode: '2020-01', wert: 0 }] }] };
    // 08/2019 lies before the first point: the edge value 0 cannot be divided by
    assert.equal(grund(ROHBAU, { kataloge: kaputt, projekt: { ...projekt, preissteigerung: { preisstand: '2019-08' } } }), 'reihe_fehlt');
  });
});

describe('Hinweise', () => {
  it('Preisstand vor dem ersten Punkt wird geklemmt und gemeldet', () => {
    const r = kontext({ projekt: { ...projekt, preissteigerung: { preisstand: '2015-01' } } }).fuer(ROHBAU);
    assert.equal(r.geklemmt, true);
    nah(r.faktor.mittel, (141.7 * 1.043) / 90.9);
  });
  it('Katalog ohne amtliche Reihe: mitgelieferte Reihe mit Hinweis; Reihe ohne Szenarien wird genannt', () => {
    assert.ok(kontext({ kataloge: {} }).hinweise.includes(PS_HINWEISE.eingebaut));
    const eigen = { Preisindexreihe: [{ index_art: 'wohngebaeude', punkte: [{ periode: '2026-08', wert: 100 }, { periode: '2027-08', wert: 110, prognose: true }] }] };
    const k = kontext({ kataloge: eigen });
    assert.ok(k.hinweise.includes(PS_HINWEISE.ohneSzenarien));
    nah(k.fuer(ROHBAU).faktor.niedrig, 1.1);
  });
  it('ohne Angaben nicht eingerechnet, Szenario mittel', () => {
    const k = preissteigerungKontext({ projekt: null });
    assert.deepEqual([k.aktiv, k.szenario], [false, 'mittel']);
  });
});

describe('Texte, die über Variablen zu t() kommen', () => {
  it('haben alle einen englischen Eintrag', () => {
    const da = new Set(englischePaareAlle().map(([k]) => k));
    const fehlt = [...Object.values(GRUND), ...Object.values(PS_HINWEISE), ...INDEX_HINWEISE, ...Object.values(INDEX_ARTEN), 'Position', 'Positionen', 'netto',
      'Bauzeitenplan (Position)', 'Bauzeitenplan (Gewerk)', 'Mitte der Bauzeit des Projekts [Annahme]'].filter((x) => !da.has(x));
    assert.deepEqual(fehlt, []);
  });
});
