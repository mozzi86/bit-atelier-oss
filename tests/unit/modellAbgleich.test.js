// modellAbgleich.test.js — the comparison of model and BoQ (plan PLAN-MODELLABGLEICH-2026-12-23.md § 7): what counts as a change, what does not, the
// states, and that the result does not depend on the build-up registry or the catalogue being loaded.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abgleichSchreiben, abgleichStempel, modellAbgleich, modellGruppen, MODELL_GRUPPEN } from '@core/lib/modellAbgleich';
import { gibProjektAufbautenFrei, setzeProjektAufbauten } from '@core/lib/bauteil/aufbauten';
import { ladeKatalog } from '@core/lib/bauteil/katalog/index.js';

/** @returns {any} */
const modell = () => ({
  id: 'm', project_id: 'p', updated_date: 'x', storeys: 2, storeyHeight: 3, footprintM: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }],
  autoFenster: { aus: true }, entranceCfg: { enabled: false },
  customWalls: [{ a: { x: 0, z: 4 }, b: { x: 10, z: 4 }, level: 0, thickness: 0.3, height: 3, _idx: 1 }, { a: { x: 4, z: 0 }, b: { x: 4, z: 4 }, level: 0, composite: 'p-1', height: 3, _idx: 2 }],
  customWindows: [1, 2, 3, 4].map((i) => ({ kind: 'window', typeId: 'triple', wallIdx: 1, u: i * 2 - 1, _idx: 10 + i })),
  aufbauten_layer: { aufbauten: { 'p-1': { name: 'Eigene Wand', skins: [{ name: 'KS', material: 'ks', thickness: 175 }] } } },
});
const projekt = (/** @type {any} */ m) => ({ id: 'p', modellabgleich: abgleichStempel({ id: 'p' }, modellGruppen(m), { weg: 'app', jetzt: '2026-12-24T00:00:00.000Z' }) });
/** Groups that differ after a change. @param {(m: any) => void} aendern */
const nach = (aendern) => { const m = modell(); aendern(m); return modellAbgleich(projekt(modell()), m); };
const gruppen = (/** @type {(m: any) => void} */ f) => nach(f).aenderungen.map((a) => a.gruppe);

describe('Zustände', () => {
  it('nicht geladen, kein Modell, nie abgeglichen, gleich', () => {
    assert.equal(modellAbgleich({ id: 'p' }, undefined).status, 'unbekannt');
    assert.equal(modellAbgleich({ id: 'p' }, null).status, 'kein_modell');
    assert.equal(modellAbgleich({ id: 'p' }, { id: 'm', storeys: 4 }).status, 'kein_modell', 'ein leerer Datensatz ist kein Modell');
    assert.equal(modellAbgleich({ id: 'p' }, modell()).status, 'nie');
    assert.equal(modellAbgleich(projekt(modell()), modell()).status, 'gleich');
  });
  it('kopiertes Projekt und andere Version: nie abgeglichen, keine Warnung', () => {
    const p = projekt(modell());
    assert.equal(modellAbgleich({ ...p, id: 'kopie' }, modell()).status, 'nie');
    assert.equal(modellAbgleich({ ...p, modellabgleich: { ...p.modellabgleich, version: 'alt' } }, modell()).status, 'nie');
  });
  it('Modell gelöscht: jede Gruppe fehlt', () => {
    const a = modellAbgleich(projekt(modell()), null);
    assert.equal(a.status, 'anders');
    assert.ok(a.aenderungen.every((x) => x.nachher === 'keine'));
  });
});

describe('zählt als Änderung', () => {
  it('Fenstertyp getauscht, mit vorher und nachher', () => {
    const a = nach((m) => m.customWindows.forEach((/** @type {any} */ w) => { w.typeId = 'double'; }));
    assert.deepEqual(a.aenderungen, [{ gruppe: 'fenster', titel: 'Fenster', vorher: '4 × Dreiflügelig 2,70 × 1,40 m', nachher: '4 × Zweiflügelig 1,80 × 1,40 m' }]);
  });
  for (const [name, f, soll] of /** @type {Array<[string, (m: any) => void, string]>} */ ([
    ['Fenster entfernt', (m) => m.customWindows.pop(), 'fenster'],
    ['Fenster breiter', (m) => { m.customWindows[0].width = 3; }, 'fenster'],
    ['Verglasung des Projekts', (m) => { m.verglasung = { ug: 0.5 }; }, 'fenster'],
    ['Tür statt Fenster', (m) => { m.customWindows[0].kind = 'door'; }, 'tueren'],
    ['Öffnung ohne Füllung', (m) => { m.customWindows[0].kind = 'oeffnung'; }, 'oeffnungen'],
    ['Wanddicke', (m) => { m.customWalls[0].thickness = 0.24; }, 'innenwaende'],
    ['Aufbau der Wand', (m) => { m.customWalls[0].composite = 'p-1'; }, 'innenwaende'],
    ['Schicht im eigenen Aufbau', (m) => { m.aufbauten_layer.aufbauten['p-1'].skins[0].thickness = 240; }, 'innenwaende'],
    ['Status der Wand', (m) => { m.customWalls[0].status = 'abbruch'; }, 'innenwaende'],
    ['Aufbau der Hülle', (m) => { m.envComposite = 'p-1'; }, 'aussenwaende'],
    ['Geschosszahl', (m) => { m.storeys = 3; }, 'decken'],
    ['Dachform', (m) => { m.dachform = 'sattel'; }, 'dach'],
    ['Hauseingang an', (m) => { m.entranceCfg = { enabled: true }; }, 'tueren'],
    ['Regelfenster an', (m) => { m.autoFenster = null; }, 'fenster'],
    ['Stütze', (m) => { m.customColumns = [{ x: 1, z: 1, size: 0.3, height: 3, _idx: 1 }]; }, 'stuetzen'],
    ['Raumaufteilung', (m) => { m.werkstatt_layer = { angewendet: true, typ: 'mittelflur' }; }, 'raumaufteilung'],
  ])) it(name, () => assert.ok(gruppen(f).includes(soll), `${soll} fehlt in ${gruppen(f)}`));
  it('jede genannte Gruppe steht in der Liste, die Texte sind gefüllt', () => {
    const g = modellGruppen(modell());
    assert.ok(Object.keys(g).every((id) => MODELL_GRUPPEN.some((x) => x.id === id)));
    assert.ok(Object.values(g).every((x) => x.kennzahl && !/NaN|undefined|null/.test(x.kennzahl)), JSON.stringify(g));
  });
});

