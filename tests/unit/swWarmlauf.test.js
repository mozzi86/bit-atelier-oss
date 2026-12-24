// swWarmlauf.test.js — warm-up of the offline build (BO-2): the page really asks the service worker for the IFC files
// (src/demo/swWarmlauf.js, called by src/demo/swRegistrierung.js), once, and only in the browser version.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { planeWarmlauf } from '../../src/demo/swWarmlauf.js';

const WURZEL = fileURLToPath(new URL('../../', import.meta.url));

/** Browser stand-in; `uebernahme()` is the moment a worker takes over, `ruhe()` runs what waits for an idle moment. */
function umgebung({ gesteuert = false, leerlauf = true, sparen = false } = {}) {
  const gesendet = /** @type {any[]} */ ([]); const wartend = /** @type {Function[]} */ ([]); let hoerer = /** @type {any[]} */ ([]); const registriert = /** @type {any[]} */ ([]);
  const steuerung = { postMessage: (/** @type {any} */ m) => gesendet.push(m) };
  const sw = /** @type {any} */ ({ controller: gesteuert ? steuerung : null,
    addEventListener: (/** @type {string} */ typ, /** @type {Function} */ f, /** @type {any} */ o) => { if (typ === 'controllerchange') hoerer.push([f, o?.once]); },
    register: async (/** @type {string} */ url) => { registriert.push(url); return { addEventListener() {} }; } });
  const fenster = /** @type {any} */ ({ navigator: { serviceWorker: sw, connection: { saveData: sparen } }, setTimeout: (/** @type {Function} */ f) => wartend.push(f),
    ...(leerlauf ? { requestIdleCallback: (/** @type {Function} */ f, /** @type {any} */ o) => { assert.ok(o.timeout > 0); wartend.push(f); } } : {}) });
  return { sw, fenster, gesendet, registriert, ruhe: () => wartend.splice(0).forEach((f) => f()),
    uebernahme: () => { sw.controller = steuerung; const alle = hoerer; hoerer = alle.filter(([, einmal]) => !einmal); alle.forEach(([f]) => f()); } };
}
const warm = (/** @type {any[]} */ m) => m.filter((x) => x.typ === 'warmup').length;

describe('warm-up message', () => {
  for (const leerlauf of [true, false]) it(`first visit: exactly one message after the hand-over (${leerlauf ? 'requestIdleCallback' : 'Safari without it'})`, () => {
    const u = umgebung({ leerlauf });
    assert.equal(planeWarmlauf({ sw: u.sw, fenster: u.fenster }), true);
    u.ruhe(); assert.deepEqual(u.gesendet, []);
    u.uebernahme(); assert.deepEqual(u.gesendet, [], 'not before the page is idle');
    u.ruhe(); u.uebernahme(); u.ruhe();
    assert.deepEqual(u.gesendet, [{ typ: 'warmup' }]);
  });
  it('later visit: the running worker is asked without a hand-over (new cache after an accepted update)', () => {
    const u = umgebung({ gesteuert: true });
    planeWarmlauf({ sw: u.sw, fenster: u.fenster }); u.ruhe();
    assert.deepEqual(u.gesendet, [{ typ: 'warmup' }]);
  });
  it('nothing is loaded when the browser asks to save data', () => {
    const u = umgebung({ gesteuert: true, sparen: true });
    assert.equal(planeWarmlauf({ sw: u.sw, fenster: u.fenster }), false); u.ruhe();
    assert.deepEqual(u.gesendet, []);
  });
});

describe('registration', () => {
  /** The real module, built by Vite for a mode. @param {string} modus @param {any} u @param {boolean} [huelle] */
  async function registriere(modus, u, huelle = false) {
    const bau = /** @type {any} */ (await build({ root: WURZEL, configFile: false, envFile: false, publicDir: false, logLevel: 'silent', mode: modus, base: '/app/',
      resolve: { alias: { '@core': `${WURZEL}packages/nova-core/src`, '@': `${WURZEL}src` } },
      build: { write: false, minify: false, lib: { entry: `${WURZEL}src/demo/swRegistrierung.js`, formats: ['cjs'], fileName: 'sw' } } }));
    const modul = { exports: /** @type {any} */ ({}) };
    new Function('module', 'exports', 'window', 'navigator', 'globalThis', bau[0].output[0].code)(modul, modul.exports, u.fenster, u.fenster.navigator, { isTauri: huelle });
    await modul.exports.registriereSw(() => {});
  }
  it('of the browser version asks for the warm-up', async () => {
    const u = umgebung();
    await registriere('lokal', u);
    assert.deepEqual(u.registriert, ['/app/sw.js']);
    u.uebernahme(); u.ruhe();
    assert.equal(warm(u.gesendet), 1);
  });
  it('sends nothing in the office build and in the desktop shell', async () => {
    for (const [modus, huelle] of /** @type {Array<[string, boolean]>} */ ([['production', false], ['lokal', true]])) {
      const u = umgebung({ gesteuert: true });
      await registriere(modus, u, huelle); u.ruhe();
      assert.deepEqual([u.registriert, u.gesendet], [[], []], modus);
    }
  });
});
