// Object library: base stock, office overlay, fingerprint, derivation, sheet (12.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRUNDBESTAND, objektVorlagen, fingerabdruck, neueBueroVorlage, vorlageSpeichern, vorlageAlsBlatt, vorlageSvg } from '@core/lib/bauteil/objektVorlagen.js';

test('base stock: unique keys and fingerprints, every template draws a sheet', () => {
  assert.equal(new Set(GRUNDBESTAND.map((v) => v.schluessel)).size, GRUNDBESTAND.length);
  assert.equal(new Set(GRUNDBESTAND.map(fingerabdruck)).size, GRUNDBESTAND.length);
  for (const v of GRUNDBESTAND) assert.match(vorlageSvg(v), /^<svg/, v.schluessel);
});

test('office templates: added, never cover a base key, no second copy of the same object', () => {
  const carport = GRUNDBESTAND.find((v) => v.schluessel === 'carport-einzel');
  const neu = neueBueroVorlage(carport, { titel: 'Carport 3,50 m', parameter: { breite: 3.5 }, ep_netto: 9000 });
  assert.equal(neu.basiert_auf, 'carport-einzel@1');
  assert.equal(neu.lv.ep_netto, 9000);
  assert.equal(neueBueroVorlage(carport, { parameter: { breite: 3.5 } }).schluessel, neu.schluessel); // same derivation, same key
  const { vorlagen, verworfen } = objektVorlagen([
    neu,
    { ...neu, schluessel: 'carport-kopie' },                    // same dimensions → same object
    { ...neu, schluessel: 'carport-einzel' },                   // covers a base key
    { schluessel: 'kaputt', art: 'rakete', parameter: {} },     // unknown art
  ]);
  assert.equal(vorlagen.filter((v) => v.herkunft === 'buero').length, 1);
  assert.deepEqual(verworfen.map((v) => v.grund), ['gleiches Objekt schon vorhanden', 'Schlüssel schon vergeben', 'unvollständig']);
});

test('a template becomes the sheet of a savings building block', () => {
  const zaun = GRUNDBESTAND.find((v) => v.schluessel === 'zaun-stabgitter-120-tor');
  const b = vorlageAlsBlatt(zaun);
  assert.equal(b.art, 'zaun');
  assert.equal(b.torBreite, 3.5);
  assert.equal(b.vorlage, 'zaun-stabgitter-120-tor@1');
});

test('an own price for a base object in standard size is usable, a second one changes the record (finding BIB-8)', () => {
  const carport = /** @type {any} */ (GRUNDBESTAND.find((v) => v.schluessel === 'carport-doppel'));
  const eigen = vorlageSpeichern([], neueBueroVorlage(carport, { ep_netto: 16500 }));
  assert.equal(eigen.id, null);
  const zeilen = [{ id: 'a', ...eigen.rec }];
  const { vorlagen, verworfen } = objektVorlagen(zeilen);
  assert.deepEqual([vorlagen.filter((v) => v.herkunft === 'buero').map((v) => v.lv.ep_netto), verworfen], [[16500], []]);
  // again with another price, derived from the base or from the office template: the same record, key and origin stay
  for (const von of [carport, vorlagen.find((v) => v.id === 'a')]) {
    const r = vorlageSpeichern(zeilen, neueBueroVorlage(/** @type {any} */ (von), { ep_netto: 17000 }));
    assert.deepEqual([r.id, r.rec.schluessel, r.rec.basiert_auf, r.rec.lv.ep_netto], ['a', eigen.rec.schluessel, 'carport-doppel@1', 17000]);
  }
  // nothing changed: refused before it is stored, not hidden afterwards
  assert.throws(() => vorlageSpeichern([], neueBueroVorlage(carport, { titel: 'Anders' })), /schon im Grundbestand/);
  // duplicates stored by older versions are reported with their id, so they can be deleted
  assert.deepEqual(objektVorlagen([...zeilen, { ...zeilen[0], id: 'b', schluessel: 'carport-doppel-alt001' }]).verworfen,
    [{ schluessel: 'carport-doppel-alt001', grund: 'gleiches Objekt schon vorhanden', id: 'b' }]);
});

test('overwriting an office template: the caller learns title and price, an unchanged title stays the own one (finding BIB-8)', () => {
  const carport = /** @type {any} */ (GRUNDBESTAND.find((v) => v.schluessel === 'carport-doppel'));
  const neu = vorlageSpeichern([], neueBueroVorlage(carport, { titel: 'Carport Anbieter 1', ep_netto: 16500 }));
  assert.equal(neu.vorhanden, null);
  const zeilen = [{ id: 'a', ...neu.rec }];
  const nurPreis = vorlageSpeichern(zeilen, neueBueroVorlage(carport, { ep_netto: 17000 }));
  assert.deepEqual([nurPreis.vorhanden, nurPreis.rec.titel], [{ titel: 'Carport Anbieter 1', ep_netto: 16500 }, 'Carport Anbieter 1']);
  const beides = vorlageSpeichern(zeilen, neueBueroVorlage(carport, { titel: 'Carport Anbieter 2', ep_netto: 17000 }));
  assert.deepEqual([beides.vorhanden?.titel, beides.rec.titel], ['Carport Anbieter 1', 'Carport Anbieter 2']);
});

test('a gate width of 0 is a fence without a gate: the unchanged base fence is refused (finding BIB-8)', () => {
  const zaun = /** @type {any} */ (GRUNDBESTAND.find((v) => v.schluessel === 'zaun-stabgitter-120'));
  const maske = (/** @type {number} */ ep_netto) => neueBueroVorlage(zaun, { parameter: { laenge: 20, hoehe: 1.2, torBreite: 0 }, ep_netto });
  assert.throws(() => vorlageSpeichern([], maske(85)), /schon im Grundbestand/);
  assert.equal(vorlageSpeichern([], maske(92)).id, null);
  assert.notEqual(fingerabdruck({ art: 'zaun', parameter: { ...zaun.parameter, torBreite: 1 } }), fingerabdruck(zaun));
});
