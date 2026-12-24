// vite-schlank.test.js — small client build (scripts/vite-schlank.mjs, src/schrift.css): the shared IFC file is counted for the pages
// that load it and is
// lowered to the syntax of the build target, the manifest lies beside the build folder, the font rules are the package's own.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';
import { ifcGeteilt, ifcInsManifest } from '../../scripts/vite-schlank.mjs';
import { manifestPfad } from '../../scripts/groessen.mjs';
import { statischeHuelle } from '../../scripts/groessen-budget.mjs';

describe('shared IFC library', () => {
  it('belongs to the static closure of every page whose chunks load it, not to the others', () => {
    const m = ifcInsManifest({
      'pages/Ifc.jsx': { file: 'assets/Ifc-1.js', imports: ['_geo.js'] }, '_geo.js': { file: 'assets/geo-1.js' }, 'pages/Andere.jsx': { file: 'assets/Andere-1.js' },
    }, 'assets/ifc-abc.js', new Set(['assets/geo-1.js']));
    assert.ok(statischeHuelle(m, 'pages/Ifc.jsx').has('assets/ifc-abc.js'));
    assert.ok(!statischeHuelle(m, 'pages/Andere.jsx').has('assets/ifc-abc.js'));
  });
  it('is lowered to the target of the build: no class static block, which Safari knows only since 16.4 (BO-1)', async () => {
    const wurzel = fileURLToPath(new URL('../../', import.meta.url));
    const config = await resolveConfig({ root: wurzel, configFile: false, envFile: false, logLevel: 'silent', plugins: ifcGeteilt(wurzel) }, 'build');
    const plugin = /** @type {any} */ (config.plugins.find((p) => p.name === 'ifc-geteilt'));
    const dateien = /** @type {any[]} */ ([]);
    plugin.generateBundle.call({ emitFile: (/** @type {any} */ f) => dateien.push(f) });
    assert.equal(dateien.length, 1);
    assert.match(fs.readFileSync(path.join(wurzel, 'node_modules/web-ifc/web-ifc-api.js'), 'utf8'), /\bstatic\s*\{/, 'the source has them');
    assert.equal((dateien[0].source.match(/\bstatic\s*\{/g) || []).length, 0);
    // page and worker import exactly the file that is delivered
    for (const teil of [config.build, config.worker]) {
      const paths = /** @type {any} */ (teil.rollupOptions.output).paths;
      assert.equal(paths('web-ifc').replace('./', 'assets/'), dateien[0].fileName);
      assert.equal(paths('anderes'), 'anderes');
    }
  });
});

describe('chunk manifest', () => {
  it('lies beside the build folder, never in it', () => {
    assert.equal(manifestPfad('dist'), 'dist.manifest.json');
    assert.equal(manifestPfad('C:\\x\\dist-lokal\\'), 'C:\\x\\dist-lokal.manifest.json');
  });
});

describe('font rules', () => {
  const regeln = (/** @type {string} */ css) => new Map([...css.matchAll(/@font-face\s*\{[^}]+\}/g)].map(([r]) => [/** @type {string[]} */ (r.match(/inter-[a-z-]+-wght-normal/))[0], r.replace(/url\([^)]*\/files\//, 'url(').replace(/\s+/g, ' ')]));
  it('are the rules of the package for Latin and Greek (a package update shows up here)', () => {
    const paket = regeln(fs.readFileSync(new URL('../../node_modules/@fontsource-variable/inter/index.css', import.meta.url), 'utf8'));
    const eigen = regeln(fs.readFileSync(new URL('../../src/schrift.css', import.meta.url), 'utf8'));
    assert.deepEqual([...eigen.keys()].sort(), ['greek-ext', 'greek', 'latin-ext', 'latin'].map((n) => `inter-${n}-wght-normal`).sort());
    for (const [name, regel] of eigen) assert.equal(regel, paket.get(name), name);
  });
});
