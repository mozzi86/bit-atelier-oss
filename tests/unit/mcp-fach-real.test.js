// mcp-fach-real.test.js — the domain tools of tools/mcp-fach.mjs against the REAL app: server/index.js on its own temp data folder
// and free port, tools/mcp-server.mjs as a child process (with and without --schreiben). A neutral test house (10 × 8 m, one
// basement, flat ground at −0,30 m typed per corner) goes through: LV read with totals → sync preview (writes nothing) →
// ausfuehren with the stand (stale stand refused) → model summary → layer field preview / write (element lists refused) → building
// pit equal to the app's own kernel, what-if not stored → project file link / list / open preview / sync pass.

import { describe, it, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baugrubeBerechnen } from '@core/lib/massing/baugrube.js';
import { gelaendeEbenen } from '@core/lib/massing/gelaendeEbenen.js';
import { elevationOf } from '@core/lib/bauteil/hoehen.js';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATEN = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-fach-real-'));
const SCHLUESSEL = path.join(DATEN, 'personal.key');
/** @type {import('node:child_process').ChildProcess[]} */
const gestartet = [];

/** @returns {Promise<number>} a free TCP port on 127.0.0.1 */
function freierPort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = /** @type {net.AddressInfo} */ (s.address()); s.close(() => resolve(port)); });
  });
}

after(async () => {
  for (const p of gestartet.reverse()) {
    if (p.exitCode === null && p.signalCode === null) { p.kill(); await new Promise((r) => { p.once('exit', r); setTimeout(r, 5000); }); }
  }
  try { fs.rmSync(DATEN, { recursive: true, force: true }); } catch { /* temp folder, leave it */ }
});

/** @param {number} port */
async function appStarten(port) {
  const api = spawn(process.execPath, [path.join(WURZEL, 'server', 'index.js')], {
    cwd: WURZEL, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BIT_DATA_DIR: DATEN, BIT_PERSONAL_SCHLUESSEL: SCHLUESSEL, API_PORT: String(port), BIT_STEUERUNG_TOKEN: '' },
  });
  gestartet.push(api);
  let log = '';
  api.stdout.on('data', (s) => { log += s; });
  api.stderr.on('data', (s) => { log += s; });
  for (let i = 0; i < 240; i += 1) {
    try { if ((await fetch(`http://127.0.0.1:${port}/api/status`)).ok) return; } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  throw new Error(`API did not start:\n${log.slice(-1500)}`);
}

/** The MCP server as a child process. @param {string} apiUrl @param {string[]} flags */
function mcpStarten(apiUrl, flags) {
  const env = { ...process.env, BIT_API_URL: apiUrl, BIT_DATA_DIR: DATEN };
  delete env.BIT_STEUERUNG_TOKEN;
  const kind = spawn(process.execPath, [path.join(WURZEL, 'tools', 'mcp-server.mjs'), ...flags], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  gestartet.push(kind);
  const warter = new Map();
  let rest = '';
  kind.stdout.setEncoding('utf8');
  kind.stdout.on('data', (s) => {
    rest += s;
    let i;
    while ((i = rest.indexOf('\n')) >= 0) { const m = JSON.parse(rest.slice(0, i)); rest = rest.slice(i + 1); warter.get(m.id)?.(m); }
  });
  let n = 1;
  const rpc = (/** @type {string} */ method, /** @type {any} */ params) => {
    const id = n++; const p = new Promise((r) => warter.set(id, r));
    kind.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); return /** @type {Promise<any>} */ (p);
  };
  return {
    rpc,
    /** @param {string} name @param {any} args @returns {Promise<{text: string, isError: boolean, json: any}>} */
    async roh(name, args) {
      const r = await rpc('tools/call', { name, arguments: args });
      const text = r.result?.content?.[0]?.text ?? JSON.stringify(r.error);
      let json = null; try { json = JSON.parse(text); } catch { /* error texts are plain sentences */ }
      return { text, isError: r.result?.isError === true, json };
    },
    /** @param {string} name @param {any} args */
    async werkzeug(name, args) {
      const r = await this.roh(name, args);
      assert.notEqual(r.isError, true, `${name}: ${r.text}`);
      return r.json;
    },
    ende: () => new Promise((r) => { kind.on('exit', r); kind.stdin.end(); }),
  };
}

const UMRISS = [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }];
const GESCHOSSE = [{ level: -1, hoehe_m: 2.6 }, { level: 0, hoehe_m: 2.8 }];
const GELAENDE = { v: 1, punkte: UMRISS.map((p) => ({ ...p, bestand_m: -0.3 })) };

