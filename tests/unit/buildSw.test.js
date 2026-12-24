// Phase 69-04: PRECACHE/WARMUP split in the service-worker build. Tests run
// against the pure builders in scripts/sw-inhalt.mjs with a fixture directory
// (no real build needed) — plan Task 1: WARMUP contains both WASM (+ the ifc
// chunk, P-10 addendum), PRECACHE contains none, the version hash changes
// when either list changes, an empty WARMUP list does not break.
//
// NOTE: scripts/*.mjs run in plain node without the alias loader — relative
// imports only.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  SHELL_MUSTER, WARMUP_MUSTER,
  ausAssets, bauePrecache, baueWarmup, festeInhalte, seitenDateien, versionsHash,
} from '../../scripts/sw-inhalt.mjs';

/** Fixture dist folder with representative file names. */
let dist;
before(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-inhalt-test-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.mkdirSync(path.join(dist, 'beispiel'));
  fs.mkdirSync(path.join(dist, 'icons'));
  for (const f of [
    'index-abc123.js',        // shell
    'vendor-def456.js',       // shell
    'motion-ghi789.js',       // shell
    'index-abc123.css',       // shell
    'web-ifc-DaBphSR1.wasm',  // warmup (WASM)
    'planegcs-r8EUavAY.wasm', // warmup (WASM)
    'ifc-XYZ789.js',          // warmup (P-10: largest chunk)
    'karte-LLL111.js',        // lazy route chunk — neither list
  ]) fs.writeFileSync(path.join(dist, 'assets', f), 'x');
  fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(dist, 'beispiel', 'musterprojekt.ifc'), 'IFC');
  fs.writeFileSync(path.join(dist, 'icons', 'icon-192.png'), 'png');
  fs.writeFileSync(path.join(dist, 'manifest.webmanifest'), '{}');
});

after(() => {
  fs.rmSync(dist, { recursive: true, force: true });
});

describe('sw-inhalt — Listentrennung (69-04)', () => {
  it('PRECACHE enthält Shell, Beispiel, Icons und Manifest — KEIN WASM, keinen ifc-Chunk', () => {
    const p = bauePrecache({ dist, basis: '/demo/', manifest: 'manifest.webmanifest' });
    assert.ok(p.includes('/demo/'), 'Einstieg');
    assert.ok(p.includes('/demo/index.html'));
    assert.ok(p.includes('/demo/assets/index-abc123.js'), 'Shell-JS');
    assert.ok(p.includes('/demo/assets/index-abc123.css'), 'Shell-CSS');
    assert.ok(p.includes('/demo/beispiel/musterprojekt.ifc'), 'Beispielmodell');
    assert.ok(p.includes('/demo/icons/icon-192.png'), 'Icons');
    assert.ok(p.includes('/demo/manifest.webmanifest'), 'Manifest');
    assert.equal(p.some((x) => /\.wasm$/.test(x)), false, 'kein WASM im Precache');
    assert.equal(p.some((x) => /ifc-.*\.js$/.test(x)), false, 'kein ifc-Chunk im Precache');
    assert.equal(p.includes('/demo/assets/karte-LLL111.js'), false, 'lazy Routen-Chunk bleibt draußen');
  });

  it('WARMUP enthält beide WASM UND den ifc-Chunk (P-10), sortiert', () => {
    const w = baueWarmup({ dist, basis: '/demo/' });
    assert.equal(w.length, 3);
    assert.ok(w.includes('/demo/assets/web-ifc-DaBphSR1.wasm'));
    assert.ok(w.includes('/demo/assets/planegcs-r8EUavAY.wasm'));
    assert.ok(w.includes('/demo/assets/ifc-XYZ789.js'));
    assert.deepEqual(w, [...w].sort(), 'sortiert');
  });

  it('leere WARMUP-Liste bricht nicht (leerer assets-Ordner)', () => {
    const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-leer-'));
    fs.mkdirSync(path.join(leer, 'assets'));
    assert.deepEqual(baueWarmup({ dist: leer, basis: '/demo/' }), []);
    // and the version hash still works with an empty warmup list
    assert.match(versionsHash(['/demo/'], []), /^[0-9a-f]{12}$/);
    fs.rmSync(leer, { recursive: true, force: true });
  });

  it('fehlender assets-Ordner → leere Listen statt Crash', () => {
    const leer = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-ohne-'));
    assert.deepEqual(ausAssets(leer, WARMUP_MUSTER, '/demo/'), []);
    assert.deepEqual(baueWarmup({ dist: leer, basis: '/demo/' }), []);
    fs.rmSync(leer, { recursive: true, force: true });
  });
});

