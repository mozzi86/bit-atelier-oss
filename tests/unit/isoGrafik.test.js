// isoGrafik: isometric sheet of hull and roof for the plan set (10x plan V2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoGrafik, isoPunkt } from '@designer/lib/isoGrafik.js';

const modell = { footprint: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }], storeys: 2, storeyHeight: 3, parapetHeight: 0.5, fusshoehe_m: 0, levels: [] };

test('isoPunkt keeps lengths along the axes', () => {
  const a = isoPunkt({ x: 0, y: 0, z: 0 }), b = isoPunkt({ x: 10, y: 0, z: 0 }), c = isoPunkt({ x: 0, y: 6, z: 0 });
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 10) < 1e-9);
  assert.ok(Math.abs(Math.hypot(c.x - a.x, c.z - a.z) - 6) < 1e-9);
});

test('flat-roof box: two facades facing south-east, roof drawn last', () => {
  const g = isoGrafik({ model: modell, massstab: 100 });
  const polys = g.elemente.filter((e) => e.art === 'poly');
  assert.equal(polys.filter((e) => e.ebene === 'fassade').length, 2);
  assert.equal(polys.at(-1).ebene, 'dach');
  assert.ok(g.bbox && g.bbox.x1 > g.bbox.x0);
  assert.ok(g.elemente.some((e) => e.art === 'text'));
});

test('no footprint, no sheet', () => {
  assert.equal(isoGrafik({ model: { footprint: [] } }).bbox, null);
});

test('an opening on a facing wall is drawn right after its facade; one on a hidden wall is not', () => {
  const fp = modell.footprint;
  const sued = { a: fp[2], b: fp[3], u: 5, breite_m: 1.2, unten_m: 0.9, oben_m: 2.1, art: 'window' }; // south wall (z = 8), faces the viewer
  const nord = { a: fp[0], b: fp[1], u: 5, breite_m: 1.2, unten_m: 0.9, oben_m: 2.1, art: 'window' }; // north wall, hidden
  const g = isoGrafik({ model: modell, oeffnungen: [sued, nord] });
  const el = g.elemente.filter((e) => e.art === 'poly');
  const i = el.findIndex((e) => e.ebene === 'oeffnung');
  assert.equal(el.filter((e) => e.ebene === 'oeffnung').length, 1);
  assert.equal(el[i - 1].ebene, 'fassade');
});

test('gable roof: a dormer on the facing slope is drawn, one on the slope turned away is left out', async () => {
  const { globalesDach } = await import('@core/lib/bauteil/dachGeometrie.js');
  const { efhModellMitKniestock, efhGeschosseMitKniestock } = await import('./fixtures/efh-108.js');
  const model = efhModellMitKniestock(1);
  const gs = efhGeschosseMitKniestock(1);
  const dach = globalesDach(model, 'sattel', 45, gs);
  const gaube = { _idx: 2, edge: 2, u_von_m: 2, u_bis_m: 4.3, neigung_grad: 20, ruecksprung_m: 1, front_hoehe_m: 3 };
  const ohne = isoGrafik({ model, dach, geschosse: gs });
  const mit = isoGrafik({ model, dach, geschosse: gs, gauben: [gaube] });
  assert.ok(ohne.elemente.some((e) => e.ebene === 'dach'));
  const gaubenTeile = mit.elemente.filter((e) => e.ebene === 'gaube');
  assert.ok(gaubenTeile.length >= 4, `dormer faces drawn: ${gaubenTeile.length}`);
  const weg = isoGrafik({ model, dach, geschosse: gs, gauben: [{ ...gaube, _idx: 1, edge: 0 }] });
  assert.equal(weg.elemente.filter((e) => e.ebene === 'gaube').length, 0);
});

test('green roof on a pitched roof: faces up to 30° tinted green, steeper faces not, label says why', async () => {
  const { globalesDach } = await import('@core/lib/bauteil/dachGeometrie.js');
  const { efhModellMitKniestock, efhGeschosseMitKniestock } = await import('./fixtures/efh-108.js');
  const model = efhModellMitKniestock(1);
  const gs = efhGeschosseMitKniestock(1);
  const belegung = { gruen_m2: 80, gruenAnteil: 1, pv_kwp: 0, module: 0 };
  const flachGeneigt = isoGrafik({ model, dach: globalesDach(model, 'sattel', 20, gs), geschosse: gs, belegung });
  const dach20 = flachGeneigt.elemente.filter((e) => e.ebene === 'dach' && e.art === 'poly');
  assert.ok(dach20.length > 0 && dach20.every((e) => e.fill === '#d9ead3'), 'all visible slopes green at 20°');
  assert.ok(!flachGeneigt.elemente.some((e) => e.art === 'text' && /Neigung/.test(e.text)));
  const steil = isoGrafik({ model, dach: globalesDach(model, 'sattel', 45, gs), geschosse: gs, belegung });
  assert.ok(!steil.elemente.some((e) => e.ebene === 'dach' && e.fill === '#d9ead3'), 'no green at 45°');
  assert.ok(steil.elemente.some((e) => e.art === 'text' && e.text.includes('über 30° Neigung nicht begrünt')));
});

test('terrain: grid around the house drawn first, cells in the footprint left out, height range named', () => {
  const ohne = isoGrafik({ model: modell });
  assert.equal(ohne.elemente.filter((e) => e.ebene === 'gelaende').length, 0);
  // slope falling 0.1 m per m to the south
  const g = isoGrafik({ model: modell, gelaende: (p) => -0.1 * p.z });
  const boden = g.elemente.filter((e) => e.ebene === 'gelaende');
  // 18 × 16 cells around a 10 × 8 m house (4 m margin), 80 inside left out
  assert.equal(boden.length, 18 * 16 - 80);
  const erstes = g.elemente.findIndex((e) => e.ebene !== 'gelaende');
  assert.ok(g.elemente.slice(0, erstes).every((e) => e.ebene === 'gelaende'), 'terrain before the house');
  assert.ok(g.elemente.some((e) => e.art === 'text' && e.text === 'Gelände −1,20 bis +0,40 m bezogen auf ±0,00'));
  assert.ok(g.bbox.x0 < ohne.bbox.x0, 'sheet grows with the terrain');
});

test('terrain below ±0,00: the facade reaches down to it, terrain above leaves the facade foot at ±0,00', () => {
  const unterkante = (g) => Math.max(...g.elemente.filter((e) => e.ebene === 'fassade').flatMap((e) => e.pts.map((p) => p.z)));
  const eben = isoGrafik({ model: modell });
  const fallend = isoGrafik({ model: modell, gelaende: (p) => -0.1 * p.z });
  const steigend = isoGrafik({ model: modell, gelaende: () => 0.5 });
  // front corner (10, 8): ground −0.8 m → the drawing reaches 0.8 m lower (z = −up)
  assert.ok(Math.abs(unterkante(fallend) - unterkante(eben) - 0.8) < 1e-9);
  assert.ok(Math.abs(unterkante(steigend) - unterkante(eben)) < 1e-9);
});
