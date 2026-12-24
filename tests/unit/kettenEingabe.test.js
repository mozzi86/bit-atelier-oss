// kettenEingabe.test.js — typed and stored numbers of the document chain (plan 23.12.2026, parts B1 and B2): zahlEingabe.js, lvWerte.js,
// kostenZuschlaege.js, the draft rule of useEntwurf.js, and the estimate with contingency items, VAT notations and missing prices.
// Every amount is calculated by hand.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { zahlLesen, zahlSchreiben } from '@core/lib/zahlEingabe';
import { istBedarfsposition, ohnePreis, positionBrutto, positionNetto, ustSatz, zahl } from '@core/lib/lvWerte';
import { reserveVorgabe, zuschlaegeAusProjekt, zuschlaegeZumSpeichern } from '@core/lib/kostenZuschlaege';
import { entwurfStand } from '@core/lib/useEntwurf';
import { kanonisch } from '@core/lib/csg/basisHash';
import { kostenschaetzungAusLv } from '@ava/lib/kostenschaetzungLv';
import { kostenJeKg } from '@ava/lib/kostenJeKg';
import { lvDruckHtml } from '@ava/lib/lvDruck';
import { FORM_FEHLER, LEERER_PLAN, planAlsForm, planPatch, reserveText, saetzeAlsForm, saetzePatch, steigerungAlsForm, steigerungPatch, unterlagenAlsForm, unterlagenPatch } from '@ava/lib/kettenFormulare';
import { blattFuerBaustein } from '@ava/lib/kostenseite';
import { schrankBlatt } from '@core/lib/druck/isoSkizze';

describe('zahlLesen: getippte Zahlen', () => {
  for (const [text, soll] of /** @type {Array<[string, number|null]>} */ ([['12,5', 12.5], ['0,5', 0.5], [',5', 0.5], ['850.000', 850000], ['1.234,56', 1234.56], ['1.234.567', 1234567],
    ['12.5', 12.5], ['0.125', 0.125], ['1234.567', 1234.567], ['12,', 12], [' 1 200,50 € ', 1200.5], ['12 %', 12], ['0', 0], ['-3', -3], ['', null], ['   ', null]])) {
    it(`"${text}" → ${soll}`, () => assert.equal(zahlLesen(text), soll));
  }
  it('ungültig bleibt ungültig', () => { for (const s of ['abc', '1,2,3', '12x', '1.23.4', '1,234.56', '-']) assert.ok(Number.isNaN(zahlLesen(s)), s); });
  it('zeichenweise getippt: kein Zwischenstand verändert den Text, das Ergebnis stimmt', () => {
    // the field keeps the text; only the last state is read. The old code turned "12," into 12 and lost the comma
    let text = '';
    for (const c of '1.234,56') text += c;
    assert.equal(zahlLesen(text), 1234.56);
  });
  it('schreiben und wieder lesen', () => { for (const n of [0, 12.5, 850000, 1.234, 0.001]) assert.equal(zahlLesen(zahlSchreiben(n)), n); assert.equal(zahlSchreiben(null), ''); });
});

describe('lvWerte: gespeicherte Werte', () => {
  it('Zahl: JSON-Schreibweise zuerst, dann deutsch', () => { assert.deepEqual(['12.345', '12,5', '1.234,56', 7, '', null, 'x'].map(zahl), [12.345, 12.5, 1234.56, 7, null, null, null]); });
  it('USt: null, 7, "7", 19, 0,19, 0', () => { assert.deepEqual([null, '', 7, '7', 19, 0.19, 0, '0', -1].map((v) => ustSatz(v, 0.19)), [0.19, 0.19, 0.07, 0.07, 0.19, 0.19, 0, 0, 0.19]); });
  it('Betrag: 4.200 kg × 1,45 € = 6.090 €; brutto 7 % = 6.516,30 €', () => {
    const p = { quantity: 4200, unit_price: '1,45', ust_satz: 7 };
    assert.equal(positionNetto(p), 6090);
    assert.ok(Math.abs(positionBrutto(p, 0.19) - 6516.3) < 1e-9);
  });
  it('ohne Preis: null, nicht 0 €; Menge 0 zählt nicht', () => { assert.deepEqual([ohnePreis({ quantity: 5, unit_price: null }), ohnePreis({ quantity: 5, unit_price: 0 }), ohnePreis({ quantity: 0 })], [true, false, false]); });
  it('Bedarfsposition an allen drei Kennungen', () => { assert.deepEqual(['Bedarfsposition', 'Eventualposition', 'WithoutTotal', 'N', null].map((kennz) => istBedarfsposition({ kennz })), [true, true, true, false, false]); });
});

