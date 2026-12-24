// mcp-fach.test.js — the pure parts of the MCP domain tools (tools/mcp-fach.mjs): LV matching by oz + trade (with the oz-only
// fallback for a renamed trade), the checks of sent positions, the LV fingerprint, which model fields an agent may write, the
// model summary, the merge of a layer field, and that the pit's note texts are the ones the tab "Baugrube" shows.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  lvVergleichen, lvStand, lvSortieren, feldSchreibbar, modellUebersicht, feldZusammenfuehren, BAUGRUBE_HINWEIS_TEXT, LV_FELDER,
} from '../../tools/mcp-fach.mjs';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const app = [
  { id: 'a1', oz: '001.01', trade: 'Erdarbeiten', title: 'Oberboden abtragen', short_text: 'Oberboden abtragen', quantity: 300, unit: 'm²', unit_price: 6.5, ust_satz: 0.19, updated_date: '2026-12-07T10:00:00.000Z' },
  { id: 'a2', oz: '001.02', trade: 'Erdarbeiten', title: 'Baugrube ausheben', short_text: 'Aushub', quantity: 500, unit: 'm³', unit_price: 14, ust_satz: 0.19, updated_date: '2026-12-07T10:00:00.000Z' },
  { id: 'a3', oz: '002.01', trade: 'Maurer', title: 'KS-Mauerwerk', short_text: 'KS-Mauerwerk', quantity: 80, unit: 'm²', unit_price: 95, ust_satz: 0.19, updated_date: '2026-12-07T10:00:00.000Z' },
  { id: 'a4', oz: '000.01', trade: 'Ausstattung', title: 'Küche', short_text: 'Küche', quantity: 1, unit: 'psch', unit_price: 10000, ust_satz: 0.19, updated_date: '2026-12-07T10:00:00.000Z' },
  { id: 'a5', oz: '000.01', trade: 'Erschließung', title: 'Hausanschluss', short_text: 'Hausanschluss', quantity: 1, unit: 'psch', unit_price: 4500, ust_satz: 0.19, updated_date: '2026-12-07T10:00:00.000Z' },
];

