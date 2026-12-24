// Roof use (green roof from the drainage layer, PV from the energy systems) and its drawing on the isometric sheet (12.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dachBelegungAus, dachFlaecheM2, MODUL } from '@designer/lib/dachBelegung.js';
import { isoGrafik } from '@designer/lib/isoGrafik.js';

const flach = { footprint: [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 10 }, { x: 0, z: 10 }], storeys: 2, storeyHeight: 3, parapetHeight: 0.5, fusshoehe_m: 0, levels: [] };

test('roof use comes from the two owners, nothing is guessed', () => {
  const b = dachBelegungAus({
    entwaesserung: { nutzung: { flaechen: [{ art: 'gruendachExtensiv', m2: 60 }, { art: 'flachdach', m2: 60 }] } },
    energySystems: [{ type: 'Photovoltaik', capacity_kw: 8 }, { type: 'Wärmepumpe', capacity_kw: 9 }],
    dachFlaeche_m2: 120,
  });
  assert.equal(b.gruen_m2, 60);
  assert.equal(b.gruenAnteil, 0.5);
  assert.equal(b.pv_kwp, 8);
  assert.equal(b.module, Math.ceil(8 / 0.2 / (MODUL.breite_m * MODUL.laenge_m)));
  assert.deepEqual(dachBelegungAus({}), { gruen_m2: 0, gruenAnteil: 0, pv_kwp: 0, pv_m2: 0, module: 0, ueberbelegt: false });
  assert.equal(dachFlaecheM2(flach, null), 120);
});

test('flat roof: modules inside the setback, green roof tinted and named', () => {
  const g = isoGrafik({ model: flach, belegung: { gruen_m2: 60, gruenAnteil: 0.5, pv_kwp: 4, module: 6 } });
  assert.equal(g.elemente.filter((e) => e.ebene === 'pv').length, 6);
  assert.notEqual(g.elemente.find((e) => e.ebene === 'dach').fill, '#e7e5e4');
  const texte = g.elemente.filter((e) => e.art === 'text').map((e) => e.text);
  assert.ok(texte.some((s) => s.includes('4 kWp') && s.includes('6 Module')), texte.join(' | '));
  assert.ok(texte.some((s) => s.includes('Gründach 60 m²')));
});

test('more modules than the roof holds: the sheet says how many fit', () => {
  const g = isoGrafik({ model: flach, belegung: { gruen_m2: 0, gruenAnteil: 0, pv_kwp: 100, module: 999 } });
  const n = g.elemente.filter((e) => e.ebene === 'pv').length;
  assert.ok(n > 0 && n < 999);
  assert.ok(g.elemente.some((e) => e.art === 'text' && e.text.includes(`${n} von 999`)));
});

test('pitched roof: modules on the visible south face', async () => {
  const { globalesDach } = await import('@core/lib/bauteil/dachGeometrie.js');
  const { efhModellMitKniestock, efhGeschosseMitKniestock } = await import('./fixtures/efh-108.js');
  const model = efhModellMitKniestock(1), gs = efhGeschosseMitKniestock(1), dach = globalesDach(model, 'sattel', 45, gs);
  assert.ok(dachFlaecheM2(model, dach) > dachFlaecheM2(model, null)); // inclined faces are larger than the plan area
  const g = isoGrafik({ model, dach, geschosse: gs, belegung: { gruen_m2: 0, gruenAnteil: 0, pv_kwp: 4, module: 6 } });
  assert.ok(g.elemente.filter((e) => e.ebene === 'pv').length > 0);
});