describe('sw-inhalt — Versions-Hash über BEIDE Listen (69-04)', () => {
  it('ändert sich bei Änderung der PRECACHE-Liste', () => {
    const w = ['/demo/assets/x.wasm'];
    assert.notEqual(versionsHash(['/demo/a'], w), versionsHash(['/demo/b'], w));
  });

  it('ändert sich bei Änderung der WARMUP-Liste (vor 69-04 unmöglich — da gab es nur eine Liste)', () => {
    const p = ['/demo/a'];
    assert.notEqual(versionsHash(p, ['/demo/x.wasm']), versionsHash(p, ['/demo/y.wasm']));
  });

  it('identische Listen → identischer Hash; # trennt die Listen eindeutig', () => {
    assert.equal(versionsHash(['/a'], ['/b']), versionsHash(['/a'], ['/b']));
    // Without the separator, ['a|b'] + [] would equal ['a'] + ['b'].
    assert.notEqual(versionsHash(['/a|/b'], []), versionsHash(['/a'], ['/b']));
  });
});

describe('sw-inhalt — Muster-Tabellen', () => {
  it('SHELL_MUSTER trifft index/vendor/motion JS+CSS, aber kein WASM und keinen ifc-Chunk', () => {
    assert.ok(SHELL_MUSTER.some((m) => m.test('index-abc.js')));
    assert.ok(SHELL_MUSTER.some((m) => m.test('vendor-abc.js')));
    assert.ok(SHELL_MUSTER.some((m) => m.test('motion-abc.js')));
    assert.ok(SHELL_MUSTER.some((m) => m.test('index-abc.css')));
    assert.equal(SHELL_MUSTER.some((m) => m.test('web-ifc-x.wasm')), false);
    assert.equal(SHELL_MUSTER.some((m) => m.test('ifc-XYZ.js')), false);
  });

  it('WARMUP_MUSTER trifft beide WASM + ifc-Chunk, nichts aus der Shell', () => {
    assert.ok(WARMUP_MUSTER.some((m) => m.test('web-ifc-x.wasm')));
    assert.ok(WARMUP_MUSTER.some((m) => m.test('planegcs-x.wasm')));
    assert.ok(WARMUP_MUSTER.some((m) => m.test('ifc-XYZ789.js')));
    assert.equal(WARMUP_MUSTER.some((m) => m.test('index-abc.js')), false);
    assert.equal(WARMUP_MUSTER.some((m) => m.test('vendor-abc.js')), false);
  });
});

/** Vite manifest of a small build: two IFC pages, one of them with a lazy component and a lazy library, one other page. */
const BAU = {
  'index.html': { file: 'assets/index-a.js', imports: ['_vendor.js'], css: ['assets/index-a.css'] },
  '_vendor.js': { file: 'assets/vendor-a.js' },
  '_ModelCheck.js': { file: 'assets/ModelCheck-a.js', name: 'ModelCheck', isDynamicEntry: true, imports: ['index.html', '_card.js'], css: ['assets/ModelCheck-a.css'], dynamicImports: ['c/Karte.jsx', 'l/pdf.js'] },
  '_card.js': { file: 'assets/card-a.js', imports: ['_vendor.js'] },
  'c/Karte.jsx': { file: 'assets/Karte-a.js', name: 'Karte', isDynamicEntry: true, imports: ['_teil.js'] },
  '_teil.js': { file: 'assets/teil-a.js' },
  'l/pdf.js': { file: 'assets/pdf-a.js', name: 'pdf', isDynamicEntry: true },
  'p/IfcViewer.jsx': { file: 'assets/IfcViewer-a.js', name: 'IfcViewer', isDynamicEntry: true, imports: ['_card.js'] },
  'p/People.jsx': { file: 'assets/People-a.js', name: 'People', isDynamicEntry: true },
};
const SEITEN = ['assets/IfcViewer-a.js', 'assets/Karte-a.js', 'assets/ModelCheck-a.css', 'assets/ModelCheck-a.js', 'assets/card-a.js', 'assets/teil-a.js'];

describe('sw-inhalt — IFC pages in the warm-up (BO-2)', () => {
  it('takes the pages with everything they need to open, without the start files, single actions and other pages', () => {
    assert.deepEqual(seitenDateien(BAU, ['ModelCheck', 'IfcViewer']).sort(), SEITEN);
    const w = baueWarmup({ dist, basis: '/app/', bau: BAU });
    for (const f of [...SEITEN, 'assets/ifc-XYZ789.js', 'assets/web-ifc-DaBphSR1.wasm']) assert.ok(w.includes(`/app/${f}`), f);
    assert.equal(w.length, SEITEN.length + 3);
  });
  it('contains the small files the PDF exports load on click; a renamed one turns this red', () => {
    const lib = (/** @type {string} */ p) => fs.readFileSync(fileURLToPath(new URL(`../../packages/${p}`, import.meta.url)), 'utf8');
    const quellen = ['nova-core/src/lib/pdf.js', 'nova-ifc-viewer/src/lib/befundkartePdf.js', 'nova-ifc-viewer/src/components/Befundkarte.jsx'];
    const module = new Set(quellen.flatMap((q) => [...lib(q).matchAll(/import\(["'](@[^"']+)["']\)/g)].map((m) => path.basename(m[1], '.js'))));
    assert.deepEqual([...module].sort(), ['befundkartePdf', 'bueroDruck', 'pdfMetadaten']);
    const bau = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-pdf-'));
    fs.mkdirSync(path.join(bau, 'assets'));
    for (const m of module) fs.writeFileSync(path.join(bau, 'assets', `${m}-a.js`), 'x');
    const w = baueWarmup({ dist: bau, basis: '/app/' });
    fs.rmSync(bau, { recursive: true, force: true });
    assert.deepEqual(w, ['/app/assets/befundkartePdf-a.js', '/app/assets/bueroDruck-a.js', '/app/assets/pdfMetadaten-a.js']);
  });
  it('a renamed page fails the build instead of silently leaving the list', () => {
    assert.throws(() => seitenDateien(BAU, ['Weg']), /Weg fehlt/);
  });
});

