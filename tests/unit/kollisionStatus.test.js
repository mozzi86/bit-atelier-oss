// kollisionStatus.test.js — tick-off state of the clash check structure ↔ building services (@designer/lib/kollisionStatus.js,
// PLAN-10X V8): hardening of the stored layer, state changes, keys drawn as done, counts with orphans, BCF topics with stable
// guids (and a real .bcf container), minutes draft and CSV model.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  KOLLISION_LAYER_DEFAULT, KOLLISION_PROTOKOLL_TITEL, kollisionLayerNormal, standVon, statusSetzen, erledigteSchluessel,
  kollisionZaehlung, topicGuidAus, kollisionenAlsBcfTopics, kollisionenAlsProtokoll, kollisionenTabelle,
} from '@designer/lib/kollisionStatus';
import { buildBcfZip } from '@ifc/lib/bcf';
import { tabelleAlsCsv } from '@core/lib/tabellenExport';

const JETZT = new Date('2026-12-13T10:00:00Z');
/** @param {string} k @param {Partial<any>} [x] */
const befund = (k, x = {}) => {
  const [kanteId, gegen, gegenId] = k.split('|');
  return { schluessel: k, nr: 1, art: gegen === 'stuetze' ? 'kollision' : 'durchbruch', gegen, gegenId, kanteId, gewerk: 'heizung', dn: 50,
    level: 0, box: { x0: 1, z0: 2, x1: 3, z1: 4 }, ...x };
};
const A = befund('k1|stuetze|S1', { nr: 1 });
const B = befund('k1|traeger|T1', { nr: 2 });
const C = befund('k2|wand|W1', { nr: 3, level: 1 });
const satz = (/** @type {any} */ f) => `${f.nr}. ${f.gewerk} gegen ${f.gegenId}`;

describe('kollisionLayerNormal', () => {
  it('empty or broken input gives an empty status map', () => {
    for (const roh of [null, undefined, 42, [], 'x', { status: [] }, { status: null }]) {
      assert.deepEqual(kollisionLayerNormal(roh).status, {});
    }
    assert.deepEqual(kollisionLayerNormal(KOLLISION_LAYER_DEFAULT).status, {});
  });
  it('drops unknown states, non-objects and open entries without a note; keeps v/updatedAt', () => {
    const l = kollisionLayerNormal({ v: 1, updatedAt: 'x', status: {
      a: { stand: 'erledigt', am: '2026-12-01' }, b: { stand: 'kaputt' }, c: 'erledigt', d: { stand: 'offen' },
      e: { stand: 'offen', notiz: 'Höhe prüfen' }, f: { stand: 'akzeptiert', notiz: 'x'.repeat(900) },
    } });
    assert.deepEqual(Object.keys(l.status).sort(), ['a', 'e', 'f']);
    assert.equal(l.status.f.notiz.length, 500);
    assert.equal(l.v, 1);
    assert.equal(l.updatedAt, 'x');
  });
});

describe('statusSetzen / standVon', () => {
  it('sets, changes and clears a state without mutating the input', () => {
    const l0 = { status: {} };
    const l1 = statusSetzen(l0, A.schluessel, { stand: 'erledigt', jetzt: JETZT });
    assert.deepEqual(l0.status, {});
    assert.deepEqual(l1.status[A.schluessel], { stand: 'erledigt', am: '2026-12-13' });
    assert.equal(standVon(l1, A.schluessel), 'erledigt');
    assert.equal(standVon(l1, B.schluessel), 'offen');
    const l2 = statusSetzen(l1, A.schluessel, { stand: 'offen', jetzt: JETZT });
    assert.equal(A.schluessel in l2.status, false);
  });
  it('a note alone keeps the state; an open finding with a note is stored', () => {
    const l1 = statusSetzen({}, A.schluessel, { stand: 'akzeptiert', jetzt: JETZT });
    const l2 = statusSetzen(l1, A.schluessel, { notiz: 'unter dem Träger geführt', jetzt: JETZT });
    assert.deepEqual(l2.status[A.schluessel], { stand: 'akzeptiert', notiz: 'unter dem Träger geführt', am: '2026-12-13' });
    const l3 = statusSetzen({}, B.schluessel, { notiz: 'Höhe klären', jetzt: JETZT });
    assert.equal(standVon(l3, B.schluessel), 'offen');
    assert.equal(l3.status[B.schluessel].notiz, 'Höhe klären');
  });
  it('rejects an unknown state', () => {
    assert.throws(() => statusSetzen({}, A.schluessel, { stand: /** @type {any} */ ('weg') }), /Unbekannter Stand/);
  });
});

