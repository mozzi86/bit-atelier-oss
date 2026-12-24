// sparBausteinBibliothek.test.js — office library of savings blocks (@ava/lib/sparBausteinBibliothek.js): base stock, mapping by short
// text / StLB / unit onto another project's OZ, open changes, quantity factor, and the round trip project → library → second project.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { START_BAUSTEINE, bibliothekMitStart, bausteinAusBibliothek, bausteinFuerBibliothek } from '@ava/lib/sparBausteinBibliothek';
import { sparpaketeRechnen } from '@ava/lib/sparpakete';
import { zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';

// a second house: other OZ, other wording than the first project
const LV2 = [
  { oz: '07.010', short_text: 'Doppelcarport Holz, Flachdach', unit: 'St', quantity: 1, unit_price: 14000, din276: '541' },
  { oz: '07.020', short_text: 'Einbauschrank nach Maß', unit: 'psch', quantity: 1, unit_price: 6400, din276: '371' },
  { oz: '02.110', short_text: 'Verfüllung Arbeitsraum mit Kies', unit: 'm3', quantity: 60, unit_price: 42, din276: '312' },
  { oz: '08.300', short_text: 'Doppelstabmattenzaun H 1,20 m', unit: 'm', quantity: 48, unit_price: 85, din276: '531' },
  { oz: '05.400', short_text: 'Grundofen / Kachelofen gesetzt', unit: 'Stk', quantity: 1, unit_price: 14000, din276: '421' },
  { oz: '08.100', short_text: 'Pflaster Betonstein', unit: 'm²', quantity: 120, unit_price: 65, din276: '521' },
  { oz: '08.110', short_text: 'Pflaster Rasengitter', unit: 'm²', quantity: 30, unit_price: 55, din276: '521' },
];

describe('START_BAUSTEINE', () => {
  it('six neutral blocks, sheets from the object templates, no OZ', () => {
    assert.equal(START_BAUSTEINE.length, 6);
    assert.ok(START_BAUSTEINE.every((b) => b.aenderungen.every((a) => !('oz' in a))));
    assert.equal(START_BAUSTEINE.find((b) => b.schluessel === 'carport-einzel-statt-doppel')?.blatt?.vorlage, 'carport-einzel@1');
  });
  it('an office row with the same key replaces the base block', () => {
    const b = bibliothekMitStart([{ schluessel: 'pflaster-reduziert', titel: 'Pflaster halbiert', aenderungen: [{ kurztext: 'Pflaster', menge_faktor: 0.5 }] }]);
    assert.equal(b.length, 6);
    assert.equal(b.find((x) => x.schluessel === 'pflaster-reduziert')?.titel, 'Pflaster halbiert');
  });
});

describe('bausteinAusBibliothek', () => {
  const nach = (/** @type {string} */ s) => bausteinAusBibliothek(/** @type {any} */ (START_BAUSTEINE.find((b) => b.schluessel === s)), LV2);
  it('maps onto the OZ of a second project without typing anything', () => {
    assert.deepEqual(nach('carport-einzel-statt-doppel').baustein.aenderungen, [{ oz: '07.010', unit_price: 8000 }]);
    assert.deepEqual(nach('einbauschrank-spaeter').baustein.aenderungen, [{ oz: '07.020', quantity: 0 }]);
    assert.deepEqual(nach('verfuellung-mit-aushub').baustein.aenderungen, [{ oz: '02.110', unit_price: 18 }]); // m3 = m³
    assert.deepEqual(nach('einfriedung-spaeter').baustein.aenderungen, [{ oz: '08.300', quantity: 0 }]);
    assert.deepEqual(nach('kaminofen-statt-kachelofen').baustein.aenderungen, [{ oz: '05.400', unit_price: 4500 }]); // Stk = St
  });
  it('several matching positions are reported as open, not guessed', () => {
    const r = nach('pflaster-reduziert');
    assert.deepEqual(r.baustein.aenderungen, []);
    assert.deepEqual(r.offen, [{ kurztext: 'Pflaster', grund: 'mehrere', kandidaten: ['08.100', '08.110'] }]);
  });
  it('quantity factor becomes the absolute quantity of the matched position; StLB wins over the text', () => {
    const r = bausteinAusBibliothek({ schluessel: 'x', titel: 'x', aenderungen: [{ kurztext: 'Pflaster Betonstein', menge_faktor: 0.6 }] }, LV2);
    assert.deepEqual(r.baustein.aenderungen, [{ oz: '08.100', quantity: 72 }]);
    const s = bausteinAusBibliothek({ schluessel: 'y', titel: 'y', aenderungen: [{ kurztext: 'egal', stlb: '080-123', quantity: 1 }] },
      [{ oz: '1', short_text: 'anders', stlb: '080-123' }]);
    assert.deepEqual(s.baustein.aenderungen, [{ oz: '1', quantity: 1 }]);
  });
  it('a missing position is open with reason "keine"', () => {
    const r = bausteinAusBibliothek(/** @type {any} */ (START_BAUSTEINE[0]), []);
    assert.equal(r.offen[0].grund, 'keine');
  });
});

describe('round trip: project 1 → library → project 2', () => {
  it('a block saved from one LV is taken over by another and saves money there', () => {
    const LV1 = [{ oz: '1.1', short_text: 'Doppelcarport Holz, Flachdach', unit: 'St', quantity: 1, unit_price: 15000, din276: '541' }];
    const { eintrag, fehlende_oz } = bausteinFuerBibliothek({ id: 'b1', titel: 'Einzelcarport', aenderungen: [{ oz: '1.1', unit_price: 8500 }, { oz: '9.9', quantity: 0 }] }, LV1);
    assert.deepEqual(fehlende_oz, ['9.9']);
    assert.deepEqual(eintrag.aenderungen, [{ kurztext: 'Doppelcarport Holz, Flachdach', einheit: 'St', unit_price: 8500 }]);
    assert.equal(eintrag.scope, 'buero');
    const { baustein, offen } = bausteinAusBibliothek(eintrag, LV2);
    assert.deepEqual(offen, []);
    const plan = { basis: [], bausteine: [baustein], pakete: [{ id: 'p', titel: 'P', bausteine: [baustein.id] }], deckel_brutto: null };
    const r = sparpaketeRechnen({ positionen: LV2, zuschlaege: zuschlaegeAusProjekt(null), plan });
        assert.ok(r.pakete[0].brutto < r.basis.brutto);
  });
});

describe('position_id (23.12.2026)', () => {
  const lv = [{ id: 'a', oz: '1', short_text: 'Carport', unit: 'St', quantity: 1, unit_price: 9000 }, { id: 'b', oz: '1', short_text: 'Zaun', unit: 'm', quantity: 10, unit_price: 80 }];
  it('a block taken over names the position, so a double OZ does no harm', () => {
    const e = /** @type {any} */ (START_BAUSTEINE.find((b) => b.schluessel === 'carport-einzel-statt-doppel'));
    assert.deepEqual(bausteinAusBibliothek(e, lv).baustein.aenderungen, [{ position_id: 'a', oz: '1', unit_price: 8000 }]);
  });
  it('stored for the office: found by id; a double OZ alone is named', () => {
    const r = bausteinFuerBibliothek({ id: 'x', titel: 'x', aenderungen: [{ position_id: 'b', oz: '1', quantity: 0 }, { oz: '1', quantity: 0 }] }, lv);
    assert.deepEqual([r.eintrag.aenderungen, r.fehlende_oz], [[{ kurztext: 'Zaun', einheit: 'm', quantity: 0 }], ['1']]);
  });
});
