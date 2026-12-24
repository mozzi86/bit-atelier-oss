// skizzeUebernehmen.test.js — taking a sketch into the project is all or nothing (@ava/lib/skizzeUebernehmen.js, finding BIB-4): a
// failed save of the model must not leave LV positions that a second click creates again. It also notes that BoQ and model belong together,
// only when there was neither before (plan PLAN-MODELLABGLEICH-2026-12-23.md, M5).

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ladeKatalog } from '@core/lib/bauteil/katalog/index.js';
import { abgleichStempel, modellAbgleich } from '@core/lib/modellAbgleich';
import { skizzeZuLv } from '@ava/lib/skizzeZuLv';
import { skizzeUebernehmen } from '@ava/lib/skizzeUebernehmen';

before(async () => { assert.equal(await ladeKatalog(), true); });

const DATUM = { datum: '2026-12-23' };
const ergebnis = () => skizzeZuLv({ laenge: 10, breite: 8, geschosse: 2, aufbau_aussen: 'ks-wdvs-42-cm' });
/** A store in memory; `fehler` names the call that fails. */
const speicher = (/** @type {{modellSpeichern?: boolean, positionLoeschen?: boolean, modellLesen?: boolean, abPosition?: number, abgleich?: boolean}} */ fehler = {},
  /** @type {{lv?: any[], modell?: any, fremd?: any}} */ start = {}) => { // fremd = fields another device stored that the model read before does not show
  /** @type {any[]} */
  let lv = [...(start.lv || [])];
  let nr = 0;
  /** @type {any} */
  let modell = start.modell ?? null;
  /** @type {any[]} */
  const abgleiche = [];
  const wirf = () => { throw new Error('Netz weg'); };
  return {
    fehler, lv: () => lv, modell: () => modell, abgleiche,
    api: {
      positionenLesen: async () => [...lv],
      positionAnlegen: async (/** @type {any} */ d) => { if (fehler.abPosition !== undefined && lv.length >= fehler.abPosition) wirf(); const r = { ...d, id: `p${nr += 1}` }; lv.push(r); return r; },
      positionLoeschen: async (/** @type {string} */ id) => { if (fehler.positionLoeschen) wirf(); lv = lv.filter((p) => p.id !== id); },
      modellLesen: async () => { if (fehler.modellLesen) wirf(); return modell; },
      modellSpeichern: async (/** @type {string} */ _id, /** @type {any} */ patch) => { if (fehler.modellSpeichern) wirf(); modell = { ...modell, ...start.fremd, ...patch }; return modell; },
      abgleichSetzen: async (/** @type {string} */ _id, /** @type {any} */ gruppen) => { if (fehler.abgleich) wirf(); abgleiche.push(gruppen); },
    },
  };
};

describe('sketch into the project', () => {
  it('writes positions and outline, a second takeover is refused from the store, not from the list of the page', async () => {
    const s = speicher(); const r = ergebnis();
    assert.deepEqual(await skizzeUebernehmen('p', r, s.api, DATUM), { anzahl: r.positionen.length, hinweis: null });
    assert.ok(s.lv().length === r.positionen.length && s.lv().every((p) => p.quelle === 'skizze' && p.project_id === 'p'));
    assert.deepEqual([s.modell().footprintQuelle, s.modell().envComposite], [{ art: 'skizze', datum: '2026-12-23' }, 'p-1']);
    await assert.rejects(skizzeUebernehmen('p', r, s.api, DATUM), /schon Positionen aus einer Skizze/);
    assert.equal(s.lv().length, r.positionen.length);
  });
  it('a failed save of the model or of a later position leaves the LV as it was, the second try gives it once', async () => {
    for (const f of [{ modellSpeichern: true }, { abPosition: 3 }, { modellLesen: true }]) {
      const s = speicher({ ...f }); const r = ergebnis();
      await assert.rejects(skizzeUebernehmen('p', r, s.api, DATUM), /Netz weg/);
      assert.equal(s.lv().length, 0, JSON.stringify(f));
      for (const k of Object.keys(s.fehler)) delete (/** @type {any} */ (s.fehler))[k];
      await skizzeUebernehmen('p', r, s.api, DATUM);
      assert.equal(s.lv().length, r.positionen.length);
    }
  });
  it('says how many positions are left when taking back fails too', async () => {
    const s = speicher({ modellSpeichern: true, positionLoeschen: true }); const r = ergebnis();
    await assert.rejects(skizzeUebernehmen('p', r, s.api, DATUM), new RegExp(`Netz weg — ${r.positionen.length} Skizzen-Positionen stehen noch im LV`));
  });
});

describe('note that BoQ and model belong together', () => {
  const wand = { a: { x: 0, z: 0 }, b: { x: 5, z: 0 }, level: 0, thickness: 0.2, height: 3, _idx: 1 };
  it('is set in an empty project (also with an empty model record) and fits the stored model', async () => {
    for (const modell of [null, { id: 'm', storeys: 4 }]) {
      const s = speicher({}, { modell });
      await skizzeUebernehmen('p', ergebnis(), s.api, DATUM);
      assert.equal(s.abgleiche.length, 1);
      const projekt = { id: 'p', modellabgleich: abgleichStempel({ id: 'p' }, s.abgleiche[0], { weg: 'app', jetzt: 'j' }) };
      assert.equal(modellAbgleich(projekt, s.modell()).status, 'gleich');
    }
  });
  it('is not set with a BoQ before, a model before, or a wall another device drew meanwhile', async () => {
    for (const start of [{ lv: [{ id: 'x', quelle: 'gaeb' }] }, { modell: { id: 'm', customWalls: [wand] } }, { fremd: { customWalls: [wand] } }]) {
      const s = speicher({}, start); const r = ergebnis();
      assert.deepEqual(await skizzeUebernehmen('p', r, s.api, DATUM), { anzahl: r.positionen.length, hinweis: null });
      assert.equal(s.abgleiche.length, 0, JSON.stringify(start));
    }
  });
  it('a failure of the note keeps the takeover and is reported', async () => {
    const s = speicher({ abgleich: true }); const r = ergebnis();
    const a = await skizzeUebernehmen('p', r, s.api, DATUM);
    assert.equal(a.anzahl, r.positionen.length);
    assert.match(String(a.hinweis), /^Übernommen, aber .*Netz weg/);
    assert.ok(s.lv().length === r.positionen.length && s.modell().footprintQuelle);
  });
});
