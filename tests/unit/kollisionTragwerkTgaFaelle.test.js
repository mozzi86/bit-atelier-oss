// Cases written by the plan session (13.12.2026). kollisionTragwerkTga.test.js — clash check structure ↔ building services on the floor plan (@designer/lib/kollisionTragwerkTga.js,
// PLAN-10X V8): clipping, one finding per line and obstacle, storey filter, only load-bearing walls, stable keys, plan graphic.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  segmentImPolygon, kollisionenTragwerkTga, kollisionSatz, kollisionenAuf,
  STUETZE_STANDARD_M, BOX_MIN_M, KOLLISION_FARBE,
} from '@designer/lib/kollisionTragwerkTga';

const QUADRAT = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }];
const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

/** Network edge helper: straight line from a to b on a storey. */
const kante = (id, a, b, extra = {}) => ({ id, gewerk: 'heizung', dn: 50, level: 0, points: [a, b], ...extra });

describe('segmentImPolygon', () => {
  it('clips a crossing segment to the polygon', () => {
    const st = segmentImPolygon({ x: -1, z: 1 }, { x: 3, z: 1 }, QUADRAT);
    assert.ok(st);
    nah(st[0].x, 0); nah(st[1].x, 2); nah(st[0].z, 1); nah(st[1].z, 1);
  });
  it('works for both polygon orientations', () => {
    const cw = [...QUADRAT].reverse();
    const st = segmentImPolygon({ x: 1, z: -5 }, { x: 1, z: 5 }, cw);
    assert.ok(st);
    nah(st[0].z, 0); nah(st[1].z, 2);
  });
  it('returns null for a segment that misses or only touches a corner', () => {
    assert.equal(segmentImPolygon({ x: 3, z: 0 }, { x: 5, z: 2 }, QUADRAT), null);
    assert.equal(segmentImPolygon({ x: -1, z: 3 }, { x: 3, z: -1 }, [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }]), null);
  });
  it('keeps a segment that lies fully inside', () => {
    const st = segmentImPolygon({ x: 0.5, z: 0.5 }, { x: 1.5, z: 1.5 }, QUADRAT);
    assert.ok(st);
    nah(st[0].x, 0.5); nah(st[1].x, 1.5);
  });
  it('rejects a degenerate polygon', () => {
    assert.equal(segmentImPolygon({ x: 0, z: 0 }, { x: 1, z: 1 }, [{ x: 0, z: 0 }, { x: 1, z: 1 }]), null);
    assert.equal(segmentImPolygon({ x: 0, z: 0 }, { x: 1, z: 1 }, undefined), null);
  });
});

