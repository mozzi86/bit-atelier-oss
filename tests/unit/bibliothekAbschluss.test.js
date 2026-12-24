// bibliothekAbschluss.test.js — the acceptance test of the office library (PLAN-10X "Bürobibliothek": "a second project takes over the
// savings blocks, a wall build-up and an object without typing anything again"). Project 1 stores its entries as office records;
// project 2 gets them by picking only. Plus the object templates on the component sheets (22.12.2026).

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ladeKatalog } from '@core/lib/bauteil/katalog/index.js';
import { GRUNDBESTAND, neueBueroVorlage, objektVorlagen } from '@core/lib/bauteil/objektVorlagen.js';
import { blattAusVorlage, gueltigerFestpreis, lvPositionAusBlatt, neuesBlatt, preis, vorlagenHinweis, wirksameParameter } from '@core/lib/bauteil/bauteilZeichnung.js';
import { neuerTextBaustein, neutralisieren, textBausteine } from '@core/lib/druck/textBausteine';
import { befreiungsantragHtml } from '@core/lib/druck/vorlagen';
import { aufbautenPatch } from '@ava/lib/aufbauLv';
import { skizzeZuLv } from '@ava/lib/skizzeZuLv';
import { bausteinAusBibliothek, bausteinFuerBibliothek } from '@ava/lib/sparBausteinBibliothek';

const basis = (/** @type {string} */ s) => /** @type {any} */ (GRUNDBESTAND.find((v) => v.schluessel === s));
/** An office template as the settings store it and the list gives it back. */
const buero = (/** @type {string} */ von, /** @type {any} */ aenderung) => {
  const rec = neueBueroVorlage(basis(von), aenderung);
  return /** @type {any} */ (objektVorlagen([{ id: 'x', ...rec }]).vorlagen.find((v) => v.schluessel === rec.schluessel));
};

before(async () => { assert.equal(await ladeKatalog(), true); });

describe('object from an office template', () => {
  it('brings its price; other dimensions fall back to the unit rates, back again restores it', () => {
    const b = blattAusVorlage(buero('carport-doppel', { titel: 'Carport Büro', parameter: { breite: 5.6 }, ep_netto: 12345 }), { id: 'a' });
    assert.deepEqual([preis(b).netto, preis(b).quelle], [12345, 'vorlage']);
    const breiter = { ...b, parameter: { ...b.parameter, breite: 6 } };
    assert.equal(gueltigerFestpreis(breiter), null);
    assert.equal(preis(breiter).quelle, 'saetze');
    assert.equal(preis({ ...breiter, parameter: { ...breiter.parameter, breite: 5.6 } }).netto, 12345);
  });
  it('a base template keeps the unit rates', () => {
    const b = blattAusVorlage(basis('carport-doppel'), { id: 'a' });
    assert.equal(b.festpreis, undefined);
    assert.equal(preis(b).quelle, 'saetze');
  });
  it('a stove derived from the wood stove stays a wood stove, its extras stay on the sheet', () => {
    const b = blattAusVorlage(buero('kaminofen', { parameter: { hoehe: 1.2 }, ep_netto: 5000 }), { id: 'a' });
    assert.equal(wirksameParameter(b).variante, 'kaminofen');
    const p = preis(b);
    assert.equal(p.posten.filter((x) => x.haupt).length, 1);
    assert.ok(p.netto > 5000 && p.posten.some((x) => !x.haupt));
  });
  it('a fence price counts per metre for any length and includes the gate once', () => {
    const b = blattAusVorlage(buero('zaun-stabgitter-120-tor', { parameter: { hoehe: 1.0 }, ep_netto: 140 }), { id: 'a' });
    assert.equal(preis(b).netto, 20 * 140);
    const lang = { ...b, parameter: { ...b.parameter, laenge: 32 } };
    assert.equal(preis(lang).netto, 32 * 140);
    const pos = { id: 'p', ...lvPositionAusBlatt(lang, []) };
    assert.deepEqual([pos.unit, pos.quantity, pos.unit_price], ['m', 32, 140]);
    assert.equal(preis({ ...lang, lv_id: 'p' }, [pos]).netto, 32 * 140); // linked: not counted twice
  });
});

