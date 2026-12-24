// Pure list-building for the service worker (Phase 69-04).
//
// Extracted from build-sw.mjs so the unit test can assert against the built
// lists WITHOUT running the build script (which writes files and exits the
// process — same reason sw-modi.mjs exists since 70-01).
//
// In:  the dist folder path, URL base, manifest name.
// Out: PRECACHE (shell + sample + icons — installed eagerly),
//      WARMUP (the heavy lazily-loaded binaries/chunks and the IFC pages that
//      need them — fetched only on the 'warmup' message or on first real use),
//      and the version hash over BOTH and the content of the files whose names
//      carry no hash.
//
// 69-04 split: the first demo visit no longer drags 1.8 MB of WASM (plus the
// 3.58 MB ifc chunk, P-10 addendum) through `install`; the offline promise
// now depends on the warm-up having run (documented in 69-04-SUMMARY). The page
// asks for it when idle (src/demo/swWarmlauf.js).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { statischeHuelle } from './groessen-budget.mjs';

/** Everything the shell needs before a single route is opened. */
// Nur das Shell-CSS (index-*.css) — die Karten-CSS gehört zum map-Chunk und
// wird mit ihm nachgeladen, nicht vorgehalten.
export const SHELL_MUSTER = [/^index-.*\.js$/, /^vendor-.*\.js$/, /^motion-.*\.js$/, /^index-.*\.css$/];

/**
 * Heavy, lazily-loaded files (69-04): the two WASM binaries (1.8 MB) AND the
 * ifc-*.js chunk (3.58 MB, largest chunk — P-10 addendum). They join the
 * cache only on the 'warmup' message or on first real use (the fetch handler
 * already caches assets/ cache-first at runtime).
 * The small ifc<Name>-*.js files (reader, its worker and what that worker loads, together ~60 KB) belong to them since 22.12.2026: a
 * worker started before the service worker took over loads its parts unseen, the page cannot report them.
 * pdfMetadaten and befundkartePdf (~7 KB raw) are what the PDF exports of the IFC pages load on click; jsPDF and html2canvas come
 * with the pages themselves. Without the two every PDF export fails offline (BO-2).
 */
export const WARMUP_MUSTER = [/web-ifc.*\.wasm$/, /planegcs.*\.wasm$/, /^ifc-.*\.js$/, /^ifc[A-Z].*\.js$/, /^bueroDruck-.*\.js$/, /^pdfMetadaten-.*\.js$/, /^befundkartePdf-.*\.js$/];

/** Pages the warm-up makes usable offline (chunk names): without their own chunks the IFC files above are of no use after an update (BO-2). */
export const WARMUP_SEITEN = ['ModelCheck', 'IfcViewer'];

/**
 * Files a page needs to open: its static imports with CSS, and the same for the components it loads lazily (React.lazy, *.jsx) — a
 * missing one would end in the error boundary. What the start already loads is left out, it is in PRECACHE. Lazy libraries of single
 * actions (*.js) are not included; those needed offline are named in WARMUP_MUSTER.
 * @param {Record<string, any>} bau Vite manifest of the build
 * @param {string[]} seiten chunk names
 * @returns {string[]} paths relative to the build folder
 */
export function seitenDateien(bau, seiten) {
  const start = statischeHuelle(bau, 'index.html');
  /** @type {Set<string>} */
  const dateien = new Set();
  for (const name of seiten) {
    const schluessel = Object.keys(bau).find((k) => bau[k].isDynamicEntry && bau[k].name === name);
    if (!schluessel) throw new Error(`Warmlauf: Seite ${name} fehlt im Vite-Manifest — WARMUP_SEITEN in scripts/sw-inhalt.mjs prüfen`);
    const teile = (bau[schluessel].dynamicImports || []).filter((/** @type {string} */ k) => k.endsWith('.jsx'));
    for (const k of [schluessel, ...teile]) for (const f of statischeHuelle(bau, k)) if (!start.has(f)) dateien.add(f);
  }
  return [...dateien];
}

