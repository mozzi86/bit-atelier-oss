// aufbauLv.test.js — library build-ups in sketch → quantities → LV (@ava/lib/aufbauLv.js, PLAN-10X "Bürobibliothek" item 2): layers
// become positions, concrete joins the concrete positions, an unknown build-up is refused with the types that fit.

import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ladeKatalog, ergaenzeBueroTypen, katalogTyp } from '@core/lib/bauteil/katalog/index.js';
import { setzeProjektAufbauten } from '@core/lib/bauteil/aufbauten.js';
import { kennwertFuer, kennwertDatensatz, hatBetonkern, hatPreisschichten, rohbauPreise, rohbauDatensatz, wertLesen, epLesen } from '@core/lib/bauteil/aufbauKennwerte.js';
import { createBuildingModel } from '@core/lib/buildingModel';
import { aufbauTypen, aufbauLesen, aufbauMengen, aufbautenPatch } from '@ava/lib/aufbauLv';
import { skizzeZuLv } from '@ava/lib/skizzeZuLv';

const HAUS = { laenge: 12, breite: 9, geschosse: 2, geschosshoehe: 2.75, innenwaende_m: 15 };
const nahe = (/** @type {number} */ ist, /** @type {number} */ soll, tol = 0.02) => assert.ok(Math.abs(ist - soll) <= tol, `${ist} statt ${soll}`);
const titel = (/** @type {any} */ r) => r.positionen.map((/** @type {any} */ p) => p.title).join('|');

before(async () => { assert.equal(await ladeKatalog(), true); });

describe('library types per element', () => {
  it('offers walls by side and tells roofs from storey slabs, never a blank', () => {
    const k = (/** @type {any} */ a) => aufbauTypen(a).map((t) => t.schluessel);
    assert.ok(k('aussen').includes('ks-wdvs-42-cm'));
    assert.ok(!k('innen').includes('ks-wdvs-42-cm'));
    assert.ok(!k('aussen').includes('ks-11-5-cm-beidseitig-gipsputz'));
    assert.ok(![...k('aussen'), ...k('innen')].some((x) => x.startsWith('gk-')));
    assert.ok(k('aussen').includes('holzrahmenbau-24-5-cm'));
    assert.deepEqual(k('dach'), ['flachdach-kaltdach-49-5-cm', 'flachdach-warmdach-48-cm']);
    assert.ok(k('decke').includes('rohdecke-stb-20-cm') && !k('decke').includes('rohling-decke'));
  });
  it('refuses an invented build-up and names the ones that fit', () => {
    assert.throws(() => aufbauLesen('meine-wand-99', 'aussen'), /meine-wand-99.*nicht in der Bibliothek.*ks-wdvs-42-cm/);
    assert.throws(() => aufbauLesen('ks-wdvs-42-cm', 'dach'), /für Dach.*flachdach-warmdach-48-cm/);
    assert.throws(() => aufbauLesen('rohling-wand', 'aussen'), /nicht in der Bibliothek/);
  });
  it('an office type comes first and works like a base type', () => {
    const vorlage = /** @type {any} */ (katalogTyp('ks-wdvs-42-cm'));
    ergaenzeBueroTypen([{ ...vorlage, schluessel: 'buero-test-wand', kurzname: 'Bürowand' }]);
    try {
      assert.equal(aufbauTypen('aussen')[0].schluessel, 'buero-test-wand');
      assert.match(titel(skizzeZuLv({ ...HAUS, aufbau_aussen: 'buero-test-wand' })), /Kalksandstein d=24 cm, Außenwand/);
    } finally { ergaenzeBueroTypen([]); }
  });
});