describe('Kostenschätzung mit Bedarfsposition, Prozent-USt und offenem Preis', () => {
  const lv = [
    { id: '1', oz: '1', trade: 'Rohbau', din276: '331', quantity: '12,5', unit: 'm³', unit_price: 400, ust_satz: null },   // 5.000
    { id: '2', oz: '2', trade: 'Außen', din276: '222', quantity: 1, unit_price: 1000, ust_satz: 7 },                       // 1.000 at 7 %
    { id: '3', oz: '3', trade: 'Rohbau', din276: '331', quantity: 1, unit_price: 3000, kennz: 'Bedarfsposition' },
    { id: '4', oz: '4', trade: 'Rohbau', din276: '331', short_text: 'Stahl', quantity: 50, unit: 'kg', unit_price: null },
    { id: '5', oz: '5', trade: 'Außen', din276: '522', quantity: 4200, unit: 'kg', unit_price: 1.45, ust_satz: 0.19 },     // 6.090
  ];
  const k = kostenschaetzungAusLv({ positionen: lv, zuschlaege: zuschlaegeAusProjekt(null) });
  it('Summe ohne Bedarfsposition, Reserve und GU ebenso', () => {
    // net 5.000 + 1.000 + 6.090 = 12.090; reserve 500; GU 600; total 13.190
    assert.deepEqual([k.lv_netto, k.reserve.netto, k.gu.netto, k.netto, k.bedarf, k.ohne_preis], [12090, 500, 600, 13190, { anzahl: 1, netto: 3000 }, 1]);
    // VAT: 5.000 × 0,19 + 1.000 × 0,07 + 6.090 × 0,19 + 1.100 × 0,19 = 950 + 70 + 1.157,10 + 209 = 2.386,10
    assert.deepEqual([k.ust, k.brutto], [2386.1, 15576.1]);
  });
  it('Druck: Cent, „offen“, Bedarf mit eigener Summe', () => {
    const html = lvDruckHtml({ projekt: { name: 'Prüfmodell A' }, positionen: lv, zuschlaege: zuschlaegeAusProjekt(null) });
    for (const t of ['1,45 €', '6.090,00 €', '15.576,10 €', '>offen<', 'Bedarfsposition, nicht in der Summe', '(3.000,00 €)', '1 Position hat noch keinen Einheitspreis', '1 Bedarfsposition (3.000,00 € netto) ist nicht']) assert.ok(html.includes(t), t);
    assert.ok(html.includes('<td colspan="5">Rohbau</td><td class="r">5.000,00 €</td>'));
  });
  it('Kosten je KG zählen sie nicht mit, Gemessenes einer Bedarfsposition schon als abgerechnet', () => {
    assert.equal(kostenJeKg({ positions: lv }).find((z) => z.kg === '331')?.budget, 5000);
    const z = kostenJeKg({ positions: lv, tenders: [{ status: 'awarded', awarded_bid_id: 'b', position_ids: ['3'] }], bids: [{ id: 'b', line_items: [{ position_id: '3', unit_price: 2500 }] }],
      measurements: [{ position_id: '3', quantity: 1 }] }).find((x) => x.kg === '331');
    assert.deepEqual([z?.budget, z?.vergabe, z?.abgerechnet], [5000, 0, 2500]);
  });
  it('Blatt: USt null = 19 %, 7 = 7 %, ohne Preis „offen“', () => {
    const b = { titel: 'x', aenderungen: [{ oz: '1', quantity: 0 }], blatt: { art: 'schrank', breite: 1, tiefe: 0.5, hoehe: 2 } };
    const preis = (/** @type {any} */ o) => blattFuerBaustein(b, [{ oz: '1', quantity: 1, unit_price: 1000, ...o }], 0.19) || '';
    assert.ok(preis({ ust_satz: null }).includes('1.190 €'));
    assert.ok(preis({ ust_satz: 7 }).includes('1.070 €'));
    assert.ok(preis({ unit_price: null }).includes('Preis offen'));
  });
  it('Regal mit 0 Böden: keine NaN-Koordinaten', () => { assert.ok(!schrankBlatt({ titel: 'x', breite: 1, tiefe: 0.5, hoehe: 2, boeden: 0, offen: true }).includes('NaN')); });
});

