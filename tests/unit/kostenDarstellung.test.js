// kostenDarstellung.test.js — how an amount looks on an element under the cost lens (@core/lib/plan/kostenDarstellung.js):
// class limits on the 1-2-5 series, the class of an amount, the colours of the three scales, the grey of elements without an amount,
// and the legend rows.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ansichtLayerNormalisieren, ausschnittNormalisieren } from '@core/lib/plan/ansichtszustand.js';
import { KOSTEN_SKALEN, KOSTEN_OHNE, STANDARD_KOSTEN_SKALA, kostenSkala, kostenGrenzen, kostenStufe, stufenFarben, kostenGruppe, kostenFarbe, kostenLegende, KOSTEN_BRILLE, KOSTEN_ZAHLEN, kostenText, kostenTeile }
  from '@core/lib/plan/kostenDarstellung';

// the amounts of the hand-computed house of kostenJeBauteil.test.js, euros gross
const HAUS = [23800, 14280, 8568, 5950, 3213, 1071, 952, 952, 952, 714];

describe('kostenGrenzen', () => {
  it('gives round limits below the largest amount, four at most', () => {
    assert.deepEqual(kostenGrenzen(HAUS), [2000, 5000, 10000, 20000]);
    assert.deepEqual(kostenGrenzen([1200000, 300, 45000]), [100000, 200000, 500000, 1000000]);
  });

  it('leaves out limits at or below the smallest amount — no empty classes at the cheap end', () => {
    assert.deepEqual(kostenGrenzen([15000, 23800]), [20000]);
    assert.deepEqual(kostenGrenzen([6000, 9000]), []); // 5 000 is below both: one class
  });

  it('equal amounts, one amount, nothing: no limit', () => {
    assert.deepEqual(kostenGrenzen([500, 500]), []);
    assert.deepEqual(kostenGrenzen([500]), []);
    assert.deepEqual(kostenGrenzen([]), []);
    assert.deepEqual(kostenGrenzen(/** @type {any} */ (null)), []);
    assert.deepEqual(kostenGrenzen([0, -5, NaN]), []);
  });

  it('a limit that equals the largest amount is not used (the top class is never empty)', () => {
    assert.deepEqual(kostenGrenzen([20000, 100]), [1000, 2000, 5000, 10000]);
  });

  it('works below one euro', () => {
    assert.deepEqual(kostenGrenzen([0.9, 0.04]), [0.05, 0.1, 0.2, 0.5]);
  });
});

describe('kostenStufe and stufenFarben', () => {
  const g = kostenGrenzen(HAUS);
  it('an amount on a limit belongs to the class above it', () => {
    assert.deepEqual(HAUS.map((b) => kostenStufe(b, g)), [4, 3, 2, 2, 1, 0, 0, 0, 0, 0]);
    assert.equal(kostenStufe(2000, g), 1);
    assert.equal(kostenStufe(1999.99, g), 0);
    assert.equal(kostenStufe(123, []), 0);
  });

  it('takes the colours of fewer classes evenly from the five', () => {
    const f = KOSTEN_SKALEN.gruen.stufen || [];
    assert.deepEqual(stufenFarben('gruen', 5), [...f]);
    assert.deepEqual(stufenFarben('gruen', 3), [f[0], f[2], f[4]]);
    assert.deepEqual(stufenFarben('gruen', 2), [f[0], f[4]]);
    assert.deepEqual(stufenFarben('gruen', 1), [f[2]]);
    assert.deepEqual(stufenFarben('kostengruppe', 5), []);
  });
});

describe('kostenFarbe', () => {
  const g = kostenGrenzen(HAUS);
  it('green scale: light for cheap, dark for expensive', () => {
    assert.deepEqual(kostenFarbe('gruen', { betrag: 714 }, g), { farbe: '#80c47d', deckkraft: 1, stufe: 0, gruppe: null });
    assert.deepEqual(kostenFarbe('gruen', { betrag: 23800 }, g), { farbe: '#0c4c21', deckkraft: 1, stufe: 4, gruppe: null });
  });

  it('traffic light: the same classes in other colours', () => {
    assert.equal(kostenFarbe('ampel', { betrag: 714 }, g).farbe, '#116d33');
    assert.equal(kostenFarbe('ampel', { betrag: 8568 }, g).farbe, '#e9c11c');
    assert.equal(kostenFarbe('ampel', { betrag: 23800 }, g).farbe, '#a81b1b');
  });

  it('cost group scale: the colour of the group of the largest share, whatever the amount', () => {
    assert.deepEqual(kostenFarbe('kostengruppe', { betrag: 714, kg: '344' }, g), { farbe: '#f2a600', deckkraft: 1, stufe: null, gruppe: '340' });
    assert.equal(kostenFarbe('kostengruppe', { betrag: 23800, kg: '331' }, g).gruppe, '330');
    assert.equal(kostenFarbe('kostengruppe', { betrag: 5, kg: null }, g).gruppe, 'sonst');
  });

  it('an element without an amount is grey and faded in every scale', () => {
    for (const s of ['gruen', 'ampel', 'kostengruppe']) {
      for (const e of [null, undefined, {}, { betrag: 0 }, { betrag: null, kg: '331' }]) {
        assert.deepEqual(kostenFarbe(s, e, g), { farbe: KOSTEN_OHNE.hex, deckkraft: KOSTEN_OHNE.deckkraft, stufe: null, gruppe: null });
      }
    }
  });

  it('an unknown scale falls back to the default', () => {
    assert.equal(kostenSkala('gibt-es-nicht').id, STANDARD_KOSTEN_SKALA);
    assert.equal(kostenFarbe(null, { betrag: 714 }, g).farbe, KOSTEN_SKALEN[STANDARD_KOSTEN_SKALA].stufen[0]);
  });
});

