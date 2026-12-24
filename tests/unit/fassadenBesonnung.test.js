// fassadenBesonnung.test.js — sun/shade hours per facade (@designer/lib/fassadenBesonnung.js, PLAN-10X V7): the one solar formula
// against a known sun position, facade orientation, a neighbour that shades, and the north angle.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sunPosition } from '@designer/lib/sonnenstand';
import { fassadenBesonnung } from '@designer/lib/fassadenBesonnung';

const NUERNBERG = 49.45;
// 20 × 10 m body, plan y down = south: edge 0 top (north facade), 1 right (east), 2 bottom (south), 3 left (west)
const BOX = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 0, y: 10 }];
const nach = (/** @type {any[]} */ z, /** @type {string} */ r) => z.find((f) => f.richtung === r);

describe('known sun position', () => {
  it('Nuremberg 21.06. 12:00 solar time: elevation ≈ 64°, due south', () => {
    const s = sunPosition(NUERNBERG, 6, 12, { tagImJahr: 172 });
    assert.ok(Math.abs(s.elevation - 64) < 0.5, String(s.elevation));
    assert.ok(Math.abs(s.azimuth - 180) < 1, String(s.azimuth));
  });
  it('Nuremberg 21.12. 12:00: elevation ≈ 17°', () => {
    const s = sunPosition(NUERNBERG, 12, 12, { tagImJahr: 355 });
    assert.ok(Math.abs(s.elevation - 17.1) < 0.5, String(s.elevation));
  });
});

describe('fassadenBesonnung', () => {
  const z = fassadenBesonnung({ poly: BOX, hoehe_m: 12, lat: NUERNBERG });
  it('four facades facing N, O, S, W', () => {
    assert.deepEqual(z.map((f) => f.richtung), ['N', 'O', 'S', 'W']);
  });
  it('south facade: all day sun at the equinox and in winter; north facade: no sun in winter', () => {
    const s = nach(z, 'S').tage;
    assert.ok(s['21-03'].sonne_h >= 10, JSON.stringify(s['21-03']));
    assert.ok(s['21-12'].sonne_h >= 6, JSON.stringify(s['21-12']));
    assert.equal(nach(z, 'N').tage['21-12'].sonne_h, 0);
    assert.ok(nach(z, 'N').tage['21-06'].sonne_h > 0); // early morning / late evening sun from the north-east / north-west
  });
  it('day length ≈ 16 h at the summer solstice, ≈ 8 h in winter; sun + shade = day', () => {
    const s = nach(z, 'S').tage;
    assert.ok(Math.abs(s['21-06'].tag_h - 16) < 0.6, String(s['21-06'].tag_h));
    assert.ok(Math.abs(s['21-12'].tag_h - 8) < 0.6, String(s['21-12'].tag_h));
    for (const f of z) for (const t of Object.values(f.tage)) assert.ok(Math.abs(t.sonne_h + t.schatten_h - t.tag_h) < 0.11);
  });
  it('a tall neighbour south of the body shades the south facade in winter', () => {
    const nb = [{ points: [{ x: -10, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 30 }, { x: -10, y: 30 }], height: 20 }];
    const mit = nach(fassadenBesonnung({ poly: BOX, hoehe_m: 12, lat: NUERNBERG, nachbarn: nb }), 'S').tage['21-12'];
    assert.ok(mit.sonne_h < nach(z, 'S').tage['21-12'].sonne_h - 2, JSON.stringify(mit));
  });
  it('north angle 90: plan-up faces east, so the top facade is the east facade', () => {
    const g = fassadenBesonnung({ poly: BOX, hoehe_m: 12, lat: NUERNBERG, nordwinkel: 90 });
    assert.equal(g[0].richtung, 'O');
  });
});