describe('layers become positions', () => {
  it('KS + external insulation: four layers, cost groups core / outside / inside', () => {
    const r = aufbauMengen(aufbauLesen('ks-wdvs-42-cm', 'aussen'), 'aussen', 100);
    assert.deepEqual(r.positionen.map((p) => p.din276), ['335', '335', '331', '336']);
    assert.ok(r.positionen.every((p) => p.quantity === 100 && p.unit === 'm²' && p.unit_price > 0));
    nahe(r.positionen[2].unit_price, 45 + 210 * 0.24);
    assert.equal(r.beton_m3, 0);
  });
  it('double boarding is one position per side with twice the area, the stud frame its own', () => {
    const r = aufbauMengen(aufbauLesen('gk-2-lagen-10-cm', 'innen'), 'innen', 50);
    const platten = r.positionen.filter((p) => /GKB/.test(p.title)).reduce((a, p) => a + p.quantity, 0);
    assert.equal(platten, 200);
    assert.ok(r.positionen.some((p) => p.title === 'Ständerwerk CW50 a=62,5 cm, tragende Innenwand'));
  });
  it('air costs nothing; a class without a rate is named, not guessed', () => {
    const a = aufbauLesen('ks-verblender-40-cm', 'aussen');
    assert.ok(!aufbauMengen(a, 'aussen', 10).positionen.some((p) => /Luft/i.test(p.title)));
    const fremd = { ...a, schichten: [{ baustoff: 'x', name: 'Unbekannt', klasse: 'sonstiges', dicke_m: 0.1, kern: true }] };
    const r = aufbauMengen(fremd, 'aussen', 10);
    assert.deepEqual(r.ohnePreis, ['Unbekannt']);
    assert.equal(r.positionen[0].unit_price, 0);
  });
  it('own rates replace the assumed ones', () => {
    const r = aufbauMengen(aufbauLesen('ks-wdvs-42-cm', 'aussen'), 'aussen', 1, { schichtpreise: { mauerwerk: { m2: 100, m3: 0, gewerk: 'Rohbau' } } });
    assert.equal(r.positionen[2].unit_price, 100);
  });
});

describe('build-ups in the chain', () => {
  const ohne = skizzeZuLv(HAUS);
  it('replaces only the chosen element', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_aussen: 'ks-wdvs-42-cm' });
    assert.doesNotMatch(titel(r), /Mauerwerk Außenwand/);
    assert.match(titel(r), /Mauerwerk tragende Innenwand/);
    assert.equal(r.mengen.beton_m3, ohne.mengen.beton_m3);
    const ks = r.positionen.find((p) => /Kalksandstein/.test(p.title));
    assert.equal(ks?.quantity, r.mengen.wandflaeche_aussen_netto_m2);
    nahe(r.mengen.mauerwerk_m2, r.mengen.wandflaeche_m2);
  });
  it('a concrete basement wall goes into concrete, formwork and reinforcement', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_aussen: 'stb-kellerwand-wd-38-cm' });
    nahe(r.mengen.beton_waende_m3, r.mengen.wandflaeche_aussen_netto_m2 * 0.24);
    nahe(r.mengen.schalung_m2, ohne.mengen.schalung_m2 + 2 * r.mengen.wandflaeche_aussen_netto_m2);
    nahe(r.mengen.bewehrung_kg, r.mengen.beton_m3 * 100, 1);
  });
  it('roof and storey slab: the 20 cm concrete stays the same amount, the roof adds its layers once', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_decke: 'rohdecke-stb-20-cm', aufbau_dach: 'flachdach-warmdach-48-cm' });
    nahe(r.mengen.beton_decken_m3, ohne.mengen.beton_decken_m3);
    const eps = r.positionen.find((p) => /EPS/i.test(p.title));
    nahe(eps?.quantity ?? 0, ohne.mengen.beton_decken_m3 / 0.2 / 2, 0.1);
  });
  it('a timber floor takes its concrete and formwork out', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_decke: 'holzrahmen-abgehangt-35-5-cm' });
    nahe(r.mengen.beton_decken_m3, ohne.mengen.beton_decken_m3 / 2);
    nahe(r.mengen.schalung_m2, ohne.mengen.schalung_m2 / 2);
  });
  it('every position number is unique', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_aussen: 'hlz-kerndammung-50-5-cm', aufbau_innen: 'ks-17-5-cm-beidseitig-gipsputz', aufbau_decke: 'holzrahmen-abgehangt-35-5-cm', aufbau_dach: 'flachdach-kaltdach-49-5-cm' });
    assert.equal(new Set(r.positionen.map((p) => p.oz)).size, r.positionen.length);
    assert.ok(r.positionen.every((p) => p.unit_price > 0), titel(r));
  });
});

const huellAufbauPatch = (/** @type {string} */ ref, /** @type {any} */ layer) => aufbautenPatch({ aussen: aufbauLesen(ref, 'aussen') }, layer);