describe('generated service worker', () => {
  const O = 'https://beispiel.test';
  let ordner = '';
  /** Runs the real build script on a throw-away build folder and loads the worker with a cache stand-in. */
  function worker() {
    execFileSync(process.execPath, [path.join(ordner, 'scripts/build-sw.mjs')], { stdio: 'pipe' });
    const handler = /** @type {Record<string, Function>} */ ({}); const da = new Set(); const geladen = /** @type {any[]} */ ([]); const fehlt = new Set();
    const url = (/** @type {any} */ u) => new URL(typeof u === 'string' ? u : u.url, O).pathname;
    const add = async (/** @type {any} */ u) => { geladen.push(u); if (fehlt.has(url(u))) throw new TypeError('offline'); da.add(url(u)); };
    const cache = { add, addAll: (/** @type {any[]} */ l) => Promise.all(l.map(add)), match: async (/** @type {any} */ u) => (da.has(url(u)) ? {} : undefined) };
    vm.runInNewContext(fs.readFileSync(path.join(ordner, 'dist-lokal/sw.js'), 'utf8'), { URL, Request: class { constructor(/** @type {string} */ u, /** @type {any} */ o) { Object.assign(this, { url: u, ...o }); } },
      caches: { open: async () => cache }, self: { location: { origin: O }, addEventListener: (/** @type {string} */ t, /** @type {Function} */ f) => { handler[t] = f; } } });
    /** @param {string} typ @param {any} [data] resolves when everything given to waitUntil is done */
    const ereignis = async (typ, data) => { const w = /** @type {any[]} */ ([]); handler[typ]({ data, waitUntil: (/** @type {any} */ p) => w.push(p) }); assert.equal(w.length, 1, 'kept alive with waitUntil'); await w[0]; };
    return { da, geladen, fehlt, url, ereignis };
  }
  before(() => {
    ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-bau-test-'));
    fs.mkdirSync(path.join(ordner, 'scripts'));
    for (const f of ['build-sw.mjs', 'sw-modi.mjs', 'sw-inhalt.mjs', 'groessen.mjs', 'groessen-budget.mjs']) fs.copyFileSync(fileURLToPath(new URL(`../../scripts/${f}`, import.meta.url)), path.join(ordner, 'scripts', f));
    fs.cpSync(dist, path.join(ordner, 'dist-lokal'), { recursive: true });
    fs.writeFileSync(path.join(ordner, 'dist-lokal.manifest.json'), JSON.stringify(BAU));
  });
  after(() => fs.rmSync(ordner, { recursive: true, force: true }));

  it('the warm-up stores IFC library, WASM and pages; one missing file does not keep the others out (BO-2)', async () => {
    const w = worker();
    w.fehlt.add('/app/assets/teil-a.js'); w.da.add('/app/assets/card-a.js');
    await w.ereignis('message', { typ: 'warmup' });
    for (const f of ['ifc-XYZ789.js', 'web-ifc-DaBphSR1.wasm', 'ModelCheck-a.js', 'IfcViewer-a.js']) assert.ok(w.da.has(`/app/assets/${f}`), f);
    assert.ok(!w.geladen.some((u) => w.url(u) === '/app/assets/card-a.js'), 'already stored: not loaded again');
  });

  it('same file name, other content: new cache name for the sample project and the icons, none without a change (BO-3)', () => {
    const name = () => { worker(); return /const CACHE = '([^']+)'/.exec(fs.readFileSync(path.join(ordner, 'dist-lokal/sw.js'), 'utf8'))?.[1]; };
    const namen = [name()];
    assert.equal(name(), namen[0], 'same build, same cache');
    for (const [f, inhalt] of [['beispiel/musterprojekt.ifc', 'IFC neu'], ['icons/icon-192.png', 'png neu']]) {
      fs.writeFileSync(path.join(ordner, 'dist-lokal', f), inhalt);
      namen.push(name());
    }
    assert.equal(new Set(namen).size, 3);
    assert.equal(festeInhalte({ dist, basis: '/app/' }, ['/app/', '/app/index.html']), festeInhalte({ dist, basis: '/app/' }, []), 'the start document is network-first and stays out');
  });
  it('installs past the HTTP cache of the browser, which may hold the old file (BO-3)', async () => {
    const w = worker();
    await w.ereignis('install');
    assert.ok(w.da.has('/app/beispiel/musterprojekt.ifc') && w.da.has('/app/'));
    assert.ok(w.geladen.every((r) => r.cache === 'no-cache'));
  });
});
