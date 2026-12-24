// Guard (12.12.2026): useEinstellung(key, {}) / (key, []) creates a new default per render; while nothing is stored, the returned value
// then changes on every render and an effect that copies it into state loops ("Maximum update depth exceeded" on settings › office).
// The default must be a constant outside the component.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WURZELN = ['src', 'packages'];
const MUSTER = /useEinstellung\(\s*[^,()]+,\s*(\{\s*\}|\[\s*\])\s*\)/;

function* dateien(ordner) {
  for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(ordner, e.name);
    if (e.isDirectory()) yield* dateien(p);
    else if (/\.(jsx?|mjs)$/.test(e.name)) yield p;
  }
}

test('useEinstellung never gets a fresh {} or [] as default', () => {
  const treffer = [];
  for (const w of WURZELN) for (const f of dateien(w)) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((z, i) => { if (MUSTER.test(z)) treffer.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(treffer, []);
});
