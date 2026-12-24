// lvDruck.test.js — readable cost estimate + LV print (@ava/lib/lvDruck.js): grouped by trade in OZ order, subtotals, no internal
// notes, long texts unshortened, escaped, "later" positions named, totals equal to the cost card.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lvDruckHtml, nachGewerk } from '@ava/lib/lvDruck';
import { zuschlaegeAusProjekt, kostenschaetzungAusLv } from '@ava/lib/kostenschaetzungLv';
import { eurCent } from '@core/lib/druck/druckSeite';

const LANG = 'Mauerwerk aus Hochlochziegeln d = 36,5 cm, wärmedämmend, einschließlich Mörtel, Ecken, Stürze und Anschlüsse an Decken <laut Plan>';
const LV = [
  { oz: '002.10', trade: 'Rohbau', din276: '331', short_text: LANG, quantity: 10, unit: 'm²', unit_price: 100, ust_satz: 0.19, note: 'INTERN Quelle xy' },
  { oz: '002.2', trade: 'Rohbau', din276: '331', short_text: 'Beton', quantity: 2, unit: 'm³', unit_price: 50, ust_satz: 0.19 },
  { oz: '001.01', trade: 'Erdarbeiten', din276: '311', short_text: 'Aushub', quantity: 1, unit: 'psch', unit_price: 500, ust_satz: 0.19 },
  { oz: '005.01', trade: 'Elektro', din276: '445', short_text: 'Wallbox', quantity: 0, unit: 'St', unit_price: 1200, ust_satz: 0.19 },
];

describe('lvDruck', () => {
  it('groups by trade in numeric OZ order with subtotals', () => {
    const g = nachGewerk(LV);
    assert.deepEqual(g.map((x) => x.gewerk), ['Erdarbeiten', 'Rohbau', 'Elektro']);
    assert.deepEqual(g[1].positionen.map((p) => p.oz), ['002.2', '002.10']);
    assert.equal(g[1].netto, 1100);
  });
  it('prints full escaped text, no internal note, totals of the cost card', () => {
    const z = zuschlaegeAusProjekt(null);
    const html = lvDruckHtml({ projekt: { name: 'Testhaus' }, positionen: LV, zuschlaege: z, stand: '12.12.2026' });
    assert.ok(html.includes('Ecken, Stürze und Anschlüsse an Decken &lt;laut Plan&gt;'));
    assert.ok(!html.includes('INTERN'));
    assert.ok(html.includes('für später vorgesehen') && html.includes('Wallbox'));
    const k = kostenschaetzungAusLv({ positionen: LV, zuschlaege: z });
    assert.ok(html.includes(eurCent(k.brutto)));
    assert.ok(html.startsWith('<!DOCTYPE html>'));
  });
});
