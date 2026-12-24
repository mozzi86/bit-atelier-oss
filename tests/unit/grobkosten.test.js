// grobkosten.test.js — rough cost of a massing variant from its BGF (@core/lib/massing/grobkosten.js, PLAN-10X V5).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { grobkostenAusBgf, KG300_400_JE_M2_BGF } from '@core/lib/massing/grobkosten';

describe('grobkostenAusBgf', () => {
  it('without a building task: single-family house, medium standard, marked as assumed', () => {
    const g = grobkostenAusBgf({ bgf_m2: 200 });
    assert.equal(g.eur_m2, KG300_400_JE_M2_BGF.efh);
    assert.equal(g.netto, 200 * KG300_400_JE_M2_BGF.efh);
    assert.equal(g.angenommen, true);
  });
  it('follows type and standard of the project (MFH social: factor 0,85)', () => {
    const g = grobkostenAusBgf({ bgf_m2: 1000, projekt: { bauaufgabe: { gebaeudeart: 'mfh', massnahme: 'neubau', standard: 'sozial' } } });
    assert.equal(g.eur_m2, Math.round(2300 * 0.85));
    assert.equal(g.netto, 1000 * Math.round(2300 * 0.85));
    assert.equal(g.angenommen, false);
    assert.equal(g.bestand, false);
  });
  it('grows with the BGF (live while dragging)', () => {
    const a = grobkostenAusBgf({ bgf_m2: 500 }).netto ?? 0;
    const b = grobkostenAusBgf({ bgf_m2: 750 }).netto ?? 0;
    assert.equal(b / a, 1.5);
  });
  it('no cost basis for a bridge, none without BGF; a refurbishment says the rate is for new builds', () => {
    assert.equal(grobkostenAusBgf({ bgf_m2: 100, projekt: { bauaufgabe: { gebaeudeart: 'bruecke' } } }).netto, null);
    assert.equal(grobkostenAusBgf({ bgf_m2: 0 }).netto, null);
    assert.equal(grobkostenAusBgf({ bgf_m2: 100, projekt: { bauaufgabe: { gebaeudeart: 'efh', massnahme: 'sanierung', standard: 'mittel' } } }).bestand, true);
  });
});
