// dokumentketteSkript.test.js — scripts/dokumentkette.mjs "stand" and "alle" (plan 23.12.2026, part B8) against a small API stand-in on a free
// port: order, skipped documents with their reason, the stamp as the only write, a repeated write after a conflict, load errors that end
// the command. Also the comparison of model and BoQ (plan PLAN-MODELLABGLEICH-2026-12-23.md, M4 and M5): "stand" names the same state as the
// app, "alle" warns and goes on, "lv-geprueft" confirms, "skizze-uebernehmen" notes it. No app data involved; the files go to a temporary folder.

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogSeed } from '../../packages/nova-core/server/catalog-seed.js';
import { modellAbgleich } from '@core/lib/modellAbgleich';
import { gibProjektAufbautenFrei, setzeProjektAufbauten } from '@core/lib/bauteil/aufbauten';

const WURZEL = fileURLToPath(new URL('../../', import.meta.url));
const daten = {
  projekt: /** @type {any} */ ({ id: 'p1', name: 'Prüfmodell A', updated_date: '2026-12-23T08:00:00.000Z' }),
  LVPosition: [{ id: 'a', oz: '01.01', trade: 'Rohbau', short_text: 'Rohbau', din276: '331', quantity: 1, unit_price: 100000, ust_satz: 0.19 }],
  KostenStand: [], ScheduleTask: [], PreisSchicht: [], Tender: [], AufbauKennwert: [], BimModel: /** @type {any[]} */ ([]),
};
const schreibend = /** @type {any[]} */ ([]);
let konflikte = 0, kaputt = '', projektGesperrt = false, ordner = '', api = '';
const server = http.createServer(async (req, res) => {
  const url = new URL(String(req.url), 'http://x');
  const antwort = (/** @type {number} */ status, /** @type {any} */ o) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  let body = ''; for await (const c of req) body += c;
  const teil = url.pathname.replace('/api/', '').split('/');
  if (teil[0] === 'sitzung') return antwort(200, { token: 't' });
  if (teil[0] === 'catalogs') return antwort(200, catalogSeed());
  if (teil[1] === kaputt) return antwort(500, { error: 'nicht lesbar' });
  if (teil[1] === 'LVPosition' && req.method === 'POST') { daten.LVPosition.push(...JSON.parse(body).records); return antwort(200, {}); }
  if (teil[1] === 'BimModel' && req.method === 'POST') { daten.BimModel = [{ ...JSON.parse(body), id: 'm' }]; return antwort(200, daten.BimModel[0]); }
  if (teil[1] === 'Project' && req.method === 'PUT') {
    if (projektGesperrt) return antwort(500, { error: 'Platte voll' });
    if (konflikte > 0) { konflikte -= 1; daten.projekt.updated_date = '2026-12-23T09:00:00.000Z'; return antwort(409, { error: 'Zwischenzeitlich geändert' }); }
    assert.equal(url.searchParams.get('stand'), daten.projekt.updated_date);
    schreibend.push(JSON.parse(body));
    Object.assign(daten.projekt, JSON.parse(body));
    return antwort(200, daten.projekt);
  }
  return antwort(200, teil[1] === 'Project' ? daten.projekt : /** @type {any} */ (daten)[teil[1]]);
});
/** Runs the script. @param {string[]} args @param {Record<string, string>} [env] @returns {Promise<{code: number, aus: string, fehler: string}>} */
const skript = (args, env = {}) => new Promise((ok) => {
  execFile(process.execPath, ['scripts/dokumentkette.mjs', ...args], { cwd: WURZEL, env: { ...process.env, BIT_KETTE_WEG: '', ...env, BIT_API: api } },
    (e, aus, fehler) => ok({ code: e ? Number(e.code) || 1 : 0, aus, fehler }));
});

