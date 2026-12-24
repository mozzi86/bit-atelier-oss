// Vite plugins that keep the client build small (22.12.2026).
//
// ifcGeteilt(): web-ifc (~390 KB gzip, the generated IFC schema tables) was in the build twice — once as chunk of the page, once
// inside the IFC reading worker, because Vite bundles a worker separately and the two bundles share nothing. The library is now
// ONE minified file assets/ifc-<hash>.js that both import by its relative path. Build only: the dev server and the tests load the
// package as before.
//
// manifestNebenDist(): the chunk manifest maps every chunk to its source path. Only our own scripts read it, so it does not belong
// into what is delivered: it is written beside the output folder (dist → dist.manifest.json) instead of dist/.vite/.
//
// In:  node_modules/web-ifc/web-ifc-api.js, the bundle. Out: ifcGeteilt(), manifestNebenDist(), ifcInsManifest().

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { transformWithEsbuild } from 'vite';
import { manifestPfad } from './groessen.mjs';

const PAKET = 'web-ifc';
const QUELLE = 'node_modules/web-ifc/web-ifc-api.js';

/**
 * Adds the shared IFC file to the manifest and to the imports of every chunk that loads it: Rollup treats it as external and leaves
 * it out, and the size budget would then no longer count it for the IFC pages.
 * @param {Record<string, any>} manifest Vite manifest (changed in place)
 * @param {string} datei "assets/ifc-<hash>.js"
 * @param {Set<string>} nutzer file names of the chunks that import it statically
 * @returns {Record<string, any>} the manifest
 */
export function ifcInsManifest(manifest, datei, nutzer) {
  for (const e of Object.values(manifest)) if (nutzer.has(e.file)) e.imports = [...(e.imports || []), QUELLE];
  manifest[QUELLE] = { file: datei, name: 'ifc', src: QUELLE };
  return manifest;
}

/** @param {string} wurzel repo root @returns {import('vite').Plugin[]} */
export function ifcGeteilt(wurzel) {
  let code = '';
  let datei = '';
  return [{
    name: 'ifc-geteilt',
    apply: 'build',
    config() {
      // chunks and workers both lie in assets/, so the path is the same for both and independent of the base. A function: the file
      // name is only known after configResolved
      const paths = (/** @type {string} */ id) => (id === PAKET ? `./${datei}` : id);
      const rollupOptions = { external: [PAKET], output: { paths } };
      return { build: { rollupOptions }, worker: { rollupOptions } };
    },
    async configResolved(config) {
      const quelle = path.join(wurzel, QUELLE);
      // Being external, the library passes by Vite's own syntax lowering: it gets the build's resolved target here, otherwise older
      // browsers (iPadOS 15) refuse the file and every page that imports it
      const target = config.build.target || 'esnext';
      code = (await transformWithEsbuild(fs.readFileSync(quelle, 'utf8'), quelle, { minify: true, target, format: 'esm', legalComments: 'none', sourcemap: false })).code;
      // the name carries the content hash like every other file in assets/ (cached for good, see build-sw.mjs)
      datei = `ifc-${crypto.createHash('sha256').update(code).digest('base64url').slice(0, 8)}.js`;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: `assets/${datei}`, source: code });
    },
    writeBundle(opt, bundle) {
      const pfad = path.join(/** @type {string} */ (opt.dir), '.vite', 'manifest.json');
      if (!fs.existsSync(pfad)) return;
      const nutzer = new Set(Object.values(bundle).filter((c) => c.type === 'chunk' && c.imports.some((i) => i === PAKET || i.endsWith(datei))).map((c) => c.fileName));
      if (!nutzer.size) throw new Error('ifc-geteilt: kein Chunk lädt web-ifc — Aufteilung in scripts/vite-schlank.mjs prüfen');
      fs.writeFileSync(pfad, JSON.stringify(ifcInsManifest(JSON.parse(fs.readFileSync(pfad, 'utf8')), `assets/${datei}`, nutzer), null, 2));
    },
  }];
}

/** @returns {import('vite').Plugin} */
export function manifestNebenDist() {
  let dir = '';
  return {
    name: 'manifest-neben-dist',
    apply: 'build',
    writeBundle(opt) { dir = /** @type {string} */ (opt.dir); },
    closeBundle() {
      const alt = path.join(dir, '.vite', 'manifest.json');
      if (!dir || !fs.existsSync(alt)) return;
      fs.copyFileSync(alt, manifestPfad(dir));
      fs.rmSync(path.join(dir, '.vite'), { recursive: true });
    },
  };
}
