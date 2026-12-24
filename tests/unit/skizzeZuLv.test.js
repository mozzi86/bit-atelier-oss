// skizzeZuLv.test.js — sketch → walls → quantities → LV (@ava/lib/skizzeZuLv.js, plan PLAN-10X stage 1): input forms, the
// quantities against a hand calculation, one LV per building method, and the LV priced by kostenschaetzungAusLv.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { skizzeNormalisieren, mengenAusSkizze, skizzeZuLv, polygonFlaeche, KENNWERTE } from '@ava/lib/skizzeZuLv';
import { kostenschaetzungAusLv, zuschlaegeAusProjekt } from '@ava/lib/kostenschaetzungLv';

const nahe = (/** @type {number} */ ist, /** @type {number} */ soll, tol = 0.05) => assert.ok(Math.abs(ist - soll) <= Math.abs(soll) * tol, `${ist} statt ~${soll}`);

describe('skizzeNormalisieren', () => {
  it('length × width with decimal commas becomes a rectangle', () => {
    const s = skizzeNormalisieren({ laenge: '12', breite: '9,5', geschosse: '2', geschosshoehe: '2,75' });
    assert.equal(polygonFlaeche(s.footprintM), 114);
    assert.equal(s.storeys, 2);
    assert.equal(s.storeyHeight, 2.75);
    assert.equal(s.bauart, 'mauerwerk');
  });
  it('takes points as the 2D-scan skill writes them ([x, z] pairs)', () => {
    const s = skizzeNormalisieren({ punkte: [[0, 0], [10, 0], [10, 6], [4, 6], [4, 10], [0, 10]] });
    assert.equal(polygonFlaeche(s.footprintM), 76); // 10 × 6 + 4 × 4
  });
  it('says in plain text what is missing', () => {
    assert.throws(() => skizzeNormalisieren({}), /Länge und Breite/);
    assert.throws(() => skizzeNormalisieren({ punkte: [[0, 0], [1, 1]] }), /mindestens 3 Punkte/);
    assert.throws(() => skizzeNormalisieren({ laenge: 10, breite: 8, geschosshoehe: 0 }), /Geschosshöhe/);
  });
});

describe('mengenAusSkizze', () => {
  // 12 × 9 m, 2 storeys at 2,75 m, masonry, 15 m inner walls per storey, 20 % openings
  const s = skizzeNormalisieren({ laenge: 12, breite: 9, geschosse: 2, geschosshoehe: 2.75, innenwaende_m: 15 });
  const m = mengenAusSkizze(s);

  it('wall areas from the hull walls of createBuildingModel match the hand calculation', () => {
    assert.equal(m.modell.wand_anzahl, 8); // 4 edges × 2 storeys
    nahe(m.wandflaeche_aussen_brutto_m2, 42 * 2.75 * 2); // 231
    nahe(m.wandflaeche_aussen_netto_m2, 231 * 0.8); // 184,8
    assert.equal(m.wandflaeche_innen_m2, 82.5); // 15 × 2,75 × 2
    nahe(m.mauerwerk_m2, 184.8 + 82.5);
  });
  it('concrete = base slab + slabs, reinforcement 100 kg/m³', () => {
    nahe(m.beton_bodenplatte_m3, 108 * KENNWERTE.bodenplatte_dicke_m);
    nahe(m.beton_decken_m3, 2 * 108 * KENNWERTE.decke_dicke_m);
    assert.equal(m.beton_waende_m3, 0);
    nahe(m.bewehrung_kg, m.beton_m3 * 100, 0.001);
  });
  it('without inner walls it assumes them and says so', () => {
    const o = mengenAusSkizze(skizzeNormalisieren({ laenge: 12, breite: 9 }));
    assert.ok(o.annahmen.some((a) => /Innenwände/.test(a)));
  });
});

describe('skizzeZuLv', () => {
  it('masonry: slabs, masonry, reinforcement; no steel studs', () => {
    const r = skizzeZuLv({ laenge: 12, breite: 9, geschosse: 2 });
    const titel = r.positionen.map((p) => p.title).join('|');
    assert.match(titel, /Bodenplatte/);
    assert.match(titel, /Mauerwerk Außenwand/);
    assert.doesNotMatch(titel, /Ständerwerk/);
    assert.deepEqual(r.bim_patch.storeys, 2);
  });
  it('steel studs: steel in kg as in the model video (~7,3 kg/m² wall)', () => {
    const r = skizzeZuLv({ laenge: 12, breite: 9, bauart: 'staenderwerk', innenwaende_m: 0 });
    const stahl = r.positionen.find((p) => /Ständerwerk/.test(p.title));
    nahe(stahl?.quantity ?? 0, r.mengen.wandflaeche_m2 * 7.3, 0.001);
  });
  it('concrete: wall concrete and formwork on both faces', () => {
    const r = skizzeZuLv({ laenge: 10, breite: 10, bauart: 'beton', innenwaende_m: 0, oeffnungsanteil: 0 });
    nahe(r.mengen.beton_waende_m3, 40 * 2.75 * 0.24);
    assert.ok(r.positionen.some((p) => p.title === 'Stahlbeton Wände C25/30'));
  });
  it('the LV is priced like any other LV', () => {
    const r = skizzeZuLv({ laenge: 12, breite: 9, geschosse: 2 });
    const k = kostenschaetzungAusLv({ positionen: r.positionen, zuschlaege: zuschlaegeAusProjekt(null) });
    const summe = r.positionen.reduce((a, p) => a + p.quantity * p.unit_price, 0);
    nahe(k.lv_netto, summe, 0.001);
    assert.ok(k.lv_netto > 0);
  });
});
