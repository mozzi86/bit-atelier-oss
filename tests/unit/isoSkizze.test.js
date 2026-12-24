// isoSkizze.test.js — isometric sheets (@core/lib/druck/isoSkizze.js): projection, valid SVG with view box, dimensions and price
// as text, no fixed colours, labels escaped.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { iso, schrankBlatt, carportBlatt, zaunBlatt, gaubenSchnitt } from '@core/lib/druck/isoSkizze';

const gueltig = (/** @type {string} */ svg) => {
  assert.match(svg, /^<svg [^>]*viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(svg), 'no fixed colours');
  assert.ok(!svg.includes('NaN'));
};

describe('isoSkizze', () => {
  it('projects x to the lower right and z up', () => {
    const [px, py] = iso(1, 0, 0, 10);
    assert.ok(px > 0 && py > 0);
    assert.deepEqual(iso(0, 0, 1, 10), [0, -10]);
  });
  it('cupboard/shelf with dimensions and price', () => {
    const svg = schrankBlatt({ titel: 'Regal <Vorrat>', breite: 2.3, tiefe: 0.3, hoehe: 2.0, offen: true, preis: 1800 });
    gueltig(svg);
    assert.ok(svg.includes('2,3 m') && svg.includes('0,3 m') && svg.includes('2 m'));
    assert.ok(svg.includes('1.800 €'));
    assert.ok(svg.includes('Regal &lt;Vorrat&gt;'));
  });
  it('carport, fence with gate, dormer section', () => {
    gueltig(carportBlatt({ titel: 'Carport', stellplaetze: 2, tiefe: 5.5, hoehe: 2.6, preis: 12000 }));
    const zaun = zaunBlatt({ titel: 'Zaun', laenge: 12, hoehe: 1.2, torBreite: 1.0, preis: 3000 });
    gueltig(zaun);
    assert.ok(zaun.includes('Tor 1 m'));
    for (const art of /** @type {const} */ (['schlepp', 'spitz'])) {
      const g = gaubenSchnitt({ titel: `Variante ${art}`, spannweite: 9, kniestock: 0.75, dachneigung: 38, gaube: { art, neigung: art === 'schlepp' ? 15 : 42, breite: 2.5 } });
      gueltig(g);
      assert.ok(g.includes('Kniestock 0,75 m'));
    }
  });
});
