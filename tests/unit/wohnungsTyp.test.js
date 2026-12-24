// wohnungsTyp.test.js — parametric apartment type (@designer/lib/wohnungsTyp.js, PLAN-10X V3): stretching changes the area, rooms
// tile the unit without overlap, every piece of furniture stays inside its room and moves with it.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { wohnungsTyp, WOHNUNGSTYP_GRENZEN } from '@designer/lib/wohnungsTyp';

const innen = (/** @type {any} */ m, /** @type {any} */ r) => m.x >= r.x - 1e-6 && m.y >= r.y - 1e-6 && m.x + m.w <= r.x + r.w + 1e-6 && m.y + m.h <= r.y + r.h + 1e-6;
const ueberlapp = (/** @type {any} */ a, /** @type {any} */ b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;

describe('wohnungsTyp', () => {
  it('stretches a 2-room type from about 49 to about 100 m² (model video V3)', () => {
    const g = WOHNUNGSTYP_GRENZEN(2);
    const klein = wohnungsTyp({ zimmer: 2, breite_m: g.min_m });
    const gross = wohnungsTyp({ zimmer: 2, breite_m: g.max_m });
    assert.ok(klein.flaeche_m2 >= 45 && klein.flaeche_m2 <= 55, String(klein.flaeche_m2));
    assert.ok(gross.flaeche_m2 >= 75, String(gross.flaeche_m2));
    const v4 = WOHNUNGSTYP_GRENZEN(4);
    assert.ok(wohnungsTyp({ zimmer: 4, breite_m: v4.max_m }).flaeche_m2 > 100);
  });
  for (const zimmer of [1, 2, 3, 4, 5]) {
    for (const anteil of [0, 0.5, 1]) {
      it(`${zimmer} rooms at ${anteil * 100} %: rooms tile the unit, furniture inside its room`, () => {
        const g = WOHNUNGSTYP_GRENZEN(zimmer);
        const t = wohnungsTyp({ zimmer, breite_m: g.min_m + (g.max_m - g.min_m) * anteil });
        const summe = t.raeume.reduce((a, r) => a + r.w * r.h, 0);
        assert.ok(Math.abs(summe - t.flaeche_m2) < 0.05, `${summe} vs ${t.flaeche_m2}`);
        for (let i = 0; i < t.raeume.length; i++) for (let j = i + 1; j < t.raeume.length; j++) assert.ok(!ueberlapp(t.raeume[i], t.raeume[j]), `${t.raeume[i].name}/${t.raeume[j].name}`);
        for (const m of t.moebel) assert.ok(innen(m, t.raeume.find((r) => r.name === m.raum)), `${m.typ} in ${m.raum}`);
        assert.equal(t.raeume.filter((r) => r.art === 'schlafen').length, zimmer - 1);
      });
    }
  }
  it('furniture moves with the stretched room (the sofa follows the far wall)', () => {
    const g = WOHNUNGSTYP_GRENZEN(3);
    const a = wohnungsTyp({ zimmer: 3, breite_m: g.min_m });
    const b = wohnungsTyp({ zimmer: 3, breite_m: g.max_m });
    const sofa = (/** @type {any} */ t) => t.moebel.find((m) => m.typ === 'sofa');
    assert.ok(sofa(b).x > sofa(a).x + 1);
  });
  it('clamps widths outside the bounds', () => {
    const g = WOHNUNGSTYP_GRENZEN(2);
    assert.equal(wohnungsTyp({ zimmer: 2, breite_m: 1 }).breite_m, g.min_m);
    assert.equal(wohnungsTyp({ zimmer: 2, breite_m: 99 }).breite_m, g.max_m);
  });
});
