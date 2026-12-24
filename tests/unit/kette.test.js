// kette.test.js — the one calculation of the document chain (@ava/lib/kette.js) on "Prüfmodell A" of the plan of 23.12.2026 § 5: every
// number calculated by hand, unrounded, rounded to cents only at the end. Also: nothing changes while the escalation is not counted in.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ketteRechnen, preissteigerungJeGewerk, steigerungText } from '@ava/lib/kette';
import { kostenschaetzungAusLv, zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';
import { sparpaketeRechnen, sparplanAusProjekt } from '@ava/lib/sparpakete';
import { lvDruckHtml } from '@ava/lib/lvDruck';
import { kostenseiteHtml, blattFuerBaustein } from '@ava/lib/kostenseite';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';

const kataloge = catalogSeed();
const positionen = [
  { id: 'a', oz: '01.01', trade: 'Rohbau', short_text: 'Rohbau', din276: '331', quantity: 1, unit_price: 100000, ust_satz: 0.19 },
  { id: 'b', oz: '02.01', trade: 'Malerarbeiten', short_text: 'Maler', din276: '345', quantity: 1, unit_price: 20000, ust_satz: 0.19 },
];
const vorgaenge = [
  { trade: 'Rohbau', start_date: '2027-06-01', end_date: '2027-10-31' },
  { trade: 'Malerarbeiten', start_date: '2028-07-01', end_date: '2028-09-30' },
];
const projekt = {
  id: 'pa', name: 'Prüfmodell A', bauaufgabe: { gebaeudeart: 'efh', massnahme: 'neubau', standard: 'mittel' },
  kosten_zuschlaege: { reserve_satz: 0.1, reserve_ohne_kg: ['442'], gu_satz: 0.12, ust_satz: 0.19 },
  sparpakete: { deckel_brutto: 180000, bausteine: [{ id: 'P1', titel: 'Maler später', aenderungen: [{ oz: '02.01', quantity: 0 }] }], pakete: [{ id: 'S1', titel: 'S1', bausteine: ['P1'] }] },
  preissteigerung: { aktiv: true, szenario: 'mittel', preisstand: '2026-08' },
};
const daten = { projekt, positionen, vorgaenge, kataloge };
const mit = (/** @type {any} */ ps) => ({ ...daten, projekt: { ...projekt, preissteigerung: ps } });

describe('Prüfmodell A, Kostenschätzung', () => {
  const k = ketteRechnen(daten).schaetzung;
  it('zum Preisstand wie bisher: 120.000 + 12.000 + 14.400 = 146.400; USt 27.816; brutto 174.216', () => {
    assert.deepEqual([k.lv_netto, k.reserve.netto, k.gu.netto, k.netto, k.ust, k.brutto], [120000, 12000, 14400, 146400, 27816, 174216]);
  });
  it('Mehrbeträge je Szenario', () => {
    const ps = k.preissteigerung; assert.ok(ps);
    // low:    100.000 × 0,027 + 20.000 × 0,052675 = 2.700 + 1.053,50; × 10 % = 375,35; × 12 % = 450,42; × 19 % of 4.579,27 = 870,06
    assert.deepEqual(ps.je.niedrig, { positionen: 3753.5, reserve: 375.35, gu: 450.42, netto: 4579.27, ust: 870.06, brutto: 5449.33, netto_200_600: 4128.85 });
    // medium: 100.000 × 0,043 + 20.000 × 0,087849 = 4.300 + 1.756,98
    assert.deepEqual(ps.je.mittel, { positionen: 6056.98, reserve: 605.7, gu: 726.84, netto: 7389.52, ust: 1404.01, brutto: 8793.52, netto_200_600: 6662.68 });
    // high:   100.000 × 0,055 + 20.000 × 0,113025 = 5.500 + 2.260,50
    assert.deepEqual(ps.je.hoch, { positionen: 7760.5, reserve: 776.05, gu: 931.26, netto: 9467.81, ust: 1798.88, brutto: 11266.69, netto_200_600: 8536.55 });
    assert.equal(ps.fortgeschrieben, 2);
    assert.deepEqual(ps.nicht, []);
  });
  it('Gesamt mittel 183.009,52 mit Spanne 179.665,33 bis 185.482,69', () => {
    assert.deepEqual(k.gesamt, { netto: 153789.52, ust: 29220.01, brutto: 183009.52, netto_200_600_mit_reserve: 138662.68, spanne: { niedrig: 179665.33, hoch: 185482.69 } });
    assert.equal(ketteRechnen(mit({ aktiv: true, szenario: 'niedrig', preisstand: '2026-08' })).schaetzung.gesamt.brutto, 179665.33);
    assert.equal(ketteRechnen(mit({ aktiv: true, szenario: 'hoch', preisstand: '2026-08' })).schaetzung.gesamt.brutto, 185482.69);
  });
  it('Angaben der Zeile', () => {
    assert.ok(k.preissteigerung);
    assert.equal(steigerungText(k.preissteigerung), 'Preisstand 08/2026 → Ausführung 06/2027–09/2028, Wohngebäude, mittel');
  });
});

describe('Prüfmodell A, Sparpakete gegen 180.000 € brutto', () => {
  const r = ketteRechnen(daten).pakete;
  it('Entwurf 3.009,52 über der Grenze, zum Preisstand noch darunter', () => {
    assert.deepEqual([r.basis.brutto, r.basis.zum_deckel, r.basis.brutto_preisstand], [183009.52, 3009.52, 174216]);
    assert.deepEqual(r.basis.spanne, { niedrig: 179665.33, hoch: 185482.69 });
  });
  it('Paket „Maler später“: (122.000 + 4.300 × 1,22) × 1,19 = 151.422,74; Ersparnis 31.586,78; 28.577,26 unter der Grenze', () => {
    const [p] = r.pakete;
    assert.deepEqual([p.brutto, p.ersparnis_brutto, p.zum_deckel, p.unter_deckel], [151422.74, 31586.78, -28577.26, true]);
  });
  it('derselbe Betrag wie in der Kostenschätzung, in jedem Szenario', () => {
    for (const szenario of ['niedrig', 'mittel', 'hoch']) {
      const k = ketteRechnen(mit({ aktiv: true, szenario, preisstand: '2026-08' }));
      assert.equal(k.pakete.basis.brutto, k.schaetzung.gesamt.brutto);
    }
  });
  it('neuer Einheitspreis im Baustein behält den Preisstand der Schicht seiner Position', () => {
    // layer of 08/2027 = execution month: factor 1. The changed price 90.000 no longer equals the layer, it must stay at factor 1
    const schichten = [{ id: 's', position_id: 'a', art: 'markt', ep: 100000, stand: '2027-08' }];
    const plan = { bausteine: [{ id: 'P1', titel: 'x', aenderungen: [{ oz: '01.01', unit_price: 90000 }] }], pakete: [{ id: 'S1', titel: 'x', bausteine: ['P1'] }] };
    const k = ketteRechnen({ ...daten, schichten, projekt: { ...projekt, sparpakete: plan } });
    // (90.000 + 20.000 × 1,087849) × 1,22 × 1,19 = 111.756,98 × 1,4518
    assert.equal(k.pakete.pakete[0].brutto, 162248.78);
  });
});

describe('nicht eingerechnet: keine Summe ändert sich', () => {
  const zuschlaege = zuschlaegeAusProjekt(projekt), plan = sparplanAusProjekt(projekt);
  const alt = kostenschaetzungAusLv({ positionen, zuschlaege });
  for (const [name, ps] of /** @type {Array<[string, any]>} */ ([['Feld fehlt', undefined], ['aktiv false', { aktiv: false, szenario: 'hoch', preisstand: '2026-08' }]])) {
    it(name, () => {
      const k = ketteRechnen(mit(ps));
      assert.equal(k.schaetzung.gesamt.brutto, 174216);
      assert.deepEqual(k.schaetzung.gesamt, alt.gesamt);
      assert.deepEqual(k.pakete.pakete, sparpaketeRechnen({ positionen, zuschlaege, plan }).pakete);
      assert.equal(k.pakete.basis.zum_deckel, -5784);
    });
  }
  it('die Vorschau ist trotzdem gerechnet', () => {
    const k = ketteRechnen(mit({ aktiv: false, preisstand: '2026-08' })).schaetzung;
    assert.equal(k.preissteigerung?.aktiv, false);
    assert.equal(k.preissteigerung?.je.mittel.brutto, 8793.52);
  });
  it('Projekt ohne Termine: alte Summe, Grund mit Anzahl und Betrag', () => {
    const k = ketteRechnen({ ...daten, vorgaenge: [] }).schaetzung;
    assert.equal(k.gesamt.brutto, 174216);
    assert.deepEqual(k.preissteigerung?.nicht, [{ grund: 'termin_fehlt', anzahl: 2, netto: 120000 }]);
    assert.equal(k.preissteigerung?.fortgeschrieben, 0);
  });
});

describe('Sonderfälle', () => {
  it('KG 442, 10.000 €, 0 % USt: 430,00 + GU 51,60, USt nur auf GU 9,80, brutto 491,40', () => {
    const p = [{ id: 'pv', trade: 'Rohbau', din276: '442', quantity: 1, unit_price: 10000, ust_satz: 0 }];
    assert.deepEqual(ketteRechnen({ ...daten, positionen: p }).schaetzung.preissteigerung?.je.mittel, { positionen: 430, reserve: 0, gu: 51.6, netto: 481.6, ust: 9.8, brutto: 491.4, netto_200_600: 430 });
  });
  it('Rohbau beauftragt: Mehrbetrag nur Maler 1.756,98, Kennung mit 1 Position und 100.000 €', () => {
    const schichten = [{ id: 's', position_id: 'a', art: 'vertrag', ep: 100000, stand: '2026-10' }];
    const ps = ketteRechnen({ ...daten, schichten, positionen: [{ ...positionen[0], preis_schicht_id: 's' }, positionen[1]] }).schaetzung.preissteigerung;
    assert.equal(ps?.je.mittel.positionen, 1756.98);
    assert.deepEqual(ps?.nicht, [{ grund: 'beauftragt', anzahl: 1, netto: 100000 }]);
  });
  it('je Gewerk Zeitraum, Quelle und Faktor', () => {
    const [r, m] = preissteigerungJeGewerk({ positionen, preissteigerung: ketteRechnen(daten).preissteigerung });
    assert.deepEqual([r.gewerk, r.netto, r.von, r.bis, r.quellen, r.preisstaende, r.gruende], ['Rohbau', 100000, '2027-06-01', '2027-10-31', ['gewerk'], ['2026-08'], []]);
    assert.ok(Math.abs(r.faktor.mittel - 1.043) < 1e-9);
    assert.ok(Math.abs(m.faktor.hoch - 1.113025) < 1e-9);
  });
});

describe('Druck: derselbe Bruttobetrag in allen Ausgaben', () => {
  const k = ketteRechnen(daten);
  const druck = (/** @type {typeof k} */ x, /** @type {any} */ d) => ({
    lv: lvDruckHtml({ projekt: d.projekt, positionen, zuschlaege: x.zuschlaege, preissteigerung: x.preissteigerung, stand: '23.12.2026' }),
    seite: kostenseiteHtml({ projekt: d.projekt, positionen, zuschlaege: x.zuschlaege, preissteigerung: x.preissteigerung, stand: '23.12.2026' }),
  });
  it('183.010 €, eigene Zeile mit Angaben, Spanne, Quelle und Lizenz', () => {
    const { lv, seite } = druck(k, daten);
    assert.ok(lv.includes('183.009,52 €') && seite.includes('183.010 €'));   // the BoQ print in cents, the clients' page in whole euros
    for (const html of [lv, seite]) {
      for (const t of ['Preissteigerung bis Ausführung', 'Preisstand 08/2026 → Ausführung 06/2027–09/2028, Wohngebäude, mittel',
        'Statistisches Bundesamt', 'Abruf 23.12.2026', 'Datenlizenz Deutschland', 'Annahme: Mittel der letzten vier Jahresraten', 'keine Zusage']) assert.ok(html.includes(t), t);
      assert.ok(!html.includes('[ASSUMED]'));
      assert.ok(!html.includes('nicht enthalten.'));
    }
    assert.ok(lv.includes('179.665,33 € – 185.482,69 €'), 'Spanne brutto');
    assert.ok(lv.includes('7.389,52 €') && lv.includes('niedrig 4.579,27 € bis hoch 9.467,81 €'));   // net line
    assert.ok(lv.includes('12.000,00 €') && lv.includes('14.400,00 €'), 'Reserve und GU-Zuschlag bleiben zum Preisstand');
    assert.ok(seite.includes('174.216 €') && seite.includes('8.794 €'), 'Kostenseite brutto');
    assert.ok(seite.includes('151.423 €') && seite.includes('-28.577 €'), 'Paket S1 gegen die Grenze');
  });
  it('nicht eingerechnet: alte Summe und der Satz „nicht enthalten“', () => {
    const d = mit(undefined), { lv, seite } = druck(ketteRechnen(d), d);
    for (const html of [lv, seite]) {
      assert.ok(/174\.216(,00)? €/.test(html) && html.includes('Preissteigerung bis zur Ausführung nicht enthalten.'));
      assert.ok(!html.includes('Preissteigerung bis Ausführung'));
    }
  });
  it('eingerechnet, aber ohne Termine: nicht enthalten, mit Grund, Anzahl und Betrag', () => {
    const d = { ...daten, vorgaenge: [] }, { lv } = druck(ketteRechnen(d), d);
    assert.ok(lv.includes('nicht enthalten.') && lv.includes('Termin fehlt') && lv.includes('2 Positionen, 120.000 € netto'));
  });
  it('Blatt: Preis zum Preisstand 23.800 €, darunter fortgeschrieben 23.800 × 1,087849 = 25.891 €', () => {
    const b = { titel: 'Regal', aenderungen: [{ oz: '02.01', quantity: 0 }], blatt: { art: 'schrank', breite: 2, tiefe: 0.3, hoehe: 2 } };
    const svg = blattFuerBaustein(b, positionen, 0.19, k.preissteigerung) || '';
    assert.ok(svg.includes('23.800 €') && svg.includes('bis zur Ausführung 08/2028: 25.891 € (Szenario mittel)'));
    assert.ok(!(blattFuerBaustein(b, positionen, 0.19) || '').includes('Ausführung'));
    // the longest line (about 90 characters of 10 px text) fits into the drawing; it was cut off at the right edge
    const zeile = Math.max(...[...svg.matchAll(/font-size="10" fill="currentColor">([^<]+)</g)].map((m) => m[1].length));
    assert.ok(Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1]) > zeile * 5.5, 'Textbreite');
  });
});