describe('lvVergleichen — match by oz + trade, only the sent fields', () => {
  it('a changed quantity is one change with vorher/nachher, the stand of the record and nothing else', () => {
    const v = lvVergleichen(app, [{ oz: '001.01', trade: 'Erdarbeiten', quantity: '320' }]);
    assert.equal(v.aendern.length, 1);
    assert.deepEqual(v.aendern[0].felder, { quantity: { vorher: 300, nachher: 320 } });
    assert.deepEqual(v.aendern[0].patch, { quantity: 320 });
    assert.equal(v.aendern[0].stand, '2026-12-07T10:00:00.000Z');
    assert.equal(v.neu.length, 0);
    assert.equal(v.nur_app.length, 4, 'every other position is only in the app');
    assert.equal(v.probleme.length, 0);
  });

  it('same values (number vs. numeric text, decimal comma, spaces) count as equal', () => {
    const v = lvVergleichen(app, [{ oz: '001.01', trade: 'Erdarbeiten', quantity: '300', unit_price: '6,50', unit: ' m² ', ust_satz: 0.19 }]);
    assert.equal(v.gleich, 1);
    assert.equal(v.aendern.length, 0);
  });

  it('oz alone matches when it is unique on both sides (trade renamed) — and the trade change is shown', () => {
    const v = lvVergleichen(app, [{ oz: '002.01', trade: 'Mauerarbeiten' }]);
    assert.equal(v.aendern.length, 1);
    assert.equal(v.aendern[0].id, 'a3');
    assert.deepEqual(v.aendern[0].felder.trade, { vorher: 'Maurer', nachher: 'Mauerarbeiten' });
  });

  it('an oz used by two trades in the app is never matched by oz alone — a new position instead', () => {
    const v = lvVergleichen(app, [{ oz: '000.01', trade: 'Gerüstbau', title: 'Gerüst' }]);
    assert.equal(v.aendern.length, 0);
    assert.equal(v.neu.length, 1);
  });

  it('a new position gets its title as short_text; a changed title moves short_text only when both were the same', () => {
    const v = lvVergleichen(app, [
      { oz: '009.01', trade: 'Dach', title: 'Dachrinne', quantity: 24, unit: 'm', unit_price: 45 },
      { oz: '001.01', trade: 'Erdarbeiten', title: 'Oberboden d 40–50 cm abtragen' },
      { oz: '001.02', trade: 'Erdarbeiten', title: 'Baugrube ausheben, Boden lösen' },
    ]);
    assert.equal(v.neu[0].daten.short_text, 'Dachrinne');
    const ob = v.aendern.find((a) => a.id === 'a1');
    assert.equal(ob.patch.short_text, 'Oberboden d 40–50 cm abtragen', 'title and short_text were the same: short_text follows');
    const bg = v.aendern.find((a) => a.id === 'a2');
    assert.equal(bg.patch.short_text, undefined, 'a short_text of its own stays');
  });

  it('blocking problems: no oz, no trade, not a number, ust_satz in percent, a key twice, a new position without text', () => {
    const v = lvVergleichen(app, [
      { trade: 'Erdarbeiten', quantity: 1 },
      { oz: '003.01', quantity: 1 },
      { oz: '001.01', trade: 'Erdarbeiten', quantity: 'viel' },
      { oz: '001.02', trade: 'Erdarbeiten', ust_satz: 19 },
      { oz: '002.01', trade: 'Maurer', quantity: 81 },
      { oz: '002.01', trade: 'Maurer', quantity: 82 },
      { oz: '007.01', trade: 'Fliesen', quantity: 5 },
    ]);
    const arten = v.probleme.filter((p) => p.blockiert).map((p) => p.art).sort();
    assert.deepEqual(arten, ['doppelt', 'oz_fehlt', 'text_fehlt', 'trade_fehlt', 'ust_satz', 'zahl']);
    assert.ok(v.probleme.find((p) => p.art === 'ust_satz').text.includes('0.19'));
  });

  it('an unknown field is named, not sent, and does not block', () => {
    const v = lvVergleichen(app, [{ oz: '001.01', trade: 'Erdarbeiten', quantity: 320, preis: 7 }]);
    const p = v.probleme.find((x) => x.art === 'unbekanntes_feld');
    assert.equal(p.feld, 'preis');
    assert.equal(p.blockiert, false);
    assert.deepEqual(Object.keys(v.aendern[0].patch), ['quantity']);
    assert.ok(!LV_FELDER.includes('preis'));
  });
});

describe('lvStand and lvSortieren', () => {
  it('the fingerprint does not depend on the order and changes with any updated_date or position', () => {
    const s = lvStand(app);
    assert.equal(lvStand([...app].reverse()), s);
    assert.notEqual(lvStand(app.map((r, i) => (i === 2 ? { ...r, updated_date: '2026-12-08T00:00:00.000Z' } : r))), s);
    assert.notEqual(lvStand(app.slice(1)), s);
    assert.match(s, /^[0-9a-f]{16}$/);
  });

  it('OZ in reading order with numeric parts ("2.10" after "2.9")', () => {
    const r = lvSortieren([{ oz: '2.10' }, { oz: '2.9' }, { oz: '10.1' }, { oz: '2.1' }]).map((x) => x.oz);
    assert.deepEqual(r, ['2.1', '2.9', '2.10', '10.1']);
  });
});

