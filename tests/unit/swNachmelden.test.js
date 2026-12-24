// swNachmelden.test.js — first visit of the offline build: files loaded before the service worker took over are reported to it
// (src/demo/swNachmelden.js); the reader files of the IFC worker belong to the warm-up (scripts/sw-inhalt.mjs).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eigeneAssets, meldeGeladenes } from '../../src/demo/swNachmelden.js';
import { WARMUP_MUSTER, SHELL_MUSTER } from '../../scripts/sw-inhalt.mjs';

const O = 'https://beispiel.test';

function umgebung(/** @type {any} */ controller) {
  const gesendet = /** @type {any[]} */ ([]); const hoerer = /** @type {Function[]} */ ([]);
  const sw = /** @type {any} */ ({ controller, addEventListener: (/** @type {string} */ typ, /** @type {Function} */ f) => { assert.equal(typ, 'controllerchange'); hoerer.push(f); } });
  let melden = /** @type {any} */ (null); let getrennt = false; let spaeter = /** @type {any} */ (null);
  const fenster = /** @type {any} */ ({ location: { origin: O }, performance: {}, setTimeout: (/** @type {Function} */ f) => { spaeter = f; },
    PerformanceObserver: class { constructor(/** @type {Function} */ f) { melden = (/** @type {string[]} */ n) => f({ getEntries: () => n.map((name) => ({ name })) }); } observe(/** @type {any} */ o) { assert.deepEqual(o, { type: 'resource', buffered: true }); } disconnect() { getrennt = true; } } });
  return { sw, fenster, gesendet, uebernahme: () => { sw.controller = { postMessage: (/** @type {any} */ m) => gesendet.push(m) }; hoerer.forEach((f) => f()); },
    melden: (/** @type {string[]} */ n) => melden(n), hoerer, ende: () => { spaeter(); return getrennt; } };
}

describe('first visit', () => {
  it('names only own build files, each once', () => {
    assert.deepEqual(eigeneAssets([`${O}/app/assets/a.js`, `${O}/app/assets/a.js`, `${O}/app/api/x`, `${O}/assets/b.js`, 'https://karten.test/app/assets/c.js'], O, '/app/'), [`${O}/app/assets/a.js`]);
  });
  it('reports earlier and still running loads after the hand-over, then stops', () => {
    const u = umgebung(null);
    assert.equal(meldeGeladenes({ sw: u.sw, basis: '/app/', fenster: u.fenster }), true);
    assert.equal(u.gesendet.length, 0);
    u.uebernahme();
    u.melden([`${O}/app/assets/Seite.js`, `${O}/app/api/projekte`]); u.melden([`${O}/app/api/x`]); u.melden([`${O}/app/assets/spaet.js`]);
    assert.deepEqual(u.gesendet, [{ typ: 'besucht', urls: [`${O}/app/assets/Seite.js`] }, { typ: 'besucht', urls: [`${O}/app/assets/spaet.js`] }]);
    assert.equal(u.ende(), true);
  });
  it('does nothing when a worker already controls the page', () => {
    const u = umgebung({ postMessage() {} });
    assert.equal(meldeGeladenes({ sw: u.sw, basis: '/app/', fenster: u.fenster }), false);
    assert.equal(u.hoerer.length, 0);
  });
});

describe('IFC reader files', () => {
  it('belong to the warm-up, not to the shell; the viewer page does not', () => {
    for (const n of ['ifcLesen.worker-C13rU7ZI.js', 'ifcWasm-Blm3686M.js', 'ifcImport-BPqXlMI6.js', 'ifc-3haG9QhG.js']) {
      assert.ok(WARMUP_MUSTER.some((m) => m.test(n)), n); assert.ok(!SHELL_MUSTER.some((m) => m.test(n)), n);
    }
    assert.ok(!WARMUP_MUSTER.some((m) => m.test('IfcViewer-BYRQOsmn.js')));
  });
});
