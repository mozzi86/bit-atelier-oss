// kantenMasse.test.js — edge dimension labels of a massing outline (@core/lib/massing/kantenMasse.js, PLAN-10X V6).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kantenMasse } from '@core/lib/massing/kantenMasse';

describe('kantenMasse', () => {
  it('rectangle: four lengths, labels outside, no angles (all 90°)', () => {
    const m = kantenMasse([{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 9 }, { x: 0, y: 9 }]);
    assert.deepEqual(m.map((k) => k.laenge_m), [12, 9, 12, 9]);
    assert.ok(m.every((k) => k.innenwinkel_grad === null));
    assert.deepEqual(m[0].pos, { x: 6, y: -1.2 }); // top edge: label above
    assert.equal(m[1].pos.x, 13.2); // right edge: label to the right
  });
  it('text never upside down: rotation within (−90, 90]', () => {
    const m = kantenMasse([{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 9 }, { x: 0, y: 9 }]);
    assert.ok(m.every((k) => k.drehung_grad > -90 && k.drehung_grad <= 90));
    assert.equal(m[2].drehung_grad, 0); // bottom edge runs right→left, still reads left→right
  });
  it('slanted corner shows its inner angle; reflex corners count from inside, 270° stays unlabelled', () => {
    const schief = kantenMasse([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 14, y: 6 }, { x: 0, y: 6 }]);
    assert.ok(schief.some((k) => k.innenwinkel_grad !== null && k.innenwinkel_grad !== 90));
    const l = kantenMasse([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 4, y: 6 }, { x: 4, y: 10 }, { x: 0, y: 10 }]);
    assert.ok(l.every((k) => k.innenwinkel_grad === null)); // the reflex 270° corner is orthogonal too: no angle label
    const pfeil = kantenMasse([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 3 }, { x: 10, y: 6 }, { x: 0, y: 6 }]);
    assert.ok(pfeil.some((k) => (k.innenwinkel_grad ?? 0) > 180)); // a reflex notch reports more than 180°
  });
  it('skips edges shorter than the minimum and returns nothing for a degenerate outline', () => {
    assert.equal(kantenMasse([{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: 0.2, y: 5 }, { x: 0, y: 5 }]).length, 2);
    assert.deepEqual(kantenMasse([{ x: 0, y: 0 }, { x: 1, y: 0 }]), []);
  });
});