describe('linked fence with a gate, dimensions changed afterwards (finding BIB-2)', () => {
  const b = blattAusVorlage(buero('zaun-stabgitter-120-tor', { parameter: { hoehe: 1.0 }, ep_netto: 140 }), { id: 'a' });
  const pos = { id: 'p', ...lvPositionAusBlatt(b, []) };
  const mit = (/** @type {any} */ parameter, /** @type {any} */ blatt = b) => ({ ...blatt, lv_id: 'p', parameter: { ...blatt.parameter, ...parameter } });
  it('the gate is not added to a position that contains it, and the sheet says that the dimensions changed', () => {
    for (const p of [{ hoehe: 1.2 }, { feldbreite: 2 }, { tor_breite: 3 }]) {
      assert.deepEqual([preis(mit(p), [pos]).netto, preis(mit(p), [pos]).quelle], [2800, 'lv'], JSON.stringify(p));
      assert.match(String(vorlagenHinweis(mit(p), [pos])), /LV-Position gilt noch/);
    }
    assert.equal(vorlagenHinweis(mit({}), [pos]), null);
    assert.match(String(vorlagenHinweis({ ...mit({ hoehe: 1.2 }), lv_id: null }, [pos])), /Einheitspreisen/);
  });
  it('the warning goes once text or price of the position are corrected, the gate stays part of the position', () => {
    const blatt = mit({ hoehe: 1.2 });
    for (const neu of [{ short_text: 'Doppelstabmattenzaun H 1,20 m mit Einfahrtstor', unit_price: 150 }, { unit_price: 150 }]) {
      assert.equal(vorlagenHinweis(blatt, [{ ...pos, ...neu }]), null);
      assert.equal(preis(blatt, [{ ...pos, ...neu }]).netto, 20 * 150);
    }
  });
  it('a position from before the marker is recognised by its text', () => {
    const { nebenposten_enthalten: _weg, ...alt } = pos;
    assert.equal(preis(mit({ hoehe: 1.2 }), [alt]).netto, 2800);
  });
  it('the gate stays on the sheet when the position is the fence only: made after the change, or another item picked by hand', () => {
    const geaendert = { ...b, parameter: { ...b.parameter, hoehe: 1.2 } };
    const nurZaun = { id: 'p', ...lvPositionAusBlatt(geaendert, []) };
    assert.ok(Math.abs(preis({ ...geaendert, lv_id: 'p' }, [nurZaun]).netto - preis(geaendert).netto) < 0.02);
    const fremd = { id: 'p', short_text: 'Zaun', unit: 'm', quantity: 16.5, unit_price: 90 };
    assert.ok(preis(mit({}), [fremd]).posten.some((x) => !x.haupt));
    assert.equal(vorlagenHinweis(mit({ hoehe: 1.2 }), [fremd]), null);
  });
  it('a gate added to a sheet whose template had none is counted', () => {
    const ohne = blattAusVorlage(buero('zaun-stabgitter-120', { parameter: { hoehe: 1.0 }, ep_netto: 90 }), { id: 'a' });
    const q = { id: 'p', ...lvPositionAusBlatt(ohne, []) };
    assert.ok(preis(mit({ tor_breite: 1 }, ohne), [q]).posten.some((x) => !x.haupt));
  });
});

describe('object → LV position', () => {
  it('the linked sheet costs what it cost before, for every kind', () => {
    for (const v of GRUNDBESTAND) {
      const b = blattAusVorlage(v, { id: 'a' });
      const pos = { id: 'p', ...lvPositionAusBlatt(b, []) };
      assert.ok(Math.abs(preis({ ...b, lv_id: 'p' }, [pos]).netto - preis(b).netto) < 0.02, v.schluessel);
      assert.equal(pos.din276, v.lv.din276, v.schluessel);
      assert.equal(pos.preis_herkunft, 'annahme');
      assert.ok(pos.short_text && pos.long_text && pos.trade);
    }
  });
  it('the short text names the dimensions of the derived fence, also for rows stored with the text of the origin (finding BIB-1)', () => {
    const text = (/** @type {string} */ von, /** @type {any} */ parameter) => lvPositionAusBlatt(blattAusVorlage(buero(von, { parameter, ep_netto: 140 }), { id: 'a' }), []).short_text;
    assert.equal(text('zaun-stabgitter-120-tor', { hoehe: 1.0 }), 'Doppelstabmattenzaun H 1,00 m mit Einfahrtstor');
    assert.equal(text('zaun-stabgitter-120-tor', { hoehe: 1.0, torBreite: 0 }), 'Doppelstabmattenzaun H 1,00 m');
    assert.equal(text('zaun-stabgitter-120', { hoehe: 1.4, torBreite: 1 }), 'Doppelstabmattenzaun H 1,40 m mit Tor');
    assert.equal(text('carport-doppel', { breite: 5.6 }), 'Doppelcarport Holz, Flachdach');
    const rec = neueBueroVorlage(basis('zaun-stabgitter-120-tor'), { parameter: { hoehe: 1.0 } });
    const alt = { id: 'x', ...rec, lv: { ...rec.lv, kurztext: 'Doppelstabmattenzaun H 1,20 m mit Einfahrtstor' } };
    assert.equal(objektVorlagen([alt]).vorlagen.find((v) => v.id === 'x')?.lv.kurztext, 'Doppelstabmattenzaun H 1,00 m mit Einfahrtstor');
  });
  it('takes the next free number of section 90', () => {
    const b = neuesBlatt('carport', { id: 'a' });
    assert.equal(lvPositionAusBlatt(b, []).oz, '90.01');
    assert.equal(lvPositionAusBlatt(b, [{ oz: '90.09' }, { oz: '01.90' }, { oz: null }, { oz: '90.02' }]).oz, '90.10');
  });
});