describe('Reserve: nur gespeichert, wenn sie von der Vorgabe abweicht', () => {
  const p = (/** @type {string} */ massnahme, /** @type {any} */ kosten_zuschlaege) => ({ bauaufgabe: { gebaeudeart: 'efh', massnahme, standard: 'mittel' }, kosten_zuschlaege });
  it('Neubau → Sanierung → Neubau, dazwischen nur der GU-Satz gespeichert: wieder 10 %', () => {
    const sanierung = p('sanierung');
    const z = zuschlaegeAusProjekt(sanierung);
    assert.deepEqual([z.reserve_satz, z.reserve_quelle], [0.2, 'bauaufgabe']);
    const gespeichert = zuschlaegeZumSpeichern({ ...z, gu_satz: 0.15 }, sanierung);
    assert.ok(!('reserve_satz' in gespeichert));
    const neu = zuschlaegeAusProjekt(p('neubau', gespeichert));
    assert.deepEqual([neu.reserve_satz, neu.gu_satz, neu.reserve_quelle], [0.1, 0.15, 'bauaufgabe']);
  });
  it('ein eigener Satz bleibt', () => {
    const g = zuschlaegeZumSpeichern({ ...zuschlaegeAusProjekt(null), reserve_satz: 0.13 }, p('neubau'));
    assert.deepEqual([g.reserve_satz, zuschlaegeAusProjekt(p('sanierung', g)).reserve_quelle, zuschlaegeAusProjekt(p('sanierung', g)).reserve_satz], [0.13, 'projekt', 0.13]);
    assert.equal(reserveVorgabe(null), 0.1);
  });
});

describe('Entwurf eines Formulars', () => {
  const z = { projektId: 'p', basis: kanonisch({ a: 1 }), wert: { a: 2 } };
  it('eine andere Karte speichert: die Eingabe bleibt offen', () => { assert.deepEqual(entwurfStand(z, { a: 1 }, 'p'), { entwurf: { a: 2 }, offen: true, fremdGeaendert: false }); });
  it('dasselbe Feld wurde anderswo geändert: gemeldet', () => { assert.deepEqual(entwurfStand(z, { a: 5 }, 'p'), { entwurf: { a: 2 }, offen: true, fremdGeaendert: true }); });
  it('gespeichert, zurückgetippt oder anderes Projekt: nichts offen', () => {
    assert.deepEqual(entwurfStand(z, { a: 2 }, 'p'), { entwurf: { a: 2 }, offen: false, fremdGeaendert: false });
    assert.deepEqual(entwurfStand(z, { a: 9 }, 'q'), { entwurf: { a: 9 }, offen: false, fremdGeaendert: false });
    assert.deepEqual(entwurfStand(null, { a: 1 }, 'p').offen, false);
  });
});

