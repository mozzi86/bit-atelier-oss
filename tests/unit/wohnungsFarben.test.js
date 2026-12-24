// Apartment colours on the floor plan (13.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wohnungsKlassen, wohnungsFarbenAuf, KLASSEN } from '@designer/lib/wohnungsFarben.js';

const raum = (we, x0, x1, level = 0) => ({ we, level, points: [{ x: x0, z: 0 }, { x: x1, z: 0 }, { x: x1, z: 10 }, { x: x0, z: 10 }] });
// WE-1: 40 m² (1-Zi.), WE-2: 70 m² over two storeys (3-Zi.), corridor without apartment
const zonen = [raum('WE-1', 0, 4), raum('WE-2', 4, 8), raum('WE-2', 4, 7, 1), { name: 'Flur', level: 0, points: [{ x: 8, z: 0 }, { x: 9, z: 0 }, { x: 9, z: 10 }] }];

test('size class from the living area of all storeys', () => {
  const k = wohnungsKlassen(zonen);
  assert.equal(k.get('WE-1').klasse.name, '1-Zimmer');
  assert.equal(k.get('WE-2').flaeche_m2, 70);
  assert.equal(k.get('WE-2').klasse.name, '3-Zimmer');
  assert.equal(k.size, 2);
});

test('fills first, legend below with counts, original graphic untouched', () => {
  const grafik = { elemente: [{ art: 'poly', pts: [], fill: null, stroke: '#18181b', breite_mm: 0.5, ebene: 'wand' }], bbox: { x0: 0, z0: 0, x1: 9, z1: 10 } };
  const g = wohnungsFarbenAuf(grafik, zonen, 0, { massstab: 50 });
  assert.equal(grafik.elemente.length, 1);
  assert.equal(g.elemente[0].ebene, 'wohnung');
  assert.equal(g.elemente.filter((e) => e.ebene === 'wohnung').length, 2);
  const legende = g.elemente.filter((e) => e.ebene === 'legende' && e.art === 'text').map((e) => e.text);
  assert.deepEqual(legende, ['1-Zimmer — 1 Wohnung', '3-Zimmer — 1 Wohnung']);
  assert.ok(g.bbox.z1 > grafik.bbox.z1);
  for (const e of g.elemente.filter((x) => x.art === 'poly')) assert.match(e.stroke, /^#[0-9a-f]{6}$/i);
});

test('a storey without apartments stays as it is', () => {
  const grafik = { elemente: [], bbox: { x0: 0, z0: 0, x1: 1, z1: 1 } };
  assert.deepEqual(wohnungsFarbenAuf(grafik, zonen, 5), grafik);
  assert.equal(KLASSEN.at(-1).bis_m2, Infinity);
});