describe('the chosen types in the BimModel', () => {
  it('all types become project build-ups, the slab gives the hull slabs their structural thickness', () => {
    const r = skizzeZuLv({ ...HAUS, aufbau_aussen: 'ks-wdvs-42-cm', aufbau_innen: 'ks-17-5-cm-beidseitig-gipsputz', aufbau_decke: 'rohdecke-stb-20-cm', aufbau_dach: 'flachdach-warmdach-48-cm' });
    const p = aufbautenPatch(r.skizze.aufbauten, null);
    assert.deepEqual(Object.values(p.aufbauten_layer?.aufbauten || {}).map((a) => a.basiert_auf), ['ks-wdvs-42-cm@1', 'ks-17-5-cm-beidseitig-gipsputz@1', 'rohdecke-stb-20-cm@1', 'flachdach-warmdach-48-cm@1']);
    assert.equal(p.envComposite, 'p-1');
    assert.equal(p.huelle_decke_dicke_m, 0.2);
    assert.deepEqual(aufbautenPatch(r.skizze.aufbauten, p.aufbauten_layer), { envComposite: 'p-1', huelle_decke_dicke_m: 0.2 });
    assert.deepEqual(aufbautenPatch({}, null), {});
  });
  it('a slab type without a load-bearing layer gives no thickness, foil and impact sound insulation are floor covering (finding BIB-6)', () => {
    const a = aufbauLesen('holzrahmen-abgehangt-35-5-cm', 'decke');
    const p = aufbautenPatch({ decke: a }, null);
    assert.equal('huelle_decke_dicke_m' in p, false);
    assert.equal(Object.keys(p.aufbauten_layer?.aufbauten || {}).length, 1);
    const kg = aufbauMengen(a, 'decke', 100).positionen.map((x) => [x.din276, x.title.split(' d=')[0].split(',')[0]]);
    assert.deepEqual(kg.filter(([k]) => k === '353').length, 3, JSON.stringify(kg)); // screed, foil, impact sound insulation
    assert.ok(kg.some(([k, n]) => k === '353' && /Trittschall/.test(n)) && kg.some(([k, n]) => k === '351' && /OSB/.test(n)), JSON.stringify(kg));
  });
  it('parquet on top is floor covering, not the core of an office slab type without a load-bearing layer (finding BIB-6)', () => {
    const holzdecke = /** @type {any} */ (katalogTyp('holzrahmen-abgehangt-35-5-cm'));
    const s = (/** @type {string} */ baustoff, /** @type {number} */ dicke_m) => ({ baustoff, dicke_m, rolle: null });
    const [parkett, estrich, tsd, gkb] = [s('parkett-350', 0.015), s('estrich-330', 0.05), s('trittschalldammung-210', 0.03), s('ausbauplatte-gkb-355', 0.0125)];
    const typ = (/** @type {string} */ schluessel, /** @type {any[]} */ schichten) => ({ ...holzdecke, schluessel, kurzname: schluessel, schichten });
    ergaenzeBueroTypen([
      typ('buero-holz', [parkett, ...holzdecke.schichten]),
      typ('buero-beschwert', [s('osb-platte-350', 0.02), tsd, s('beton-unbewehrt-330', 0.05), s('osb-platte-350', 0.02), s('bauholz-520', 0.24), gkb]),
      typ('buero-verbund', [parkett, estrich, tsd, s('beton-unbewehrt-330', 0.1), s('brettschichtholz-620', 0.16), gkb]),
      typ('buero-beton', [parkett, estrich, tsd, s('stahlbeton-670', 0.2), gkb]),
      typ('buero-direkt', [parkett, s('osb-platte-350', 0.018), s('bauholz-520', 0.2), gkb]),
    ]);
    try {
      const kern = (/** @type {string} */ ref) => aufbauLesen(ref, 'decke').schichten.flatMap((x) => (x.kern ? [x.baustoff] : []));
      assert.deepEqual(kern('buero-holz'), ['osb-platte-350', 'luftschicht-horizontal-205', 'mineralwolle-1-615', 'bauholz-520']);
      assert.deepEqual(kern('buero-verbund'), ['beton-unbewehrt-330', 'brettschichtholz-620']);
      assert.deepEqual(kern('buero-beschwert'), ['beton-unbewehrt-330', 'osb-platte-350', 'bauholz-520']);
      for (const ref of ['buero-verbund', 'buero-beschwert']) {
        const pos = aufbauMengen(aufbauLesen(ref, 'decke'), 'decke', 100).positionen;
        assert.deepEqual(pos.filter(x => /bauholz|brettschichtholz/i.test(x.title)).map(x => x.din276), ['351']);
      }
      assert.deepEqual(kern('buero-beton'), ['stahlbeton-670']);
      assert.deepEqual(kern('buero-direkt'), ['osb-platte-350', 'bauholz-520']);
      const kg = aufbauMengen(aufbauLesen('buero-beton', 'decke'), 'decke', 100).positionen.map((p) => p.din276);
      assert.deepEqual(kg, ['353', '353', '353', '354']);
    } finally { ergaenzeBueroTypen([]); }
  });
  const bestand = { v: 1, aufbauten: { 'p-1': { name: 'Eigen', skins: [{ name: 'X', material: '', thickness: 200 }] } } };
  it('adds a project copy beside the existing ones and the hull takes its thickness', () => {
    const p = huellAufbauPatch('ks-wdvs-42-cm', bestand);
    assert.equal(p.envComposite, 'p-2');
    assert.deepEqual(p.aufbauten_layer?.aufbauten['p-1'], bestand.aufbauten['p-1']);
    assert.equal(p.aufbauten_layer?.aufbauten['p-2'].basiert_auf, 'ks-wdvs-42-cm@1');
    assert.deepEqual(Object.keys(bestand.aufbauten), ['p-1']); // input untouched
    setzeProjektAufbauten(p.aufbauten_layer);
    try {
      const m = createBuildingModel({ footprintM: [{ x: 0, z: 0 }, { x: 12, z: 0 }, { x: 12, z: 9 }, { x: 0, z: 9 }], storeys: 1, wallComposite: p.envComposite });
      nahe(m.walls[0].thickness, 0.42, 1e-9);
    } finally { setzeProjektAufbauten(null); }
  });
  it('uses an unchanged copy again, an edited one stays the user\'s', () => {
    const p = huellAufbauPatch('ks-wdvs-42-cm', null);
    assert.deepEqual(huellAufbauPatch('ks-wdvs-42-cm', p.aufbauten_layer), { envComposite: 'p-1' });
    const geaendert = structuredClone(p.aufbauten_layer);
    /** @type {any} */ (geaendert).aufbauten['p-1'].skins[1].thickness = 200;
    assert.equal(huellAufbauPatch('ks-wdvs-42-cm', geaendert).envComposite, 'p-2');
  });
});