describe('kostenGruppe', () => {
  it('maps a cost group to the second-level group shown', () => {
    assert.equal(kostenGruppe('331'), '330');
    assert.equal(kostenGruppe('322'), '320');
    assert.equal(kostenGruppe('421'), '400');
    assert.equal(kostenGruppe('442'), '400');
    assert.equal(kostenGruppe('371'), 'sonst');
    assert.equal(kostenGruppe('541'), 'sonst');
    assert.equal(kostenGruppe(null), 'sonst');
    assert.equal(kostenGruppe('33'), 'sonst');
  });
});

describe('kostenLegende', () => {
  const g = kostenGrenzen(HAUS);
  const eintraege = HAUS.map((betrag, i) => ({ betrag, kg: i === 0 ? '331' : i < 3 ? '351' : '341' }));

  it('class rows from cheap to expensive with their limits, counts and sums', () => {
    const z = kostenLegende('gruen', eintraege, g);
    assert.deepEqual(z.map((r) => [r.schluessel, r.von, r.bis, r.anzahl, r.betrag]), [
      ['stufe-0', null, 2000, 5, 4641],
      ['stufe-1', 2000, 5000, 1, 3213],
      ['stufe-2', 5000, 10000, 2, 14518],
      ['stufe-3', 10000, 20000, 1, 14280],
      ['stufe-4', 20000, null, 1, 23800],
    ]);
    assert.deepEqual(z.map((r) => r.farbe), [...(KOSTEN_SKALEN.gruen.stufen || [])]);
    assert.equal(z.reduce((s, r) => s + r.betrag, 0), HAUS.reduce((s, b) => s + b, 0));
  });

  it('cost group rows only for groups that occur, in the order of the standard', () => {
    const z = kostenLegende('kostengruppe', eintraege, g);
    assert.deepEqual(z.map((r) => [r.schluessel, r.label, r.anzahl]), [['330', 'Außenwände', 1], ['340', 'Innenwände', 7], ['350', 'Decken', 2]]);
    assert.equal(z[0].farbe, '#00b894');
  });

  it('nothing to show: class scale gives its one row with no element, cost group scale no row', () => {
    assert.deepEqual(kostenLegende('gruen', [], []).map((r) => [r.schluessel, r.anzahl]), [['stufe-0', 0]]);
    assert.deepEqual(kostenLegende('kostengruppe', [], []), []);
  });
});

describe('kostenText, kostenTeile', () => {
  it('writes whole euros in German notation, number and sign apart', () => {
    assert.deepEqual(kostenTeile(23800), { zahl: '23.800', einheit: '€' });
    assert.deepEqual(kostenTeile(1234567.49), { zahl: '1.234.567', einheit: '€' });
    assert.equal(kostenText(952.4), '952\u00a0€');
    assert.equal(kostenText(411.6, { jeM2: true }), '412\u00a0€/m²');
  });

  it('shows a dash without an amount', () => {
    assert.equal(kostenText(null), '—');
    assert.equal(kostenText(NaN, { jeM2: true }), '—');
    assert.deepEqual(kostenTeile(undefined), { zahl: '—', einheit: '€' });
  });
});

describe('KOSTEN_BRILLE, KOSTEN_ZAHLEN', () => {
  it('the lens has an id of its own and the default number style exists', () => {
    assert.equal(KOSTEN_BRILLE.id, 'kosten');
    assert.ok(KOSTEN_ZAHLEN.stile[KOSTEN_ZAHLEN.standard]);
  });
});

describe('a saved view (Ausschnitt) and the cost lens — regression 23.12.2026: the lens was dropped on saving', () => {
  it('a 3D view keeps the cost lens through store and load', () => {
    const a = ausschnittNormalisieren({ id: 'a1', name: 'Kosten 3D', type: '3d', brille: KOSTEN_BRILLE.id });
    assert.equal(a.brille, 'kosten');
    // store → load: the record keeps the layer as JSON and normalises it again on reading
    const geladen = ansichtLayerNormalisieren(JSON.parse(JSON.stringify({ ausschnitte: [a] })));
    assert.equal(geladen.ausschnitte.length, 1);
    assert.equal(geladen.ausschnitte[0].brille, 'kosten');
    assert.equal(geladen.ausschnitte[0].type, '3d');
  });

  it('plan and section views have no cost lens: the id falls back to the input lens, as any unknown id does', () => {
    assert.equal(ausschnittNormalisieren({ id: 'a2', type: 'grundriss', brille: KOSTEN_BRILLE.id }).brille, 'eingabe');
    assert.equal(ausschnittNormalisieren({ id: 'a3', type: 'schnitt', brille: KOSTEN_BRILLE.id }).brille, 'eingabe');
    assert.equal(ausschnittNormalisieren({ id: 'a4', type: '3d', brille: 'gibt-es-nicht' }).brille, 'eingabe');
  });

  it('status lenses are stored as before, in every view', () => {
    assert.equal(ausschnittNormalisieren({ id: 'a5', type: '3d', brille: 'abbruch' }).brille, 'abbruch');
    assert.equal(ausschnittNormalisieren({ id: 'a6', type: 'grundriss', brille: 'bauantrag' }).brille, 'bauantrag');
  });
});
