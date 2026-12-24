// druckFenster.test.js — the print window (@core/lib/druck/druckSeite): opened empty in the click, filled later, print dialog exactly once and
// only for the finished document. A stand-in for the browser window; the real one is checked in tests/e2e/kette-nachziehen.spec.js.

import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { druckFensterOeffnen, druckFensterVorbereiten } from '@core/lib/druck/druckSeite';

const BLOB = 'blob:http://localhost/1';
/** A window as Chromium behaves: location.replace() never fires a load event at listeners attached before it. */
const fenster = () => {
  /** @type {any} */
  const w = { closed: false, rufe: /** @type {string[]} */ ([]), location: { href: 'about:blank', ziel: '', replace(/** @type {string} */ u) { this.ziel = u; } }, document: { readyState: 'complete' },
    addEventListener() {}, focus() { w.rufe.push('focus'); }, print() { w.rufe.push(`print ${w.location.href}`); }, close() { w.closed = true; } };
  return w;
};

describe('Druckfenster', () => {
  /** @type {any} */ let w;
  const vorher = { window: Object.getOwnPropertyDescriptor(globalThis, 'window'), erzeugen: URL.createObjectURL, freigeben: URL.revokeObjectURL };
  beforeEach(() => {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
    w = fenster();
    Object.defineProperty(globalThis, 'window', { value: { open: () => w }, configurable: true, writable: true });
    URL.createObjectURL = () => BLOB;
    URL.revokeObjectURL = () => {};
  });
  afterEach(() => {
    mock.timers.reset();
    if (vorher.window) Object.defineProperty(globalThis, 'window', vorher.window); else Reflect.deleteProperty(globalThis, 'window');
    URL.createObjectURL = vorher.erzeugen; URL.revokeObjectURL = vorher.freigeben;
  });

  it('druckt erst das fertige Dokument, genau einmal', () => {
    druckFensterVorbereiten()?.zeigen('<h1>x</h1>');
    assert.equal(w.location.ziel, BLOB);
    mock.timers.tick(500);
    assert.deepEqual(w.rufe, [], 'die leere Startseite wird nicht gedruckt');
    w.location.href = BLOB; w.document.readyState = 'loading';
    mock.timers.tick(500);
    assert.deepEqual(w.rufe, [], 'noch nicht fertig geladen');
    w.document.readyState = 'complete';
    mock.timers.tick(5000);
    assert.deepEqual(w.rufe, ['focus', `print ${BLOB}`]);
  });
  it('geschlossenes Fenster: kein Druck', () => {
    druckFensterVorbereiten()?.zeigen('x');
    w.close(); w.location.href = BLOB;
    mock.timers.tick(5000);
    assert.deepEqual(w.rufe, []);
  });
  it('während des Seitenwechsels nicht lesbar: weiter warten; nach 60 s aufgeben', () => {
    const { document: d } = w;
    Object.defineProperty(w, 'document', { configurable: true, get() { throw new Error('SecurityError'); } });
    w.location.href = BLOB;
    druckFensterVorbereiten()?.zeigen('x');
    mock.timers.tick(1000);
    assert.deepEqual(w.rufe, []);
    Object.defineProperty(w, 'document', { value: d });
    mock.timers.tick(100);
    assert.equal(w.rufe.length, 2);
    w = fenster();
    druckFensterVorbereiten()?.zeigen('x');
    mock.timers.tick(60200);
    w.location.href = BLOB;
    mock.timers.tick(5000);
    assert.deepEqual(w.rufe, []);
  });
  it('blockiertes Fenster: null bzw. false', () => {
    w = null;
    assert.equal(druckFensterVorbereiten(), null);
    assert.equal(druckFensterOeffnen('x'), false);
  });
});
