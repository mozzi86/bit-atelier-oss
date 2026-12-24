// kostenseite.test.js — clients' cost page (@ava/lib/kostenseite.js): history, building blocks, packages against the ceiling,
// sheets priced from the LV, missing OZ flagged.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kostenseiteHtml, blattFuerBaustein } from '@ava/lib/kostenseite';
import { zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';

const LV = [
  { oz: '001.01', din276: '331', short_text: 'Rohbau', quantity: 100, unit_price: 100, ust_satz: 0.19 },
  { oz: '027.03', din276: '611', short_text: 'Regale Vorrat', quantity: 1, unit_price: 1800, ust_satz: 0.19 },
];
const PROJEKT = { name: 'Testhaus', sparpakete: {
  bausteine: [
    { id: 'P2', titel: 'Regale später', notiz: 'Nischen bleiben', aenderungen: [{ oz: '027.03', quantity: 0 }],
      blatt: { art: 'schrank', breite: 2.3, tiefe: 0.3, hoehe: 2, offen: true } },
    { id: 'P9', titel: 'Unbekannt', aenderungen: [{ oz: '999.01', quantity: 0 }] },
  ],
  pakete: [{ id: 'S1', titel: 'Paket S1', bausteine: ['P2'] }], deckel_brutto: 10000 } };

describe('kostenseite', () => {
  it('prices a sheet from its LV position, gross', () => {
    const svg = blattFuerBaustein(PROJEKT.sparpakete.bausteine[0], LV, 0.19);
    assert.ok(svg && svg.includes('2.142 €'));
    assert.equal(blattFuerBaustein({ blatt: { art: 'rakete' } }, LV, 0.19), null);
  });
  it('has history, blocks, packages, sheets and flags missing OZ', () => {
    const html = kostenseiteHtml({ projekt: PROJEKT, positionen: LV, zuschlaege: zuschlaegeAusProjekt(null),
      staende: [{ stufe: 'kostenschaetzung', betrag: 12000, datum: '2026-12-07' }], stand: '12.12.2026' });
    for (const t of ['Kostenverlauf', 'Kostenschätzung', 'Regale später', 'Paket S1', 'Blätter', '<svg', 'OZ 999.01', 'Budgetgrenze 10.000 €'])
      assert.ok(html.includes(t), t);
  });
});