describe('kollisionenTragwerkTga', () => {
  it('a line through a column is a "kollision", a beam crossing a "durchbruch"', () => {
    const netz = { kanten: [kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] };
    const stuetzen = [{ id: 'S1', x: 3, z: 5, level: 0 }];
    const statik = { traeger: [{ id: 'T1', a: { x: 7, z: 0 }, b: { x: 7, z: 10 }, level: 0 }] };
    const f = kollisionenTragwerkTga({ netz, statik, stuetzen });
    assert.equal(f.length, 2);
    assert.deepEqual(f.map((x) => [x.nr, x.art, x.gegen, x.gegenId]), [[1, 'kollision', 'stuetze', 'S1'], [2, 'durchbruch', 'traeger', 'T1']]);
    assert.equal(f[0].schluessel, 'k1|stuetze|S1');
    assert.equal(f[0].dn, 50);
  });

  it('a column without size uses the default edge length', () => {
    const netz = { kanten: [kante('k1', { x: 0, z: 0 }, { x: 10, z: 0 })] };
    const f = kollisionenTragwerkTga({ netz, stuetzen: [{ id: 'S1', x: 5, z: 0 }] });
    assert.equal(f.length, 1);
    // box spans the clipped part (column width) plus the pipe radius
    nah(f[0].box.x1 - f[0].box.x0, STUETZE_STANDARD_M + 2 * 0.025);
    // a line just outside the default column is no clash
    const vorbei = kollisionenTragwerkTga({ netz: { kanten: [kante('k2', { x: 0, z: 0.21 }, { x: 10, z: 0.21 })] }, stuetzen: [{ id: 'S1', x: 5, z: 0 }] });
    assert.equal(vorbei.length, 0);
  });

  it('only load-bearing walls count', () => {
    const netz = { kanten: [kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] };
    const waende = [
      { id: 'W1', a: { x: 4, z: 0 }, b: { x: 4, z: 10 }, level: 0, tragend: true },
      { id: 'W2', a: { x: 6, z: 0 }, b: { x: 6, z: 10 }, level: 0, tragend: false },
      { id: 'W3', a: { x: 8, z: 0 }, b: { x: 8, z: 10 }, level: 0 },
    ];
    const f = kollisionenTragwerkTga({ netz, waende });
    assert.deepEqual(f.map((x) => x.gegenId), ['W1']);
    assert.equal(f[0].art, 'durchbruch');
  });

  it('obstacles on another storey are ignored; the level filter limits the result', () => {
    const netz = { kanten: [kante('k0', { x: 0, z: 5 }, { x: 10, z: 5 }), kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 }, { level: 1 })] };
    const stuetzen = [{ id: 'S0', x: 3, z: 5, level: 0 }, { id: 'S1', x: 3, z: 5, level: 1 }];
    const alle = kollisionenTragwerkTga({ netz, stuetzen });
    assert.deepEqual(alle.map((x) => x.schluessel), ['k0|stuetze|S0', 'k1|stuetze|S1']);
    const og = kollisionenTragwerkTga({ netz, stuetzen, level: 1 });
    assert.deepEqual(og.map((x) => [x.schluessel, x.nr, x.level]), [['k1|stuetze|S1', 1, 1]]);
  });

  it('one finding per line and obstacle even when several segments cross it', () => {
    // zig-zag line entering the beam strip twice
    const netz = { kanten: [{ id: 'k1', gewerk: 'lueftung', dn: 160, level: 0,
      points: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 2 }, { x: 0, z: 2 }] }] };
    const statik = { traeger: [{ id: 'T1', a: { x: 3, z: -1 }, b: { x: 3, z: 3 }, level: 0 }] };
    const f = kollisionenTragwerkTga({ netz, statik });
    assert.equal(f.length, 1);
    assert.ok(f[0].box.z0 < 0 && f[0].box.z1 > 2, 'box spans both crossings');
  });

  it('thin electric cables still get the minimum box', () => {
    const netz = { kanten: [kante('e1', { x: 0, z: 5 }, { x: 10, z: 5 }, { gewerk: 'elektro', dn: 2.5 })] };
    const statik = { traeger: [{ id: 'T1', a: { x: 5, z: 0 }, b: { x: 5, z: 10 }, level: 0 }] };
    const [f] = kollisionenTragwerkTga({ netz, statik });
    assert.ok(f.box.z1 - f.box.z0 >= 2 * BOX_MIN_M - 1e-9);
  });

  it('keys are stable when unrelated lines are added (tick state survives)', () => {
    const stuetzen = [{ id: 'S1', x: 3, z: 5, level: 0 }];
    const a = kollisionenTragwerkTga({ netz: { kanten: [kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] }, stuetzen });
    const b = kollisionenTragwerkTga({ netz: { kanten: [kante('k0', { x: 0, z: 9 }, { x: 10, z: 9 }), kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] }, stuetzen });
    assert.equal(a[0].schluessel, b.find((x) => x.kanteId === 'k1').schluessel);
  });

  it('empty or broken input gives no findings and does not throw', () => {
    assert.deepEqual(kollisionenTragwerkTga(), []);
    assert.deepEqual(kollisionenTragwerkTga({ netz: { kanten: [{ id: 'x', points: [{ x: 0, z: 0 }] }] }, stuetzen: [{ x: NaN, z: 0 }] }), []);
  });
});