describe('zählt nicht', () => {
  for (const [name, f] of /** @type {Array<[string, (m: any) => void]>} */ ([
    ['Fenster verschoben', (m) => { m.customWindows.forEach((/** @type {any} */ w) => { w.u += 0.1; }); }],
    ['Wand verschoben', (m) => { m.customWalls[0].a.z = 5; m.customWalls[0].b.z = 5; }],
    ['Reihenfolge und interne Nummern', (m) => { m.customWindows.reverse().forEach((/** @type {any} */ w, /** @type {number} */ i) => { w._idx = 90 + i; }); m.customWalls.reverse(); }],
    ['Name, Zeitstempel, Ansicht, Möbel, Notizen', (m) => { Object.assign(m, { updated_date: 'y', kamera: { x: 1 }, moebel_layer: { a: 1 }, planNotizen: [1], schnittLinien: [1] }); m.customWalls[0].name = 'Wand A'; }],
    ['unbenutzter eigener Aufbau', (m) => { m.aufbauten_layer.aufbauten['p-2'] = { name: 'Neu', skins: [{ material: 'x', thickness: 10 }] }; }],
    ['eigener Aufbau umbenannt', (m) => { m.aufbauten_layer.aufbauten['p-1'].name = 'Anders'; }],
    ['Standardwerte, die das Studio beim Speichern einträgt', (m) => { Object.assign(m, { envComposite: null, envThickness: 0.3, dachform: 'flach', dachneigung: 30, verglasung: null, gauben: [], customZones: [], parapet: { enabled: true, height: 1 } }); }],
  ])) it(name, () => assert.deepEqual(nach(f).aenderungen, []));
  it('Werkstatt nur neu gespeichert', () => {
    const m = modell(); m.werkstatt_layer = { angewendet: true, typ: 'mittelflur', version: 1, updatedAt: 'a' };
    const p = projekt(m);
    assert.equal(modellAbgleich(p, { ...m, werkstatt_layer: { ...m.werkstatt_layer, version: 2, updatedAt: 'b' } }).status, 'gleich');
  });
  it('Aufbauten angemeldet und Katalog geladen: dasselbe Ergebnis', async () => {
    const m = modell(); m.envComposite = 'p-1'; m.customWalls[0].katalog_typ = 'ks-wdvs-42-cm@1';
    const vorher = Object.fromEntries(Object.entries(modellGruppen(m)).map(([k, g]) => [k, g.hash]));
    await ladeKatalog();
    setzeProjektAufbauten(m.aufbauten_layer);
    try { assert.deepEqual(Object.fromEntries(Object.entries(modellGruppen(m)).map(([k, g]) => [k, g.hash])), vorher); } finally { gibProjektAufbautenFrei(m.aufbauten_layer); }
  });
});

describe('Speichern', () => {
  it('frisch lesen, nach einem Konflikt einmal wiederholen, sonst Fehler', async () => {
    const g = modellGruppen(modell()), e = /** @type {const} */ ({ weg: 'app', jetzt: 'j' });
    let n = 0;
    const r = await abgleichSchreiben(g, e, { lesen: async () => ({ id: 'p', updated_date: `s${n}` }), schreiben: async (patch, stand) => {
      n += 1; if (n === 1) throw Object.assign(new Error('Konflikt'), { status: 409 }); return { patch, stand }; } });
    assert.equal(r.stand, 's1');
    assert.equal(modellAbgleich({ id: 'p', ...r.patch }, modell()).status, 'gleich');
    await assert.rejects(abgleichSchreiben(g, e, { lesen: async () => ({ id: 'p' }), schreiben: async () => { throw Object.assign(new Error('Konflikt'), { status: 409 }); } }), /Konflikt/);
  });
});