describe('erledigteSchluessel / kollisionZaehlung', () => {
  const layer = { status: {
    [A.schluessel]: { stand: 'erledigt', am: '' }, [B.schluessel]: { stand: 'akzeptiert', am: '' },
    'alt|stuetze|S9': { stand: 'erledigt', am: '' }, [C.schluessel]: { stand: 'offen', notiz: 'n', am: '' },
  } };
  it('done = erledigt + akzeptiert, never an open entry with a note', () => {
    assert.deepEqual(erledigteSchluessel(layer).sort(), [A.schluessel, B.schluessel, 'alt|stuetze|S9'].sort());
  });
  it('counts the current findings and lists the orphaned keys', () => {
    assert.deepEqual(kollisionZaehlung([A, B, C], layer), { gesamt: 3, offen: 1, erledigt: 1, akzeptiert: 1, verwaist: ['alt|stuetze|S9'] });
    assert.deepEqual(kollisionZaehlung([], null), { gesamt: 0, offen: 0, erledigt: 0, akzeptiert: 0, verwaist: [] });
  });
});

describe('BCF export', () => {
  it('topic guids are valid, stable and distinct per key', () => {
    const g = topicGuidAus(A.schluessel);
    assert.match(g, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(topicGuidAus(A.schluessel), g);
    assert.notEqual(topicGuidAus(B.schluessel), g);
  });
  it('maps state to BCF status, note to a comment, camera above the box', () => {
    const layer = statusSetzen(statusSetzen({}, A.schluessel, { stand: 'erledigt', jetzt: JETZT }), B.schluessel,
      { stand: 'akzeptiert', notiz: 'Unterführung', jetzt: JETZT });
    const topics = kollisionenAlsBcfTopics([A, B, C], layer, { satz, geschosse: 3 });
    assert.deepEqual(topics.map((x) => x.topicStatus), ['Resolved', 'Closed', 'Open']);
    assert.deepEqual(topics.map((x) => x.topicType), ['Clash', 'Issue', 'Issue']);
    assert.equal(topics[1].kommentare[0].text, 'Unterführung');
    assert.equal(topics[0].kommentare.length, 0);
    assert.deepEqual(topics[2].kamera, { pos: [2, -2, 13], ziel: [2, 3, 3] });
    assert.equal(topics[0].titel, '1. heizung gegen S1');
  });
  it('the topics build a real .bcf container', () => {
    const bytes = buildBcfZip(kollisionenAlsBcfTopics([A, B], {}, { satz }), { datum: '2026-12-13T10:00:00Z' });
    assert.ok(bytes instanceof Uint8Array && bytes.length > 200);
    const text = new TextDecoder().decode(bytes);
    assert.ok(text.includes(`${topicGuidAus(A.schluessel)}/markup.bcf`));
    assert.ok(text.includes('<Title>1. heizung gegen S1</Title>'));
  });
});

describe('minutes export', () => {
  it('open → task (structural engineer for penetrations, services for reroutes), accepted → decision, done → left out', () => {
    const layer = statusSetzen({}, C.schluessel, { stand: 'akzeptiert', notiz: 'Aussparung im Rohbau', jetzt: JETZT });
    const erledigt = statusSetzen(layer, 'k9|stuetze|S9', { stand: 'erledigt', jetzt: JETZT });
    const p = kollisionenAlsProtokoll([A, B, C, befund('k9|stuetze|S9')], erledigt,
      { projektId: 'p1', satz, jetzt: JETZT, protokolle: [{ titel: KOLLISION_PROTOKOLL_TITEL, nummer: 2 }, { titel: 'Jour fixe', nummer: 9 }] });
    assert.ok(p);
    assert.equal(p.project_id, 'p1');
    assert.equal(p.nummer, 3);
    assert.equal(p.datum, '2026-12-13');
    assert.deepEqual(p.punkte.map((x) => [x.art, x.zustaendig, x.status]),
      [['aufgabe', 'TGA-Planung', 'offen'], ['aufgabe', 'Tragwerksplanung', 'offen'], ['festlegung', '', '']]);
    assert.equal(p.punkte[2].text, '3. heizung gegen W1 — Aussparung im Rohbau');
  });
  it('nothing open or accepted → null', () => {
    const layer = statusSetzen({}, A.schluessel, { stand: 'erledigt', jetzt: JETZT });
    assert.equal(kollisionenAlsProtokoll([A], layer, { projektId: 'p1', satz }), null);
    assert.equal(kollisionenAlsProtokoll([], {}, { projektId: 'p1', satz }), null);
  });
});

describe('CSV export', () => {
  it('one row per finding with state, note and date', () => {
    const layer = statusSetzen({}, B.schluessel, { stand: 'akzeptiert', notiz: 'ok; laut TWP', jetzt: JETZT });
    const m = kollisionenTabelle([A, B], layer, { satz });
    assert.deepEqual(m.zeilen.map((z) => [z.nr, z.stand, z.notiz, z.am]), [[1, 'offen', '', ''], [2, 'akzeptiert', 'ok; laut TWP', '2026-12-13']]);
    const csv = tabelleAlsCsv(m);
    assert.ok(csv.includes('Befund'));
    assert.ok(csv.includes('"ok; laut TWP"'), 'separator inside a note is quoted');
  });
});