describe('office rates per type', () => {
  const wert = (/** @type {any} */ o) => [{ id: 'k1', scope: 'buero', ...o }];
  const summe = (/** @type {any[]} */ ps) => ps.reduce((a, p) => a + p.quantity * p.unit_price, 0);
  it('the layers add up to the office price to the cent, trades stay apart', () => {
    for (const ref of ['ks-wdvs-42-cm', 'hlz-kerndammung-50-5-cm', 'gk-3-lagen-15-cm', 'holzrahmenbau-24-5-cm']) {
      const a = aufbauLesen(ref, 'aussen');
      const ohne = aufbauMengen(a, 'aussen', 100);
      for (const ep of [211.37, 87.5]) {
        const r = aufbauMengen(a, 'aussen', 100, { ep_m2: ep });
        nahe(summe(r.positionen), ep * 100, 0.001);
        assert.equal(r.positionen.length, ohne.positionen.length);
        assert.ok(r.positionen.every((p) => p.unit_price > 0 && p.preis_herkunft === 'buero'));
      }
    }
  });
  it('the chain takes them by type and version and says so; other types keep the assumption', () => {
    const e = { ...HAUS, aufbau_aussen: 'ks-wdvs-42-cm' };
    const r = skizzeZuLv(e, { buerowerte: wert({ typ: 'ks-wdvs-42-cm@1', ep_m2: 200 }) });
    nahe(summe(r.positionen.filter((p) => p.oz.startsWith('04.'))), r.mengen.wandflaeche_aussen_netto_m2 * 200, 0.01);
    assert.ok(r.mengen.annahmen.includes('Außenwand: Aufbau KS + WDVS 42 cm (Bürowert 200 €/m²)'));
    assert.ok(!r.mengen.annahmen.includes('Schichtpreise je Materialklasse'));
    assert.deepEqual(skizzeZuLv(e, { buerowerte: wert({ typ: 'ks-wdvs-42-cm@2', ep_m2: 200 }) }), skizzeZuLv(e));
    assert.deepEqual(skizzeZuLv(HAUS, { buerowerte: wert({ typ: 'ks-wdvs-42-cm@1', ep_m2: 200 }) }), skizzeZuLv(HAUS));
  });
  it('a reinforcement rate counts only for the concrete of that element', () => {
    const e = { ...HAUS, aufbau_decke: 'rohdecke-stb-20-cm' };
    const ohne = skizzeZuLv(e); const r = skizzeZuLv(e, { buerowerte: wert({ typ: 'rohdecke-stb-20-cm@1', bewehrung_kg_m3: 130 }) });
    nahe(r.mengen.bewehrung_kg - ohne.mengen.bewehrung_kg, 108 * 0.2 * 30, 0.02);
    assert.equal(r.mengen.beton_m3, ohne.mengen.beton_m3);
  });
  it('form texts: decimal comma, empty = no own rate, nonsense refused', () => {
    assert.deepEqual(kennwertDatensatz('x@1', { ep_m2: '1.234,50', bewehrung_kg_m3: '' }), { scope: 'buero', typ: 'x@1', ep_m2: 1234.5, bewehrung_kg_m3: null });
    for (const v of ['abc', '-5', '0', '99999']) assert.throws(() => kennwertDatensatz('x@1', { ep_m2: v, bewehrung_kg_m3: '' }), /€\/m²/);
    assert.equal(kennwertFuer(wert({ typ: 'x@1', ep_m2: null, bewehrung_kg_m3: null }), 'x@1'), null);
    assert.equal(kennwertFuer(null, 'x@1'), null);
  });
  it('a dot before three digits is a thousands separator in every price field (finding BIB-9)', () => {
    assert.equal(kennwertDatensatz('x@1', { ep_m2: '1.250', bewehrung_kg_m3: '' }).ep_m2, 1250);
    assert.equal(rohbauDatensatz({ beton_m3: '1.100', schalung_m2: '45.5', bewehrung_kg: '2.5' }).beton_m3, 1100);
    for (const [t, n] of /** @type {Array<[string, number]>} */ ([['2.5', 2.5], ['205', 205], ['1.234,50', 1234.5], ['0.125', 0.125], ['1.234.567', 1234567], ['12.5', 12.5]])) assert.equal(wertLesen(t), n, t);
    assert.deepEqual(['16.500', '16.500,00', '85,5'].map(epLesen), [16500, 16500, 85.5]);
    for (const t of ['', 'abc', '0', '-3', '1.2.3']) assert.throws(() => epLesen(t), /EP netto/, t);
  });
  it('asks only for the rates a type can use', () => {
    const f = (/** @type {string} */ k) => [hatPreisschichten(katalogTyp(k)), hatBetonkern(katalogTyp(k))];
    assert.deepEqual(f('ks-wdvs-42-cm'), [true, false]);
    assert.deepEqual(f('rohdecke-stb-20-cm'), [false, true]);
    assert.deepEqual(f('flachdach-warmdach-48-cm'), [true, true]);
  });
});

