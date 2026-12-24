// Clash check structure / building services on the floor plan (10x V8, 13.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kollisionenTragwerkTga, kollisionenAuf, segmentImPolygon, kollisionSatz } from '@designer/lib/kollisionTragwerkTga.js';

const quadrat = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }];
const netz = { kanten: [
  { id: 'k1', gewerk: 'heizung', level: 0, dn: 25, points: [{ x: 0, z: 5 }, { x: 10, z: 5 }] }, // through column and beam
  { id: 'k2', gewerk: 'lueftung', level: 1, dn: 160, points: [{ x: 0, z: 5 }, { x: 10, z: 5 }] }, // other storey
  { id: 'k3', gewerk: 'elektro', level: 0, dn: 2.5, points: [{ x: 0, z: 9 }, { x: 10, z: 9 }] }, // misses the column
] };
const statik = { traeger: [{ id: 'tr_1', level: 0, a: { x: 7, z: 0 }, b: { x: 7, z: 10 }, breite_m: 0.3 }] };
const stuetzen = [{ x: 3, z: 5, level: 0, size: 0.4, _idx: 4 }];
const waende = [
  { id: 'w1', level: 0, tragend: true, a: { x: 9, z: 0 }, b: { x: 9, z: 10 }, thickness: 0.24 },
  { id: 'w2', level: 0, a: { x: 5, z: 0 }, b: { x: 5, z: 10 }, thickness: 0.115 }, // not load-bearing → ignored
];

test('segment clipping against a convex polygon, both orientations', () => {
  assert.deepEqual(segmentImPolygon({ x: -1, z: 1 }, { x: 3, z: 1 }, quadrat), [{ x: 0, z: 1 }, { x: 2, z: 1 }]);
  assert.deepEqual(segmentImPolygon({ x: -1, z: 1 }, { x: 3, z: 1 }, [...quadrat].reverse()), [{ x: 0, z: 1 }, { x: 2, z: 1 }]);
  assert.equal(segmentImPolygon({ x: -1, z: 3 }, { x: 3, z: 3 }, quadrat), null);
});

test('column = clash, beam and load-bearing wall = opening, other storey and partition ignored', () => {
  const f = kollisionenTragwerkTga({ netz, statik, stuetzen, waende, level: 0 });
  assert.deepEqual(f.map((x) => [x.kanteId, x.gegen, x.art]), [['k1', 'stuetze', 'kollision'], ['k1', 'traeger', 'durchbruch'], ['k1', 'wand', 'durchbruch'], ['k3', 'traeger', 'durchbruch'], ['k3', 'wand', 'durchbruch']]);
  assert.deepEqual(f.map((x) => x.nr), [1, 2, 3, 4, 5]);
  assert.equal(f[0].schluessel, 'k1|stuetze|4');
  // box around the column part, at least BOX_MIN_M half size
  assert.ok(f[0].box.x0 <= 2.8 && f[0].box.x1 >= 3.2);
  assert.equal(kollisionenTragwerkTga({ netz, statik, stuetzen, waende, level: 1 }).length, 0);
  assert.equal(kollisionenTragwerkTga({}).length, 0);
});

test('sentence names trade, size, obstacle and action', () => {
  const [f] = kollisionenTragwerkTga({ netz, statik, stuetzen, waende, level: 0 });
  assert.equal(kollisionSatz(f), '1. Heizung DN 25 gegen Stütze 4: Leitung durch Stütze – umlegen');
});

test('red boxes, numbers and tick list below; ticked findings dashed with a tick', () => {
  const grafik = { elemente: [{ art: 'poly', pts: [], fill: null, stroke: '#18181b', breite_mm: 0.5 }], bbox: { x0: 0, z0: 0, x1: 10, z1: 10 } };
  const f = kollisionenTragwerkTga({ netz, statik, stuetzen, waende, level: 0 });
  const g = kollisionenAuf(grafik, f, { massstab: 50, erledigt: ['k1|stuetze|4'] });
  assert.equal(grafik.elemente.length, 1);
  const boxen = g.elemente.filter((e) => e.art === 'poly' && e.stroke === '#dc2626');
  assert.equal(boxen.length, 5);
  assert.equal(boxen[0].dash, '2 1');
  assert.equal(boxen[1].dash, undefined);
  assert.ok(g.elemente.some((e) => e.art === 'text' && e.text.startsWith('5. ')));
  assert.ok(g.bbox.z1 > 10);
  assert.equal(kollisionenAuf(grafik, []).elemente.length, 1);
});

test('V8b: a line with a height below the beam underside passes, columns and walls still clash', () => {
  // beam 10 m long → h = 0.85 m (10/12 rounded up to 5 cm) → underside 3.0 − 0.85 = 2.15 m
  const n = { kanten: [{ ...netz.kanten[0], hoehe_m: 2.0 }] };
  const f = kollisionenTragwerkTga({ netz: n, statik, stuetzen, waende, level: 0, geschosse: 3.0 });
  assert.deepEqual(f.map((x) => x.gegen), ['stuetze', 'wand']);
  // pipe top above the underside (2.14 + 0.0125 > 2.15) → beam finding stays
  const hoch = kollisionenTragwerkTga({ netz: { kanten: [{ ...netz.kanten[0], hoehe_m: 2.14 }] }, statik, stuetzen, waende, level: 0, geschosse: 3.0 });
  assert.ok(hoch.some((x) => x.gegen === 'traeger'));
});