describe('acceptance: project 2 by picking only', () => {
  // --- project 1 puts its results into the office library
  const objekt = buero('carport-doppel', { titel: 'Doppelcarport Büro', parameter: { breite: 5.6 }, ep_netto: 13900 });
  const aufbau_werte = [{ id: 'k', scope: 'buero', typ: 'ks-wdvs-42-cm@1', ep_m2: 205 }];
  const lv1 = [{ oz: '07.10', short_text: 'Doppelcarport Holz, Flachdach', unit: 'St', quantity: 1, unit_price: 15000 }];
  const spar = bausteinFuerBibliothek({ id: 's1', titel: 'Einzelcarport', aenderungen: [{ oz: '07.10', unit_price: 8200 }] }, lv1);
  const p1 = { name: 'Haus Eins', address: 'Musterweg 1', city: '12345 Musterstadt', client: 'Familie Muster' };
  const b1 = { festsetzung: 'Kniestock', plan_wert: '0,50 m', antrag_wert: '0,75 m' };
  const satz = { id: 't', ...neuerTextBaustein({ art: 'befreiung', titel: 'Kniestock', text: neutralisieren('Haus Eins braucht 0,75 m statt 0,50 m.', { projekt: p1, befreiung: b1 }) }) };

  it('wall build-up: LV with the office price, the same wall in the model', () => {
    const r = skizzeZuLv({ laenge: 10, breite: 8, geschosse: 2, aufbau_aussen: 'ks-wdvs-42-cm' }, { buerowerte: aufbau_werte });
    const wand = r.positionen.filter((p) => p.oz.startsWith('04.'));
    assert.ok(Math.abs(wand.reduce((a, p) => a + p.unit_price, 0) - 205) < 0.001);
    const m = aufbautenPatch(r.skizze.aufbauten, null);
    assert.equal(m.aufbauten_layer?.aufbauten[/** @type {string} */ (m.envComposite)].basiert_auf, 'ks-wdvs-42-cm@1');
  });
  it('object into the LV, then the savings block of project 1 finds it by its text', () => {
    const lv2 = [{ id: 'p', ...lvPositionAusBlatt(blattAusVorlage(objekt, { id: 'b' }), []) }];
    assert.deepEqual([lv2[0].short_text, lv2[0].unit_price, lv2[0].preis_herkunft], ['Doppelcarport Holz, Flachdach', 13900, 'buero']);
    const u = bausteinAusBibliothek(spar.eintrag, lv2);
    assert.deepEqual(u.offen, []);
    assert.deepEqual(u.baustein.aenderungen, [{ position_id: 'p', oz: '90.01', unit_price: 8200 }]); // named by id since 23.12.2026
  });
  it('text block: nothing of project 1 left, the values of project 2 in print', () => {
    const t = /** @type {any} */ (textBausteine([satz], 'befreiung').find((x) => x.herkunft === 'buero')).text;
    assert.ok(!/Eins|0,75|0,50/.test(t));
    const h = befreiungsantragHtml({ projekt: { name: 'Haus Zwei', befreiungen: [{ festsetzung: 'Kniestock', plan_wert: '0,30 m', antrag_wert: '0,60 m', begruendung: [t] }] } });
    assert.ok(h.includes('Haus Zwei braucht 0,60 m statt 0,30 m.'));
  });
});