describe('office prices for concrete, formwork and reinforcement steel', () => {
  const zeile = { id: 'r1', scope: 'buero', typ: 'rohbau', beton_m3: 260, schalung_m2: null, bewehrung_kg: 1.95 };
  it('replace the assumed price at every position concerned, with or without a library build-up', () => {
    for (const e of [HAUS, { ...HAUS, bauart: 'beton' }, { ...HAUS, aufbau_aussen: 'stb-kellerwand-wd-38-cm', aufbau_dach: 'flachdach-warmdach-48-cm' }]) {
      const ohne = skizzeZuLv(e); const r = skizzeZuLv(e, { buerowerte: [zeile] });
      assert.deepEqual(r.positionen.map((p) => [p.oz, p.quantity]), ohne.positionen.map((p) => [p.oz, p.quantity]));
      r.positionen.forEach((p, i) => {
        const soll = p.title.startsWith('Stahlbeton') ? 260 : p.title.startsWith('Betonstahl') ? 1.95 : ohne.positionen[i].unit_price;
        assert.equal(p.unit_price, soll, p.title);
        assert.equal(p.preis_herkunft, /^(Stahlbeton|Betonstahl)/.test(p.title) ? 'buero' : 'annahme', p.title);
      });
      assert.equal(r.mengen.annahmen.at(-1), 'Bürowert Beton 260 €/m³, Betonstahl 1,95 €/kg');
    }
  });
  it('without a record nothing changes; a price of the call beats the office price', () => {
    assert.deepEqual(skizzeZuLv(HAUS, { buerowerte: [] }), skizzeZuLv(HAUS));
    const r = skizzeZuLv(HAUS, { buerowerte: [zeile], preise: { beton_m3: 300 } });
    const beton = r.positionen.find((p) => p.title.startsWith('Stahlbeton'));
    assert.deepEqual([beton?.unit_price, beton?.preis_herkunft], [300, 'annahme']);
  });
  it('reads and writes the record', () => {
    assert.deepEqual(rohbauPreise([zeile]), { beton_m3: 260, bewehrung_kg: 1.95 });
    assert.deepEqual(rohbauPreise(null), {});
    assert.deepEqual(rohbauDatensatz({ beton_m3: '260', schalung_m2: '', bewehrung_kg: '1,95' }), { scope: 'buero', typ: 'rohbau', beton_m3: 260, schalung_m2: null, bewehrung_kg: 1.95 });
    assert.throws(() => rohbauDatensatz({ beton_m3: '', schalung_m2: '', bewehrung_kg: '195' }), /Betonstahl/);
  });
});