describe('aktueller Entwurf (Basis des Sparplans): eine Zahl in allen Gliedern', () => {
  // Rohbau 100 m² × 1.000 € → 95 m² in the design. Without escalation: LV (100.000 + 20.000) × 1,22 × 1,19 = 174.216;
  // design (95.000 + 20.000) × 1,4518 = 166.957; difference −5.000 × 1,4518 = −7.259
  const lv = [{ ...positionen[0], quantity: 100, unit: 'm²', unit_price: 1000 }, positionen[1]];
  const p = { ...projekt, preissteigerung: undefined, sparpakete: { ...projekt.sparpakete, basis: [{ oz: '01.01', quantity: 95 }] } };
  const k = ketteRechnen({ ...daten, projekt: p, positionen: lv });
  it('Kostenschätzung, Sparpakete, LV-Druck, Kostenseite: 166.957 €', () => {
    assert.deepEqual([k.schaetzung.gesamt.brutto, k.pakete.basis.brutto, k.entwurf.differenz_brutto], [166957, 166957, -7259]);
    const druckLv = lvDruckHtml({ projekt: p, positionen: k.entwurf.positionen, geaendert: k.entwurf.geaendert, zuschlaege: k.zuschlaege, preissteigerung: k.preissteigerung });
    assert.ok(druckLv.includes('166.957,00 €') && druckLv.includes('LV: 100 m²') && druckLv.includes('Eine Position weicht'));
    const seite = kostenseiteHtml({ projekt: p, positionen: k.entwurf.positionen, zuschlaege: k.zuschlaege, preissteigerung: k.preissteigerung });
    assert.ok(seite.includes('166.957 €') && !seite.includes('174.216'));
  });
  it('das LV selbst bleibt unverändert, der Preisstand der Position gilt weiter', () => {
    assert.equal(lv[0].quantity, 100);
    const [neu] = k.entwurf.positionen;
    assert.equal(k.entwurf.geaendert.get(neu), lv[0]);
    assert.equal(k.preissteigerung.fuer(neu), k.preissteigerung.fuer(lv[0]));
  });
  it('das Blatt zeigt den Preis des Entwurfs: 95 × 1.000 × 1,19 = 113.050 €', () => {
    const b = { titel: 'Regal', aenderungen: [{ oz: '01.01', quantity: 0 }], blatt: { art: 'schrank', breite: 2, tiefe: 0.3, hoehe: 2 } };
    assert.ok((blattFuerBaustein(b, k.entwurf.positionen, 0.19) || '').includes('113.050 €'));
  });
});

