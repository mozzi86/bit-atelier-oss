// sparpakete.test.js — savings packages (@ava/lib/sparpakete.js): normalising the plan, applying changes to a copy, and the gross
// effect of building blocks and packages with reserve, GU surcharge and VAT per position, against a ceiling.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sparplanAusProjekt, aenderungenAnwenden, sparpaketeRechnen } from '@ava/lib/sparpakete';
import { zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';

const LV = [
  { oz: '001.01', din276: '331', quantity: 100, unit_price: 100, ust_satz: 0.19 },   // shell 10 000
  { oz: '002.01', din276: '442', quantity: 1, unit_price: 10000, ust_satz: 0 },      // PV, no reserve, 0 % VAT
  { oz: '003.01', din276: '531', quantity: 50, unit_price: 40, ust_satz: 0.19 },     // fence 2 000 (KG 500: no reserve, no GU)
];
const Z = zuschlaegeAusProjekt(null);

describe('sparplanAusProjekt', () => {
  it('drops bad changes and unknown package members', () => {
    const plan = sparplanAusProjekt({ sparpakete: {
      basis: [{ oz: '001.01', quantity: 90 }, { oz: '', quantity: 1 }, { oz: 'x' }],
      bausteine: [{ id: 'P1', titel: 'Zaun später', aenderungen: [{ oz: '003.01', quantity: '0' }] }, { titel: 'ohne id' }],
      pakete: [{ id: 'S1', titel: 'S1', bausteine: ['P1', 'P9'] }], deckel_brutto: '50000' } });
    assert.deepEqual(plan.basis, [{ oz: '001.01', quantity: 90 }]);
    assert.equal(plan.bausteine.length, 1);
    assert.deepEqual(plan.pakete[0].bausteine, ['P1']);
    assert.equal(plan.deckel_brutto, 50000);
    assert.deepEqual(sparplanAusProjekt(null), { basis: [], bausteine: [], pakete: [], deckel_brutto: null });
  });
});

describe('aenderungenAnwenden', () => {
  it('changes a copy, later wins, reports unknown OZ', () => {
    const r = aenderungenAnwenden(LV, [{ oz: '001.01', unit_price: 80 }, { oz: '001.01', unit_price: 70 }, { oz: '999.99', quantity: 0 }]);
    assert.equal(r.positionen[0].unit_price, 70);
    assert.equal(r.positionen[0].quantity, 100);
    assert.equal(LV[0].unit_price, 100);
    assert.deepEqual(r.fehlende_oz, ['999.99']);
  });
});

describe('sparpaketeRechnen', () => {
  const plan = sparplanAusProjekt({ sparpakete: {
    bausteine: [{ id: 'P1', titel: 'Rohbau günstiger', aenderungen: [{ oz: '001.01', unit_price: 90 }] },
      { id: 'P2', titel: 'Zaun später', aenderungen: [{ oz: '003.01', quantity: 0 }] }],
    pakete: [{ id: 'S1', titel: 'P1+P2', bausteine: ['P1', 'P2'] }], deckel_brutto: 30000 } });
  const r = sparpaketeRechnen({ positionen: LV, zuschlaege: Z, plan });

  it('basis matches the workbook arithmetic', () => {
    // LV 22 000; reserve 10 % of 10 000 = 1 000; GU 12 % of 20 000 = 2 400; net 25 400
    // VAT: 10 000·0,19 + 0 + 2 000·0,19 + (1 000 + 2 400)·0,19 = 2 926 → gross 28 326
    assert.equal(r.basis.netto, 25400);
    assert.equal(r.basis.brutto, 28326);
    assert.equal(r.basis.zum_deckel, -1674);
  });
  it('a shell saving also lowers reserve and GU surcharge', () => {
    // −1 000 net shell → −100 reserve, −120 GU = −1 220 net, ×1,19 = −1 451,80 gross
    assert.equal(r.bausteine[0].ersparnis_brutto, 1451.8);
    // fence: −2 000 net (KG 500, no surcharges) ×1,19 = −2 380
    assert.equal(r.bausteine[1].ersparnis_brutto, 2380);
  });
  it('a package sums its building blocks and is checked against the ceiling', () => {
    assert.equal(r.pakete[0].ersparnis_brutto, 3831.8);
    assert.equal(r.pakete[0].unter_deckel, true);
    assert.deepEqual(r.pakete[0].fehlende_oz, []);
  });
});
