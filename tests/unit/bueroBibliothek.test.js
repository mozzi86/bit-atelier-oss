// Office library of component types: merge into the app catalogue and the server route (12.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setzeKatalog, ergaenzeBueroTypen, katalogTyp, katalogTypen, katalogHerkunft } from '@core/lib/bauteil/katalog/index.js';
import { bauteilBueroRouter, bueroKatalogPfad } from '../../server/bauteilBueroRouter.js';

const typ = (schluessel, kurzname, version = 1) => ({ schluessel, version, rohling: false, klasse: 'IfcWall', predefined_type: null, kurzname,
  langname: `${kurzname} | 300 mm`, dicke_m: 0.3, din276: '331', pset_common: {}, schichten: [{ baustoff: 'beton', dicke_m: 0.3, rolle: 'LoadBearing' }], typ_guid: '0123456789abcdefABCDEF' });

test('office types are added with herkunft "buero" and never cover a base stock key', () => {
  setzeKatalog({ typen: [typ('aw-beton', 'AW Beton')], baustoffe: [] });
  const n = ergaenzeBueroTypen([typ('aw-beton', 'fremd'), typ('aw-ks-wdvs-abc123', 'AW KS WDVS 46')]);
  assert.equal(n, 1);
  assert.equal(katalogTyp('aw-beton').kurzname, 'AW Beton');
  assert.equal(katalogHerkunft(katalogTyp('aw-beton')), 'grundbestand');
  assert.equal(katalogHerkunft(katalogTyp('aw-ks-wdvs-abc123')), 'buero');
  // a second call replaces the office types instead of adding them twice
  ergaenzeBueroTypen([typ('aw-ks-wdvs-abc123', 'AW KS WDVS 46', 2)]);
  assert.deepEqual(katalogTypen().map((t) => `${t.schluessel}@${t.version}`), ['aw-beton@1', 'aw-ks-wdvs-abc123@2']);
  setzeKatalog(null);
});

test('route: missing file = empty library, a file is served as is', async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'buero-'));
  const vorher = process.env.BIT_BUERO_BIBLIOTHEK;
  process.env.BIT_BUERO_BIBLIOTHEK = ordner;
  const express = (await import('express')).default;
  const app = express();
  app.use('/api', bauteilBueroRouter());
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api/bauteilkatalog/buero`;
  try {
    assert.deepEqual(await (await fetch(url)).json(), { typen: [], quelle: 'buero', vorhanden: false });
    fs.mkdirSync(path.dirname(bueroKatalogPfad()), { recursive: true });
    fs.writeFileSync(bueroKatalogPfad(), JSON.stringify({ typen: [typ('aw-x', 'AW X')] }));
    const d = await (await fetch(url)).json();
    assert.equal(d.vorhanden, true);
    assert.equal(d.typen[0].schluessel, 'aw-x');
    fs.writeFileSync(bueroKatalogPfad(), '{kaputt');
    assert.equal((await fetch(url)).status, 500);
  } finally {
    server.close();
    if (vorher === undefined) delete process.env.BIT_BUERO_BIBLIOTHEK; else process.env.BIT_BUERO_BIBLIOTHEK = vorher;
    fs.rmSync(ordner, { recursive: true, force: true });
  }
});