describe('kollisionSatz', () => {
  it('names trade, DN, obstacle and the action', () => {
    const [f] = kollisionenTragwerkTga({ netz: { kanten: [kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] }, stuetzen: [{ id: 'S1', x: 3, z: 5 }] });
    assert.equal(kollisionSatz(f), '1. Heizung DN 50 gegen Stütze S1: Leitung durch Stütze – umlegen');
  });
  it('electric lines show mm² and the translator is applied', () => {
    const [f] = kollisionenTragwerkTga({ netz: { kanten: [kante('e1', { x: 0, z: 5 }, { x: 10, z: 5 }, { gewerk: 'elektro', dn: 2.5 })] },
      statik: { traeger: [{ id: 'T1', a: { x: 5, z: 0 }, b: { x: 5, z: 10 } }] } });
    const s = kollisionSatz(f, (x) => `[${x}]`);
    assert.match(s, /2\.5 mm²/);
    assert.match(s, /\[Träger\]/);
    assert.match(s, /\[Durchbruch oder Unterführung mit Tragwerksplanung klären\]/);
  });
});

describe('kollisionenAuf', () => {
  const grafik = { elemente: [{ art: 'poly', pts: [] }], bbox: { x0: 0, z0: 0, x1: 10, z1: 10 } };
  const funde = kollisionenTragwerkTga({ netz: { kanten: [kante('k1', { x: 0, z: 5 }, { x: 10, z: 5 })] },
    stuetzen: [{ id: 'S1', x: 3, z: 5 }], statik: { traeger: [{ id: 'T1', a: { x: 7, z: 0 }, b: { x: 7, z: 10 } }] } });

  it('without findings the graphic comes back as a copy', () => {
    const aus = kollisionenAuf(grafik, []);
    assert.notEqual(aus, grafik);
    assert.notEqual(aus.elemente, grafik.elemente);
    assert.deepEqual(aus.elemente, grafik.elemente);
    assert.deepEqual(aus.bbox, grafik.bbox);
  });

  it('adds red boxes with numbers and the tick list below, without touching the input', () => {
    const vorher = grafik.elemente.length;
    const aus = kollisionenAuf(grafik, funde, { massstab: 100 });
    assert.equal(grafik.elemente.length, vorher);
    const neu = aus.elemente.slice(vorher);
    assert.ok(neu.every((e) => e.ebene === 'kollision'));
    const boxen = neu.filter((e) => e.art === 'poly' && e.stroke === KOLLISION_FARBE);
    assert.equal(boxen.length, 2);
    const nummern = neu.filter((e) => e.art === 'text' && e.farbe === KOLLISION_FARBE).map((e) => e.text);
    assert.deepEqual(nummern, ['1', '2']);
    assert.ok(aus.bbox.z1 > grafik.bbox.z1, 'drawing grows downward for the list');
    assert.ok(neu.some((e) => e.art === 'text' && /^1\. Heizung/.test(e.text)));
  });

  it('ticked findings get a dashed box and a tick mark', () => {
    const offen = kollisionenAuf(grafik, funde);
    const erledigt = kollisionenAuf(grafik, funde, { erledigt: [funde[0].schluessel] });
    const box = (/** @type {any} */ g) => g.elemente.filter((e) => e.stroke === KOLLISION_FARBE);
    assert.equal(box(offen)[0].dash, undefined);
    assert.equal(box(erledigt)[0].dash, '2 1');
    assert.equal(box(erledigt)[1].dash, undefined);
    const haken = (/** @type {any} */ g) => g.elemente.filter((e) => e.offen === true).length;
    assert.equal(haken(offen), 0);
    assert.equal(haken(erledigt), 1);
  });
});