describe('doppelte OZ', () => {
  const zwei = [{ id: 'x', oz: '03.01', din276: '500', quantity: 1, unit_price: 1000 }, { id: 'y', oz: '03.01', din276: '500', quantity: 1, unit_price: 5000 }];
  const rechne = (/** @type {any} */ a) => ketteRechnen({ projekt: { sparpakete: { bausteine: [{ id: 'P1', titel: 'x', aenderungen: [a] }], pakete: [] } }, positionen: zwei }).pakete.bausteine[0];
  it('ohne Position: gemeldet, nichts geändert', () => {
    assert.deepEqual(rechne({ oz: '03.01', quantity: 0 }), { id: 'P1', titel: 'x', ersparnis_brutto: 0, fehlende_oz: [], mehrdeutige_oz: ['03.01'] });
  });
  it('mit position_id: genau diese, 5.000 × 1,19 = 5.950', () => {
    assert.equal(rechne({ position_id: 'y', oz: '03.01', quantity: 0 }).ersparnis_brutto, 5950);
  });
  it('position_id eines gelöschten Satzes: die OZ gilt', () => {
    const r = ketteRechnen({ projekt: { sparpakete: { bausteine: [{ id: 'P1', titel: 'x', aenderungen: [{ position_id: 'weg', oz: '1', quantity: 0 }] }], pakete: [] } }, positionen: [{ id: 'n', oz: '1', din276: '500', quantity: 1, unit_price: 100 }] });
    assert.equal(r.pakete.bausteine[0].ersparnis_brutto, 119);
  });
});

it('das Beispiel alter Fassungen (OZ 000.00) wird nicht gerechnet und nicht gedruckt', () => {
  const p = { name: 'Prüfmodell A', sparpakete: { bausteine: [{ id: 'P1', titel: 'Beispiel: Position später', aenderungen: [{ oz: '000.00', quantity: 0 }] }], pakete: [{ id: 'S1', titel: 'S1', bausteine: ['P1'] }] } };
  assert.deepEqual(sparplanAusProjekt(p).bausteine, []);
  const html = kostenseiteHtml({ projekt: p, positionen, zuschlaege: zuschlaegeAusProjekt(p) });
  assert.ok(!html.includes('Beispiel') && !html.includes('000.00'));
});
