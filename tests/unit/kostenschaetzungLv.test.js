// kostenschaetzungLv.test.js — the cost estimate from the LV (Musterhaus 07.12.2026, @ava/lib/kostenschaetzungLv.js): sums per cost group,
// reserve on KG 300 + 400 without KG 442 (PV), GU surcharge on KG 300 + 400, VAT per position (0 % for PV, 7 % water), further
// KG 700, the project's rates over the defaults, and the source text of a live stage.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kostenschaetzungAusLv, zuschlaegeAusProjekt, KOSTEN_ZUSCHLAG_STANDARD } from '@ava/lib/kostenschaetzungLv';
import { kostenstaendeZusammenstellen } from '@ava/lib/kostenstaende';

// a small LV: Erschließung (water at 7 %), shell, technical incl. PV (0 % VAT, KG 442), external works, kitchen
const LV = [
  { oz: '000.01', din276: '222', quantity: 1, unit_price: 3000, ust_satz: 0.07 },
  { oz: '001.01', din276: '331', quantity: 100, unit_price: 100, ust_satz: 0.19 },
  { oz: '002.01', din276: '421', quantity: 1, unit_price: 20000, ust_satz: 0.19 },
  { oz: '002.02', din276: '442', quantity: 1, unit_price: 15000, ust_satz: 0 },
  { oz: '003.01', din276: '521', quantity: 10, unit_price: 50, ust_satz: 0.19 },
  { oz: '004.01', din276: '611', quantity: 1, unit_price: 8000 },
  { oz: '005.01', quantity: 2, unit_price: 100 },
];

describe('kostenschaetzungAusLv', () => {
  const z = zuschlaegeAusProjekt(null);
  const k = kostenschaetzungAusLv({ positionen: LV, zuschlaege: z });

  it('sums per cost group (first digit of din276), positions without din276 as "ohne"', () => {
    assert.deepEqual(k.je_kg.map((x) => [x.kg, x.netto, x.anzahl]), [['200', 3000, 1], ['300', 10000, 1], ['400', 35000, 2], ['500', 500, 1], ['600', 8000, 1], ['ohne', 200, 1]]);
    assert.equal(k.lv_netto, 56700);
  });

  it('reserve 10 % on KG 300 + 400 without KG 442; GU 12 % on KG 300 + 400 incl. PV', () => {
    assert.equal(k.reserve.basis_netto, 30000);
    assert.equal(k.reserve.netto, 3000);
    assert.equal(k.gu.basis_netto, 45000);
    assert.equal(k.gu.netto, 5400);
    assert.equal(k.netto, 56700 + 3000 + 5400);
  });

  it('VAT per position: 7 % water, 0 % PV, missing rate = 19 %, surcharges at 19 %', () => {
    const erwartet = 3000 * 0.07 + 10000 * 0.19 + 20000 * 0.19 + 0 + 500 * 0.19 + 8000 * 0.19 + 200 * 0.19 + (3000 + 5400) * 0.19;
    assert.equal(k.ust, Math.round(erwartet * 100) / 100);
    assert.equal(k.ohne_ust_netto, 15000);
    assert.equal(k.brutto, Math.round((k.netto + k.ust) * 100) / 100);
  });

  it('the basis of the estimate stage: KG 200–600 + reserve (no KG 700, no "ohne")', () => {
    assert.equal(k.netto_200_600_mit_reserve, 3000 + 10000 + 35000 + 500 + 8000 + 3000);
  });

  it('further KG 700 of the project adds net and VAT', () => {
    const m = kostenschaetzungAusLv({ positionen: LV, zuschlaege: { ...z, kg700_weitere_netto: 10000 } });
    assert.equal(m.netto, k.netto + 10000);
    assert.equal(m.ust, Math.round((k.ust + 1900) * 100) / 100);
  });
});

describe('zuschlaegeAusProjekt and the source of a live stage', () => {
  it('no field → the defaults, marked angenommen; own rates win; rates outside 0…1 fall back', () => {
    const d = zuschlaegeAusProjekt({});
    assert.equal(d.angenommen, true);
    assert.equal(d.reserve_satz, KOSTEN_ZUSCHLAG_STANDARD.reserve_satz);
    const e = zuschlaegeAusProjekt({ kosten_zuschlaege: { reserve_satz: 0.05, gu_satz: 12, reserve_ohne_kg: ['442', ' 443 '] } });
    assert.equal(e.angenommen, false);
    assert.equal(e.reserve_satz, 0.05);
    assert.equal(e.gu_satz, KOSTEN_ZUSCHLAG_STANDARD.gu_satz, '12 (percent, not a fraction) falls back');
    assert.deepEqual(e.reserve_ohne_kg, ['442', '443']);
  });

  it('a live stage carries the source text the caller gives (LV + reserve)', () => {
    const zeilen = kostenstaendeZusammenstellen({ live: { kostenvoranschlag: 59700 }, quellen: { kostenvoranschlag: 'Bepreistes LV + Reserve (wie Kostenschätzung)' } });
    const kva = zeilen.find((x) => x.key === 'kostenvoranschlag');
    assert.equal(kva?.quelle, 'Bepreistes LV + Reserve (wie Kostenschätzung)');
    assert.equal(kostenstaendeZusammenstellen({ live: { kostenvoranschlag: 1 } }).find((x) => x.key === 'kostenvoranschlag')?.quelle, 'Bepreistes LV (Σ Menge × Schätzpreis)');
  });
});