describe('MCP domain tools against the real server/index.js', () => {
  /** @type {string} */ let API;
  /** @type {any} */ let projekt;
  /** @type {any} */ let modell;
  /** @type {ReturnType<typeof mcpStarten>} */ let mcp;
  const lies = async (/** @type {string} */ pfad) => (await fetch(`${API}${pfad}`)).json();
  const schreib = async (/** @type {string} */ methode, /** @type {string} */ pfad, /** @type {any} */ body) => {
    const r = await fetch(`${API}${pfad}`, { method: methode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.ok(r.ok, `${methode} ${pfad} → ${r.status}`);
    return r.json();
  };

  before(async () => {
    const port = await freierPort();
    await appStarten(port);
    API = `http://127.0.0.1:${port}/api`;
    projekt = await schreib('POST', '/entities/Project', { name: 'Testhaus MCP', status: 'design' });
    await schreib('POST', '/entities/LVPosition', { project_id: projekt.id, oz: '001.01', trade: 'Erdarbeiten', title: 'Oberboden abtragen', short_text: 'Oberboden abtragen', quantity: 100, unit: 'm²', unit_price: 6.5, ust_satz: 0.19 });
    await schreib('POST', '/entities/LVPosition', { project_id: projekt.id, oz: '001.02', trade: 'Erdarbeiten', title: 'Baugrube ausheben', short_text: 'Baugrube ausheben', quantity: 200, unit: 'm³', unit_price: 14, ust_satz: 0.19 });
    modell = await schreib('POST', '/entities/BimModel', { project_id: projekt.id, footprintM: UMRISS, storeys: 1, storeyHeight: 2.8, untergeschosse: 1, geschosse: GESCHOSSE,
      customWalls: [{ id: 'w1' }], gelaende_layer: GELAENDE });
    mcp = mcpStarten(API, ['--schreiben']);
    await mcp.rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'test' } });
  });

  it('tools/list: the ten domain tools, the writing ones only with --schreiben', { timeout: 60000 }, async () => {
    const namen = (await mcp.rpc('tools/list', {})).result.tools.map((/** @type {any} */ t) => t.name);
    for (const n of ['lv_lesen', 'lv_abgleichen', 'modell_lesen', 'modell_feld_lesen', 'modell_feld_setzen', 'baugrube_berechnen',
      'projektdatei_lesen', 'projektdatei_verknuepfen', 'projektdatei_oeffnen', 'projektdatei_abgleichen']) assert.ok(namen.includes(n), n);
    const lesend = mcpStarten(API, []);
    await lesend.rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'test' } });
    const nur = (await lesend.rpc('tools/list', {})).result.tools.map((/** @type {any} */ t) => t.name);
    assert.ok(nur.includes('lv_lesen') && nur.includes('baugrube_berechnen'));
    for (const n of ['lv_abgleichen', 'modell_feld_setzen', 'projektdatei_verknuepfen', 'projektdatei_oeffnen', 'projektdatei_abgleichen']) assert.ok(!nur.includes(n), n);
    const r = await lesend.roh('lv_abgleichen', { projekt_id: projekt.id, positionen: [{ oz: '001.01', trade: 'Erdarbeiten', quantity: 1 }] });
    assert.equal(r.isError, true);
    assert.match(r.text, /Schreibrecht fehlt/);
    await lesend.ende();
  });

  it('lv_lesen: positions in OZ order with net/gross totals per trade and the stand', async () => {
    const lv = await mcp.werkzeug('lv_lesen', { projekt_id: projekt.id });
    assert.deepEqual(lv.datensaetze.map((/** @type {any} */ r) => r.oz), ['001.01', '001.02']);
    assert.equal(lv.summe_netto_eur, 100 * 6.5 + 200 * 14);
    assert.equal(lv.summe_brutto_eur, Math.round((100 * 6.5 + 200 * 14) * 1.19 * 100) / 100);
    assert.equal(lv.je_gewerk[0].trade, 'Erdarbeiten');
    assert.match(lv.stand, /^[0-9a-f]{16}$/);
  });

  it('lv_abgleichen: preview writes nothing; ausfuehren needs the stand; a stale stand is refused; the right one writes', async () => {
    const positionen = [
      { oz: '001.01', trade: 'Erdarbeiten', quantity: 120 },
      { oz: '002.01', trade: 'Maurer', title: 'KS-Mauerwerk 17,5 cm', quantity: 80, unit: 'm²', unit_price: '95,00', ust_satz: 0.19 },
    ];
    const v = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen });
    assert.equal(v.vorschau, true);
    assert.deepEqual(v.zusammenfassung, { neu: 1, aendern: 1, gleich: 0, nur_app: 1, probleme: 0 });
    assert.equal(v.nur_app, undefined, 'a partial sync lists no app-only positions');
    assert.equal((await lies(`/entities/LVPosition?project_id=${projekt.id}`)).length, 2, 'the preview wrote nothing');

    const ohne = await mcp.roh('lv_abgleichen', { projekt_id: projekt.id, positionen, ausfuehren: true });
    assert.equal(ohne.isError, true);
    assert.match(ohne.text, /stand fehlt/);
    const alt = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen, ausfuehren: true, stand: '0000000000000000' });
    assert.equal(alt.uebernommen, false);
    assert.match(alt.grund, /inzwischen geändert/);

    const a = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen, ausfuehren: true, stand: v.stand });
    assert.equal(a.uebernommen, true, JSON.stringify(a));
    assert.equal(a.angelegt, 1);
    assert.equal(a.geaendert, 1);
    const jetzt = await lies(`/entities/LVPosition?project_id=${projekt.id}`);
    assert.equal(jetzt.length, 3);
    assert.equal(jetzt.find((/** @type {any} */ r) => r.oz === '001.01').quantity, 120);
    const neu = jetzt.find((/** @type {any} */ r) => r.oz === '002.01');
    assert.equal(neu.unit_price, 95);
    assert.equal(neu.short_text, 'KS-Mauerwerk 17,5 cm');

    const wieder = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen, vollstaendig: true });
    assert.equal(wieder.zusammenfassung.gleich, 2);
    assert.equal(wieder.naechster_schritt, null);
    assert.deepEqual(wieder.nur_app.map((/** @type {any} */ r) => r.oz), ['001.02'], 'vollstaendig lists the app-only position (never deleted)');
  });

  it('lv_abgleichen: a position changed in the app between preview and ausfuehren → nicht übernommen, nothing overwritten', async () => {
    const positionen = [{ oz: '001.02', trade: 'Erdarbeiten', quantity: 250 }];
    const v = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen });
    const id = v.aendern[0].id;
    await new Promise((r) => setTimeout(r, 5));
    await schreib('PUT', `/entities/LVPosition/${id}`, { quantity: 210 });
    const a = await mcp.werkzeug('lv_abgleichen', { projekt_id: projekt.id, positionen, ausfuehren: true, stand: v.stand });
    assert.equal(a.uebernommen, false);
    assert.equal((await lies(`/entities/LVPosition/${id}`)).quantity, 210);
  });

  it('modell_lesen and modell_feld_setzen: preview, write with the stand, element lists refused', async () => {
    const u = await mcp.werkzeug('modell_lesen', { projekt_id: projekt.id });
    assert.equal(u.id, modell.id);
    assert.equal(u.programm.grundriss.flaeche_m2, 80);
    assert.equal(u.bauteile.customWalls, 1);
    assert.equal(u.fachlayer.gelaende_layer.schreibbar, true);

    const v = await mcp.werkzeug('modell_feld_setzen', { projekt_id: projekt.id, feld: 'baugrube_layer', wert: { boeschung_grad: 45, arbeitsraum_m: 1 } });
    assert.equal(v.vorschau, true);
    assert.equal(v.vorher, null);
    assert.deepEqual(v.geaenderte_schluessel.sort(), ['arbeitsraum_m', 'boeschung_grad']);
    assert.equal(v.wirksame_parameter.boeschung_grad, 45);
    assert.equal((await lies(`/entities/BimModel/${modell.id}`)).baugrube_layer, undefined, 'the preview wrote nothing');

    const a = await mcp.werkzeug('modell_feld_setzen', { projekt_id: projekt.id, feld: 'baugrube_layer', wert: { boeschung_grad: 45, arbeitsraum_m: 1 }, ausfuehren: true, stand: v.stand });
    assert.equal(a.uebernommen, true, JSON.stringify(a));
    const gespeichert = await lies(`/entities/BimModel/${modell.id}`);
    assert.equal(gespeichert.baugrube_layer.boeschung_grad, 45);
    assert.deepEqual(gespeichert.customWalls, [{ id: 'w1' }], 'other model fields untouched');

    const alt = await mcp.werkzeug('modell_feld_setzen', { projekt_id: projekt.id, feld: 'baugrube_layer', wert: { boeschung_grad: 60 }, ausfuehren: true, stand: v.stand });
    assert.equal(alt.uebernommen, false, 'the stand of the first preview is stale now');

    const gesperrt = await mcp.roh('modell_feld_setzen', { projekt_id: projekt.id, feld: 'customWalls', wert: [], modus: 'ersetzen' });
    assert.equal(gesperrt.isError, true);
    assert.match(gesperrt.text, /gesperrt/);
    const feld = await mcp.werkzeug('modell_feld_lesen', { projekt_id: projekt.id, feld: 'baugrube_layer' });
    assert.equal(feld.wert.arbeitsraum_m, 1);
  });

  it('baugrube_berechnen: the app kernel on the stored model and assumptions; what-if is computed but not stored', async () => {
    const b = await mcp.werkzeug('baugrube_berechnen', { projekt_id: projekt.id });
    assert.equal(b.gelaende.bestand, 'ecken');
    assert.equal(b.parameter.boeschung_grad, 45, 'the stored baugrube_layer counts');
    const ebenen = gelaendeEbenen({ massing: null, umriss: UMRISS, lageSite: { x: 0, y: 0 }, punkte: GELAENDE });
    const erwartet = baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: elevationOf(-1, GESCHOSSE), bestand: ebenen.bestand, neu: ebenen.neu, parameter: { boeschung_grad: 45, arbeitsraum_m: 1 } });
    assert.ok(erwartet);
    assert.deepEqual(b.volumen_m3, erwartet.volumen);
    assert.equal(b.hoehen_m.okff_keller, -2.6);
    assert.ok(b.volumen_m3.aushub > 100);

    const w = await mcp.werkzeug('baugrube_berechnen', { projekt_id: projekt.id, parameter: { boeschung_grad: 60 } });
    assert.deepEqual(w.was_waere_wenn.geaendert, ['boeschung_grad']);
    assert.ok(w.volumen_m3.grube < b.volumen_m3.grube, 'a steeper slope digs less');
    assert.equal((await lies(`/entities/BimModel/${modell.id}`)).baugrube_layer.boeschung_grad, 45, 'what-if not stored');
  });

  it('wissen_suchen: answers with sources, an NDA project neither in the hits nor on request', async () => {
    const nda = await schreib('POST', '/entities/Project', { name: 'Geheim', status: 'design', nda: true });
    await schreib('POST', '/entities/Issue', { project_id: nda.id, title: 'Attika geheim', status: 'open' });
    await schreib('POST', '/entities/Issue', { project_id: projekt.id, title: 'Attika undicht', description: 'Aufkantung auf 15 cm erhöht', status: 'resolved' });
    await schreib('POST', '/entities/Schreiben', { betreff: 'Attika Rechnung', text: '-', bereich: 'buchhaltung' });
    const r = await mcp.werkzeug('wissen_suchen', { frage: 'Wie haben wir die Attika abgedichtet?' });
    assert.deepEqual(r.datensaetze.map((/** @type {any} */ d) => [d.quelle, d.titel, d.projekt]), [['Ticket', 'Attika undicht', 'Testhaus MCP']]);
    assert.equal(r.nicht_lesbar, undefined);
    const nein = await mcp.roh('wissen_suchen', { frage: 'Attika', projekt_id: nda.id });
    assert.equal(nein.isError, true);
    assert.match(nein.text, /NDA/);
  });

  it('projektdatei_*: link preview → link → list → open preview → sync pass; an existing file is never overwritten', async () => {
    const ziel = path.join(DATEN, 'Testhaus.bitproj');
    const v = await mcp.werkzeug('projektdatei_verknuepfen', { projekt_id: projekt.id, pfad: ziel });
    assert.equal(v.vorschau, true);
    assert.deepEqual(v.probleme, []);
    assert.equal(fs.existsSync(ziel), false, 'the preview wrote no file');
    const a = await mcp.werkzeug('projektdatei_verknuepfen', { projekt_id: projekt.id, pfad: ziel, ausfuehren: true });
    assert.equal(a.uebernommen, true, JSON.stringify(a));
    assert.ok(fs.existsSync(ziel));

    const l = await mcp.werkzeug('projektdatei_lesen', {});
    assert.equal(l.links.length, 1);
    assert.equal(l.links[0].projektId, projekt.id);

    const nochmal = await mcp.werkzeug('projektdatei_verknuepfen', { projekt_id: projekt.id, pfad: ziel });
    assert.ok(nochmal.probleme.some((/** @type {any} */ p) => p.art === 'datei_vorhanden' && p.blockiert));
    assert.equal(nochmal.naechster_schritt, null);

    const o = await mcp.werkzeug('projektdatei_oeffnen', { pfad: ziel });
    assert.equal(o.vorschau, true);
    assert.deepEqual(o.projekte.map((/** @type {any} */ p) => [p.id, p.lokal_vorhanden]), [[projekt.id, true]]);
    assert.ok(o.datei.anzahl.LVPosition >= 3);
    assert.deepEqual(o.schon_verknuepft, [projekt.id]);
    assert.match(o.hinweis, /ERSETZT/);

    const s = await mcp.werkzeug('projektdatei_abgleichen', { ausfuehren: true });
    assert.equal(s.uebernommen, true);
    assert.ok(Array.isArray(s.ergebnisse));
    await mcp.ende();
  });
});