before(async () => {
  await new Promise((ok) => { server.listen(0, '127.0.0.1', () => ok(undefined)); });
  api = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}/api`;
  ordner = mkdtempSync(join(tmpdir(), 'kette-'));
});
after(() => { server.close(); rmSync(ordner, { recursive: true, force: true }); });

describe('dokumentkette stand / alle', () => {
  it('stand nennt nie Erzeugtes und schreibt nichts', async () => {
    const r = await skript(['stand', 'p1', '--json']);
    assert.equal(r.code, 0, r.fehler);
    assert.deepEqual(JSON.parse(r.aus).fehlend, ['lv', 'kostenseite', 'nachbarn', 'bericht']);
    assert.equal(schreibend.length, 0);
  });
  it('--nur-veraltet lässt nie Erzeugtes aus', async () => {
    const r = await skript(['alle', 'p1', ordner, '--nur-veraltet']);
    assert.equal(r.code, 0, r.fehler);
    assert.deepEqual([readdirSync(ordner), schreibend.length], [[], 0]);
  });
  it('alle: Reihenfolge der Kette, Stempel als einziger Schreibzugriff, ein Konflikt wird wiederholt', async () => {
    konflikte = 1;
    const r = await skript(['alle', 'p1', ordner], { BIT_KETTE_WEG: 'harness' });
    assert.equal(r.code, 0, r.fehler);
    const zeilen = r.aus.trim().split('\n').map((z) => z.split(' — ')[0].replace(ordner, ''));
    assert.deepEqual(zeilen, ['geschrieben: /lv.html', 'geschrieben: /kostenseite.html', 'übersprungen: Antrag auf Befreiung', 'geschrieben: /nachbarn.html', 'offen: Bericht bündeln'].map((z) => (process.platform === 'win32' ? z.replace('/', '\\') : z)));
    assert.match(r.aus, /wartet auf PDF/);
    assert.ok(schreibend.every((s) => Object.keys(s).join() === 'kettenstand'));
    assert.deepEqual(Object.keys(daten.projekt.kettenstand.glieder).sort(), ['blaetter', 'kostenseite', 'lv', 'nachbarn', 'sparpakete']);
    assert.equal(daten.projekt.kettenstand.glieder.lv.weg, 'harness');
    // 100.000 × (1 + 0,10 + 0,12) × 1,19 = 145.180
    assert.equal(daten.projekt.kettenstand.glieder.lv.kennzahlen.brutto, 145180);
    assert.ok(readFileSync(join(ordner, 'lv.html'), 'utf8').includes('145.180,00 €'));
  });
  it('danach: Aktuelles ausgelassen; nach einer LV-Änderung nur LV und Kostenseite', async () => {
    assert.match((await skript(['alle', 'p1', ordner])).aus, /übersprungen: Kostenschätzung \+ LV \(lesbar\) — aktuell/);
    daten.LVPosition[0].quantity = 2;
    const stand = JSON.parse((await skript(['stand', 'p1', '--json'])).aus);
    assert.deepEqual(stand.neu_zu_erzeugen, ['lv', 'kostenseite']);
    assert.match((await skript(['stand', 'p1'])).aus, /1 Position, 100\.000 € netto → 1 Position, 200\.000 € netto/);
  });
  it('eine nicht lesbare Liste beendet den Befehl, nichts wird leer gedruckt', async () => {
    kaputt = 'KostenStand';
    const r = await skript(['alle', 'p1', ordner]);
    kaputt = '';
    assert.equal(r.code, 1);
    assert.match(r.fehler, /nicht lesbar/);
  });
  it('fehlende Angaben', async () => {
    assert.match((await skript(['alle', 'p1'])).fehler, /Zielordner fehlt/);
    assert.match((await skript(['lv', 'p1'])).fehler, /Zieldatei fehlt/);
    assert.equal((await skript(['stand'])).code, 1);
  });
});

describe('Abgleich von Modell und LV', () => {
  const fenster = (/** @type {string} */ typeId) => [1, 2, 3, 4].map((i) => ({ kind: 'window', typeId, wallIdx: 1, u: i * 2 - 1, _idx: 10 + i }));
  /** Four windows in a drawn wall, a build-up of the project, a room layout of the workshop. @param {string} typ @returns {any} */
  const modell = (typ) => ({ id: 'm', project_id: 'p1', storeys: 2, storeyHeight: 3, footprintM: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }],
    autoFenster: { aus: true }, entranceCfg: { enabled: false }, customWindows: fenster(typ), werkstatt_layer: { angewendet: true, typ: 'mittelflur' },
    customWalls: [{ a: { x: 0, z: 4 }, b: { x: 10, z: 4 }, level: 0, composite: 'p-1', height: 3, _idx: 1 }],
    aufbauten_layer: { aufbauten: { 'p-1': { name: 'Eigene Wand', skins: [{ name: 'KS', material: 'ks', thickness: 175 }] } } } });
  const TAUSCH = 'Fenster: 4 × Dreiflügelig 2,70 × 1,40 m → 4 × Zweiflügelig 1,80 × 1,40 m';
  /** What the app calculates from the same records (AVA.jsx registers the project's build-ups, CostControl.jsx compares). */
  const wieApp = () => {
    const m = daten.BimModel[0], layer = m?.aufbauten_layer ?? null;
    setzeProjektAufbauten(layer);
    try { const { status, geprueft_am, aenderungen } = modellAbgleich(daten.projekt, m ?? null); return { status, geprueft_am, aenderungen }; } finally { gibProjektAufbautenFrei(layer); }
  };
  const abgleich = async () => JSON.parse((await skript(['stand', 'p1', '--json'])).aus).modellabgleich;

  it('kein Modell: keine Zeile, nichts zu bestätigen', async () => {
    assert.equal((await abgleich()).status, 'kein_modell');
    assert.doesNotMatch((await skript(['stand', 'p1'])).aus, /Modell/);
    assert.match((await skript(['lv-geprueft', 'p1'])).fehler, /kein Modell/);
  });
  it('altes Projekt: noch nie abgeglichen, „alle“ warnt nicht', async () => {
    daten.BimModel = [modell('triple')];
    assert.equal((await abgleich()).status, 'nie');
    assert.match((await skript(['stand', 'p1'])).aus, /^LV noch nicht mit dem Modell abgeglichen\n/);
    assert.doesNotMatch((await skript(['alle', 'p1', ordner])).aus, /Achtung/);
  });
  it('lv-geprueft: nicht für den KI-Agenten; sonst der einzige Schreibzugriff, ein Konflikt wird wiederholt', async () => {
    schreibend.length = 0;
    const agent = await skript(['lv-geprueft', 'p1'], { BIT_KETTE_WEG: 'harness' });
    assert.deepEqual([agent.code, schreibend.length], [1, 0]);
    assert.match(agent.fehler, /prüft ein Mensch/);
    konflikte = 1;
    const r = await skript(['lv-geprueft', 'p1']);
    assert.equal(r.code, 0, r.fehler);
    assert.deepEqual(schreibend.map((s) => Object.keys(s).join()), ['modellabgleich']);
    assert.deepEqual([daten.projekt.modellabgleich.projekt_id, daten.projekt.modellabgleich.weg], ['p1', 'skript']);
    assert.equal((await abgleich()).status, 'gleich');
    assert.match((await skript(['stand', 'p1'])).aus, /^LV passt zum geprüften Modellstand vom \d/);
  });
  it('Fenstertausch: derselbe Zustand wie in der App, auch mit Projekt-Aufbau und Raumaufteilung', async () => {
    daten.BimModel = [modell('double')];
    daten.BimModel[0].customWalls[0].height = 2.8; // 10 m × 3,00 m → 10 m × 2,80 m, named with the build-up of the project
    const a = await abgleich();
    assert.deepEqual(a, wieApp());
    assert.equal(a.status, 'anders');
    assert.match((await skript(['stand', 'p1'])).aus, new RegExp(`Modell geändert, LV prüfen\\n[\\s\\S]*Innenwände: Eigene Wand 30 m² → Eigene Wand 28 m²\\n {4}${TAUSCH}`));
    daten.BimModel[0].customWalls[0].height = 3;
  });
  it('„alle“ warnt und läuft weiter, auch danach bleibt der Hinweis; Dokumente veralten nicht durch das Modell', async () => {
    const r = await skript(['alle', 'p1', ordner]);
    assert.equal(r.code, 0, r.fehler);
    assert.match(r.aus, /^Achtung: Modell geändert, LV prüfen/);
    assert.ok(r.aus.includes(TAUSCH));
    assert.match(r.aus, /übersprungen: Kostenschätzung \+ LV \(lesbar\) — aktuell/);
    assert.equal((await abgleich()).status, 'anders');
  });
  it('zurückgetauscht: Hinweis weg; Modell nicht ladbar: nicht bestimmbar, der Stand der Dokumente kommt trotzdem', async () => {
    daten.BimModel = [modell('triple')];
    assert.equal((await abgleich()).status, 'gleich');
    kaputt = 'BimModel';
    const json = await abgleich(), text = await skript(['stand', 'p1']), geprueft = await skript(['lv-geprueft', 'p1']);
    kaputt = '';
    assert.equal(json.status, 'unbekannt');
    assert.equal(text.code, 0);
    assert.match(text.aus, /nicht bestimmbar[\s\S]*Kostenschätzung \+ LV/);
    assert.equal(geprueft.code, 1);
  });
  it('skizze-uebernehmen: vermerkt nur bei leerem LV ohne Modell; scheitert nur der Vermerk, bleibt die Übernahme und es steht da', async () => {
    const eingabe = join(ordner, 'skizze.json');
    writeFileSync(eingabe, JSON.stringify({ laenge: 10, breite: 8, geschosse: 2 }));
    const altesLv = daten.LVPosition;
    /** @param {any[]} lv */
    const uebernahme = async (lv) => { daten.LVPosition = [...lv]; daten.BimModel = []; delete daten.projekt.modellabgleich; return skript(['skizze-uebernehmen', 'p1', eingabe]); };
    try {
      assert.equal((await uebernahme([])).code, 0);
      assert.equal((await abgleich()).status, 'gleich');
      await uebernahme(altesLv);
      assert.equal((await abgleich()).status, 'nie');
      projektGesperrt = true;
      const r = await uebernahme([]);
      projektGesperrt = false;
      assert.equal(r.code, 0);
      assert.match(r.aus, /übernommen: Umriss 80 m²[\s\S]*Achtung: .*Platte voll/);
      assert.ok(daten.LVPosition.length > 0);
      assert.equal((await abgleich()).status, 'nie');
    } finally { projektGesperrt = false; daten.LVPosition = altesLv; }
  });
});