describe('Formulare der Kette: Anzeige und was gespeichert wird', () => {
  const p = { id: 'p', bauaufgabe: { gebaeudeart: 'efh', massnahme: 'sanierung', standard: 'mittel' } };
  it('Sätze: Reserve folgt der Bauaufgabe, bis ein eigener Satz getippt ist', () => {
    const f = saetzeAlsForm(p);
    assert.deepEqual([f.reserve, reserveText(f, p), f.gu, f.ust, f.weitere], [null, '20', '12', '19', '0']);
    assert.deepEqual(saetzePatch({ ...f, gu: '12,5', weitere: '1.500' }, p), { kosten_zuschlaege: { reserve_ohne_kg: ['442'], gu_satz: 0.125, ust_satz: 0.19, kg700_weitere_netto: 1500 } });
    assert.equal(saetzePatch({ ...f, reserve: '13' }, p).kosten_zuschlaege.reserve_satz, 0.13);
    assert.ok(!('reserve_satz' in saetzePatch({ ...f, reserve: '20,0' }, p).kosten_zuschlaege), 'gleich der Vorgabe: nicht gespeichert');
    for (const falsch of [{ gu: 'x' }, { gu: '' }, { ust: '101' }, { weitere: '-1' }]) assert.throws(() => saetzePatch({ ...f, ...falsch }, p), new RegExp(FORM_FEHLER.saetze.slice(0, 20)));
  });
  it('Sparplan: leer ohne Beispiel; gespeichert ohne Zeilen ohne Position und ohne OZ 000.00', () => {
    assert.equal(planAlsForm(p), LEERER_PLAN);
    const alt = { bausteine: [{ id: 'P1', aenderungen: [{ oz: '000.00', quantity: 0 }] }, { id: 'P2', aenderungen: [] }], pakete: [] };
    assert.deepEqual(planAlsForm({ sparpakete: alt }).bausteine.map((/** @type {any} */ b) => b.id), ['P2']);
    assert.deepEqual(planPatch({ deckel_brutto: 5, basis: [{ oz: '' }, { oz: '1', quantity: 2 }], bausteine: [{ id: 'P1', aenderungen: [{ oz: '000.00' }, { position_id: 'a', oz: '' }] }] }).sparpakete,
      { deckel_brutto: 5, basis: [{ oz: '1', quantity: 2 }], bausteine: [{ id: 'P1', aenderungen: [{ position_id: 'a', oz: '' }] }], pakete: [] });
  });
  it('Preissteigerung: Termine nur, wenn hier geändert; ungültige Angaben abgelehnt', () => {
    const q = { ...p, start_date: '2027-04-01', preissteigerung: { aktiv: true, szenario: 'hoch', preisstand: '2026-08' } };
    const f = steigerungAlsForm(q);
    assert.deepEqual(steigerungPatch({ ...f, fertig: '2028-10-31' }, q), { preissteigerung: { aktiv: true, szenario: 'hoch', preisstand: '2026-08' }, completion_date: '2028-10-31' });
    assert.throws(() => steigerungPatch({ ...f, fertig: '2026-01-01' }, q), new RegExp(FORM_FEHLER.termine));
    assert.throws(() => steigerungPatch({ ...f, preisstand: 'bald' }, q), /JJJJ-MM/);
  });
  it('Unterlagen übernehmen auch ältere mehrzeilige Textfelder in den Kettenentwurf', () => {
    const f = unterlagenAlsForm({ vorgelegte_unterlagen: 'Lageplan\nSchnitt', befreiungen: [{ begruendung: 'eins\nzwei' }] });
    assert.deepEqual(f.befreiungen[0].begruendung, ['eins', 'zwei']);
    assert.deepEqual(unterlagenPatch(f).vorgelegte_unterlagen, ['Lageplan', 'Schnitt']);
  });
  it('Unterlagen: Zeilen und Text ohne Leerraum', () => {
    const f = { ...unterlagenAlsForm({}), unterlagen: ' Lageplan \n\nSchnitt', einleitung: ' x ', befreiungen: [{ festsetzung: 'a', begruendung: ['eins ', ''] }] };
    assert.deepEqual(unterlagenPatch(f), { genehmigung: {}, befreiungen: [{ festsetzung: 'a', begruendung: ['eins'] }], nachbar_erklaerung: '', vorgelegte_unterlagen: ['Lageplan', 'Schnitt'], bericht_einleitung: 'x' });
  });
});