describe('model fields', () => {
  it('only planning layers are writable — never program fields, element lists or the CSG cache', () => {
    for (const f of ['baugrube_layer', 'gelaende_layer', 'werkstatt_layer', 'massing_layer']) assert.equal(feldSchreibbar(f), true, f);
    for (const f of ['customWalls', 'footprintM', 'geschosse', 'untergeschosse', 'csg_cache_layer', '__proto__', 'Baugrube_layer']) assert.equal(feldSchreibbar(f), false, f);
  });

  it('zusammenfuehren keeps the other keys, ersetzen takes the value as it is', () => {
    assert.deepEqual(feldZusammenfuehren({ a: 1, b: 2 }, { b: 3 }, 'zusammenfuehren'), { a: 1, b: 3 });
    assert.deepEqual(feldZusammenfuehren(null, { b: 3 }, 'zusammenfuehren'), { b: 3 });
    assert.deepEqual(feldZusammenfuehren({ a: 1 }, { b: 3 }, 'ersetzen'), { b: 3 });
  });

  it('the summary names levels, the footprint area in m², element counts and the layers with their version', () => {
    const u = modellUebersicht({
      id: 'm1', project_id: 'p1', updated_date: 'x', storeys: 2, untergeschosse: 1,
      footprintM: [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }],
      geschosse: [{ level: -1, hoehe_m: 2.85 }], customWalls: [{}, {}], baugrube_layer: { boeschung_grad: 45 },
      gelaende_layer: { v: 1, punkte: [] }, csg_cache_layer: { eintraege: {} }, notiz: 'frei',
    });
    assert.equal(u.stand, 'x');
    assert.deepEqual(u.programm.grundriss, { punkte: 4, flaeche_m2: 116.28, breite_x_m: 11.4, tiefe_z_m: 10.2 });
    assert.equal(u.bauteile.customWalls, 2);
    assert.equal(u.bauteile.customStairs, 0);
    assert.equal(u.fachlayer.gelaende_layer.v, 1);
    assert.equal(u.fachlayer.csg_cache_layer.schreibbar, false);
    assert.equal(u.weitere_felder.notiz, 'string');
  });
});

describe('pit notes', () => {
  it('the texts are word for word the ones of the tab "Baugrube" (BaugrubePanel.jsx HINWEIS_TEXT)', () => {
    const quelle = fs.readFileSync(path.join(WURZEL, 'packages', 'nova-designer', 'src', 'components', 'BaugrubePanel.jsx'), 'utf8');
    const block = quelle.slice(quelle.indexOf('const HINWEIS_TEXT = {'), quelle.indexOf('};', quelle.indexOf('const HINWEIS_TEXT = {')));
    const panel = Object.fromEntries([...block.matchAll(/^\s*(\w+): "(.*)",?$/gm)].map((m) => [m[1], m[2]]));
    assert.deepEqual(panel, { ...BAUGRUBE_HINWEIS_TEXT });
  });
});

describe('LV check: OZ used more than once (@ava/lib/lvPruefung.js)', () => {
  it('names an OZ in several trades and the stronger fault of one trade carrying it twice; sorted like the LV; no OZ is ignored', async () => {
    const { doppelteOz } = await import('../../packages/nova-ausschreibung/src/lib/lvPruefung.js');
    const g = doppelteOz([
      { id: '1', oz: '016.01', trade: 'Zimmerer', title: 'Sparrendach' }, { id: '2', oz: '016.01', trade: 'Außenanlagen', title: 'Carport' },
      { id: '3', oz: '000.01 ', trade: 'Erschließung' }, { id: '4', oz: '000.01', trade: 'Ausstattung' }, { id: '5', oz: '000.01', trade: 'Baustelleneinrichtung' },
      { id: '6', oz: '2.10', trade: 'Maurer' }, { id: '7', oz: '2.10', trade: 'Maurer' }, { id: '8', oz: '2.9', trade: 'Maurer' },
      { id: '9', oz: '', trade: 'Maurer' }, { id: '10', trade: 'Maurer' },
    ]);
    assert.deepEqual(g.map((x) => [x.oz, x.anzahl, x.gleichesGewerk]), [['000.01', 3, false], ['2.10', 2, true], ['016.01', 2, false]].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'de', { numeric: true })));
    assert.deepEqual(g.find((x) => x.oz === '000.01').gewerke, ['Ausstattung', 'Baustelleneinrichtung', 'Erschließung']);
    assert.deepEqual(doppelteOz(null), []);
  });
});
