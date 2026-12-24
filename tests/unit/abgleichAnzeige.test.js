// abgleichAnzeige.test.js — what card and script say about the comparison of model and BoQ (@ava/lib/abgleichAnzeige.js, plan
// PLAN-MODELLABGLEICH-2026-12-23.md § 3): one sentence per state, when a person can confirm, the line per change, and an English text for
// every sentence and group name. In: hand-made results of modellAbgleich(). Out: assertions only.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ABGLEICH_TEXT, abgleichAnzeige, aenderungText } from '@ava/lib/abgleichAnzeige';
import { ABGLEICH_FEHLER_TEXT } from '@ava/lib/skizzeUebernehmen';
import { MODELL_GRUPPEN } from '@core/lib/modellAbgleich';
import { englischePaareAlle } from './helpers/woerterbuch.mjs';

const gruppen = { fenster: { hash: 'h', kennzahl: '4 × Zweiflügelig' } };
/** @param {any} teil @returns {any} */
const abgleich = (teil) => ({ geprueft_am: null, aenderungen: [], gruppen, ...teil });
const fenster = { gruppe: 'fenster', titel: 'Fenster', vorher: '4 × Dreiflügelig', nachher: '4 × Zweiflügelig' };

describe('Anzeige des Abgleichs', () => {
  it('kein Projekt, kein Modell, bestätigt gelöschtes Modell: keine Zeile', () => {
    assert.equal(abgleichAnzeige(null), null);
    assert.equal(abgleichAnzeige(abgleich({ status: 'kein_modell', gruppen: {} })), null);
    assert.equal(abgleichAnzeige(abgleich({ status: 'gleich', gruppen: {} })), null);
  });
  it('nur eine Abweichung warnt; bestätigen geht nur, wenn das Modell geladen und noch nicht geprüft ist', () => {
    const je = Object.fromEntries(['unbekannt', 'nie', 'gleich', 'anders'].map((status) => { const a = abgleichAnzeige(abgleich({ status })); return [status, [a?.warnung, a?.pruefbar]]; }));
    assert.deepEqual(je, { unbekannt: [false, false], nie: [false, true], gleich: [false, false], anders: [true, true] });
  });
  it('gelöschtes Modell nach einer Prüfung warnt', () => {
    assert.equal(abgleichAnzeige(abgleich({ status: 'anders', gruppen: {}, aenderungen: [{ ...fenster, nachher: 'keine' }] }))?.warnung, true);
  });
  it('Zeile je Änderung: vorher → nachher, bei gleichem Text „Einzelheiten geändert“, übersetzbar', () => {
    assert.equal(aenderungText(fenster), 'Fenster: 4 × Dreiflügelig → 4 × Zweiflügelig');
    assert.equal(aenderungText({ ...fenster, vorher: fenster.nachher }), 'Fenster: 4 × Zweiflügelig (Einzelheiten geändert)');
    assert.equal(aenderungText({ ...fenster, nachher: 'keine' }, (x) => ({ Fenster: 'Windows', keine: 'none' })[x] ?? x), 'Windows: 4 × Dreiflügelig → none');
  });
  it('jeder Satz und jeder Gruppenname hat einen englischen Text', () => {
    const da = new Set(englischePaareAlle().map(([k]) => k));
    const texte = [...Object.values(ABGLEICH_TEXT), ABGLEICH_FEHLER_TEXT, 'Einzelheiten geändert', 'keine', 'angewendet', ...MODELL_GRUPPEN.map((g) => g.titel)];
    assert.deepEqual(texte.filter((x) => !da.has(x)), []);
  });
});