/**
 * Files below <dist>/assets matching any of the patterns, as base-relative URLs.
 * @param {string} dist absolute path of the build folder
 * @param {RegExp[]} muster
 * @param {string} basis URL base (leading and trailing slash)
 * @returns {string[]} sorted paths including the base prefix
 */
export function ausAssets(dist, muster, basis) {
  const dir = path.join(dist, 'assets');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => muster.some((m) => m.test(f)))
    .map((f) => `${basis}assets/${f}`)
    .sort();
}

/** The sample model — without it the offline demo has nothing to show. */
function beispielDateien(dist, basis) {
  const dir = path.join(dist, 'beispiel');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map((f) => `${basis}beispiel/${f}`).sort();
}

/**
 * Builds the PRECACHE list (shell + sample model + icons + manifest).
 * @param {{dist: string, basis: string, manifest: string}} p
 * @returns {string[]}
 */
export function bauePrecache({ dist, basis, manifest }) {
  return [
    basis, // /demo/ selbst — der Einstieg
    `${basis}index.html`,
    ...ausAssets(dist, SHELL_MUSTER, basis),
    ...beispielDateien(dist, basis),
    ...(fs.existsSync(path.join(dist, manifest)) ? [`${basis}${manifest}`] : []),
    ...(fs.existsSync(path.join(dist, 'icons'))
      ? fs.readdirSync(path.join(dist, 'icons')).map((f) => `${basis}icons/${f}`).sort()
      : []),
  ];
}

/**
 * Builds the WARMUP list (heavy lazily-loaded binaries/chunks, plus the files of WARMUP_SEITEN when the manifest is given). An empty
 * assets folder yields an empty list — the worker must still build (plan
 * Task 1: "leere WARMUP-Liste bricht nicht").
 * @param {{dist: string, basis: string, bau?: Record<string, any>}} p bau: Vite manifest of the build
 * @returns {string[]} sorted, without duplicates
 */
export function baueWarmup({ dist, basis, bau }) {
  const seiten = bau ? seitenDateien(bau, WARMUP_SEITEN).map((f) => `${basis}${f}`) : [];
  return [...new Set([...ausAssets(dist, WARMUP_MUSTER, basis), ...seiten])].sort();
}

/** Folders delivered cache-first whose file names carry no content hash (sample project, icons). */
export const FESTE_NAMEN = ['beispiel/', 'icons/'];

/**
 * Content fingerprint of the files with fixed names. Their names stay the same when the content changes, so it has to go into the cache
 * name — otherwise sw.js stays byte-identical and installed browsers keep the old sample project for good (BO-3).
 * @param {{dist: string, basis: string}} p
 * @param {string[]} precache
 * @returns {string} hex sha1, the same for the same content
 */
export function festeInhalte({ dist, basis }, precache) {
  const summe = crypto.createHash('sha1');
  for (const p of precache) {
    const rel = p.slice(basis.length);
    if (!FESTE_NAMEN.some((o) => rel.startsWith(o))) continue;
    summe.update(`${rel}:${crypto.createHash('sha1').update(fs.readFileSync(path.join(dist, rel))).digest('hex')}|`);
  }
  return summe.digest('hex');
}

/**
 * Version hash over BOTH lists: a change in either list means a new cache —
 * otherwise an installed PWA would keep a stale warm-up set (the 70-01 lesson
 * about fixed cache names, extended to the split lists).
 * @param {string[]} precache
 * @param {string[]} warmup
 * @param {string} [inhalte] fingerprint of the files with fixed names, see festeInhalte()
 * @returns {string} first 12 hex chars of a sha1
 */
export function versionsHash(precache, warmup, inhalte = '') {
  return crypto
    .createHash('sha1')
    .update(`${precache.join('|')}#${warmup.join('|')}${inhalte && `#${inhalte}`}`)
    .digest('hex')
    .slice(0, 12);
}
