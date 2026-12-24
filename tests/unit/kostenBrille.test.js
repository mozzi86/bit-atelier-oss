// kostenBrille.test.js — the cost lens' second step (@designer/lib/kostenBrille.js): amounts of the classified elements passed on to
// the mesh keys of the studio's scene (hull wall split by wall area, slabs by area, rule windows per wall edge), elements the studio
// does not draw, keys no mesh showed, and the area behind an amount ("per m²").

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { netzSchluessel, netzSchluesselAusAuswahl, kostenAufNetze, nichtGezeichnet } from '@designer/lib/kostenBrille';
import { kostenBild, kostenOptionen } from '@designer/lib/useKostenBrille.js';
import { abgleichStempel, modellGruppen, modellNeuerAlsLv } from '@core/lib/modellAbgleich';
import { createBuildingModel } from '@core/lib/buildingModel';

/** @param {string} id @param {number} betrag @param {string} kg @param {string} [oz] */
const bauteil = (id, betrag, kg, oz = '01') => ({ id, betrag, anteile: [{ position_id: `p-${oz}`, oz, titel: `Position ${oz}`, kg, herkunft: 'kostengruppe', betrag }] });

// a 10 × 8 m house with two storeys of 3 m: wall area per storey 30 + 24 + 30 + 24 = 108 m², two slabs of the same size
const MODELL = createBuildingModel({ footprintM: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }], storeys: 2, storeyHeight: 3 });
const HAUS = { waende: MODELL.walls, decken: MODELL.slabs };

describe('netzSchluessel', () => {
  it('names the element a mesh shows; parts of one element share the key', () => {
    assert.equal(netzSchluessel({ layer: 'shell', kind: 'wallShell', level: 1, edge: 2 }), 'wallShell|1|2');
    assert.equal(netzSchluessel({ layer: 'shell', kind: 'slab', level: 0 }), 'slab|0|');
    assert.equal(netzSchluessel({ layer: 'shell', kind: 'slab', level: 1, kehlbalkenlage: true }), 'slab|1|k');
    assert.equal(netzSchluessel({ layer: 'attika', kind: 'globalroof' }), 'dach');
    assert.equal(netzSchluessel({ layer: 'attika', kind: 'gaube', id: 2, teil: 'dach' }), 'gaube|2');
    assert.equal(netzSchluessel({ layer: 'openings', kind: 'gaube', id: 2, teil: 'fenster' }), 'gaube|2');
    assert.equal(netzSchluessel({ layer: 'walls', kind: 'wall', id: 7 }), 'wall|7');
    assert.equal(netzSchluessel({ layer: 'columns', kind: 'column', id: 0 }), 'column|0');
    assert.equal(netzSchluessel({ layer: 'shell', kind: 'cslab', id: 3 }), 'cslab|3');
    assert.equal(netzSchluessel({ layer: 'attika', kind: 'croof', id: 1 }), 'croof|1');
    assert.equal(netzSchluessel({ layer: 'zones', kind: 'zone', id: 4 }), 'zone|4');
    assert.equal(netzSchluessel({ layer: 'walls', kind: 'stair', id: 0, teil: 'lauf' }), 'stair|0');
    assert.equal(netzSchluessel({ layer: 'walls', kind: 'stair', id: 0, teil: 'gelaender' }), 'stair|0|gelaender');
  });

  it('openings: placed in the hull, drawn in a wall, rule windows per storey and edge, the entrance', () => {
    assert.equal(netzSchluessel({ layer: 'openings', kind: 'window', id: 5, scope: 'env' }), 'env|5');
    assert.equal(netzSchluessel({ layer: 'openings', kind: 'door', id: 1 }), 'custom|1');
    assert.equal(netzSchluessel({ layer: 'openings', kind: 'window', scope: 'auto', level: 1, edge: 3 }), 'auto|1|3');
    assert.equal(netzSchluessel({ layer: 'openings', kind: 'door', scope: 'auto', level: 0, edge: 0 }), 'auto-door');
  });

  it('meshes that never carry an amount have no key', () => {
    for (const ud of [null, {}, { kind: 'parapet' }, { kind: 'kamin' }, { layer: 'openings', kind: 'durchbruch', id: 1 }, { layer: 'openings', kind: 'lichtschacht' },
      { layer: 'walls', kind: 'wall' }, { layer: 'openings', kind: 'oeffnung', id: 2 }]) assert.equal(netzSchluessel(ud), null);
  });
});

describe('kostenAufNetze', () => {
  it('splits the hull wall by wall area and the hull slabs by area', () => {
    const k = kostenAufNetze([bauteil('hull-wall', 21600, '331'), bauteil('hull-slab', 16000, '351', '02'), bauteil('hull-floor', 5950, '322', '03')], HAUS);
    assert.equal(k.netze.size, 11); // 2 storeys × 4 edges, 2 slabs, the base slab
    assert.equal(k.netze.get('slab|-1|')?.betrag, 5950);       // the base slab is the lowest slab of the model
    assert.equal(k.netze.get('wallShell|0|0')?.betrag, 3000);  // 10 m × 3 m of 216 m² → 30 / 216 × 21 600
    assert.equal(k.netze.get('wallShell|0|1')?.betrag, 2400);  // 8 m × 3 m
    assert.equal(k.netze.get('wallShell|1|2')?.betrag, 3000);
    assert.equal(k.netze.get('slab|0|')?.betrag, 8000);
    assert.equal(k.netze.get('slab|1|')?.betrag, 8000);
    assert.deepEqual(k.netze.get('wallShell|0|0')?.anteile, [{ position_id: 'p-01', oz: '01', titel: 'Position 01', kg: '331', herkunft: 'kostengruppe', betrag: 3000 }]);
    assert.equal(k.netze.get('wallShell|0|0')?.kg, '331');
    assert.deepEqual(k.summe, { netze: 43550, ohne_netz: 0 });
    assert.deepEqual(k.ohne_netz, []);
  });

  it('maps drawn elements one to one and sums rule windows per wall edge', () => {
    const k = kostenAufNetze([
      bauteil('wall-3', 3213, '341'), bauteil('column-0', 500, '333'), bauteil('slab-1', 900, '351'), bauteil('roof-0', 700, '363'), bauteil('zone-2', 952, '353'),
      bauteil('env-window-4', 952, '334'), bauteil('door-0', 714, '344'), bauteil('auto-door', 1500, '334'),
      bauteil('auto-window-0-1-0', 800, '334'), bauteil('auto-window-0-1-1', 800, '334'), bauteil('auto-window--1-0-0', 400, '334'),
      bauteil('stair-0', 4000, '351'), bauteil('stair-0-podest', 600, '351'), bauteil('stair-0-gelaender', 900, '359', '02'),
      bauteil('gaube-1', 2500, '361'), bauteil('vordach-0', 1200, '339'), bauteil('hull-roof', 8568, '363'),
    ], HAUS);
    const betrag = (/** @type {string} */ s) => k.netze.get(s)?.betrag;
    assert.equal(betrag('wall|3'), 3213);
    assert.equal(betrag('column|0'), 500);
    assert.equal(betrag('cslab|1'), 900);
    assert.equal(betrag('croof|0'), 700);
    assert.equal(betrag('zone|2'), 952);
    assert.equal(betrag('env|4'), 952);
    assert.equal(betrag('custom|0'), 714);
    assert.equal(betrag('auto-door'), 1500);
    assert.equal(betrag('auto|0|1'), 1600);   // two rule windows on the same edge
    assert.equal(betrag('auto|-1|0'), 400);   // a basement storey has a negative level
    assert.equal(betrag('stair|0'), 4600);    // flight and landing
    assert.equal(betrag('stair|0|gelaender'), 900);
    assert.equal(betrag('gaube|1'), 2500);
    assert.equal(betrag('vordach|0'), 1200);
    assert.equal(betrag('dach'), 8568);
    // the two windows carry the same position: one row on the mesh, not two
    assert.deepEqual(k.netze.get('auto|0|1')?.anteile.map((a) => [a.oz, a.betrag]), [['01', 1600]]);
    assert.deepEqual(k.netze.get('auto|0|1')?.bauteil_ids, ['auto-window-0-1-0', 'auto-window-0-1-1']);
    assert.deepEqual(k.ohne_netz, []);
  });

  it('keeps the amount of elements the studio does not draw apart — never spread over other meshes', () => {
    const k = kostenAufNetze([bauteil('erdbau-aushub', 3000, '311'), bauteil('wt-wall-abc', 800, '342'), bauteil('wall-0', 1000, '341')], HAUS);
    assert.deepEqual(k.ohne_netz, [{ id: 'erdbau-aushub', betrag: 3000, kg: '311' }, { id: 'wt-wall-abc', betrag: 800, kg: '342' }]);
    assert.deepEqual([...k.netze.keys()], ['wall|0']);
    assert.deepEqual(k.summe, { netze: 1000, ohne_netz: 3800 });
  });

  it('a hull wall without model walls stays undrawn; awkward amounts still add up to the cent', () => {
    assert.deepEqual(kostenAufNetze([bauteil('hull-wall', 100, '331')], {}).summe, { netze: 0, ohne_netz: 100 });
    assert.deepEqual(kostenAufNetze([bauteil('hull-floor', 100, '322'), bauteil('hull-slab', 50, '351')], {}).summe, { netze: 0, ohne_netz: 150 });
    const k = kostenAufNetze([bauteil('hull-wall', 20769.13, '331'), bauteil('erdbau-aushub', 0.07, '311')], HAUS);
    assert.equal(Math.round((k.summe.netze + k.summe.ohne_netz) * 100), 2076920);
    assert.equal(k.summe.netze, 20769.13);
  });

  it('the mesh takes the cost group of its largest share', () => {
    const wand = { id: 'wall-0', betrag: 3213, anteile: [
      { position_id: 'a', oz: '04.01', titel: 'Innenwand', kg: '341', herkunft: 'kostengruppe', betrag: 1785 },
      { position_id: 'b', oz: '10.01', titel: 'Innenputz', kg: '345', herkunft: 'filter', betrag: 1428 }] };
    const n = kostenAufNetze([wand], HAUS).netze.get('wall|0');
    assert.equal(n?.kg, '341');
    assert.deepEqual(n?.anteile.map((a) => a.oz), ['04.01', '10.01']);
  });

  it('nothing in, nothing out', () => {
    for (const leer of [[], null, undefined]) {
      const k = kostenAufNetze(/** @type {any} */ (leer), HAUS);
      assert.equal(k.netze.size, 0);
      assert.deepEqual(k.summe, { netze: 0, ohne_netz: 0 });
    }
  });
});

describe('nichtGezeichnet', () => {
  it('sums the keys no mesh showed (hidden layer, view without the element)', () => {
    const { netze } = kostenAufNetze([bauteil('wall-0', 1000, '341'), bauteil('wall-1', 250.5, '341'), bauteil('zone-0', 952, '353')], HAUS);
    assert.deepEqual(nichtGezeichnet(netze, ['wall|0', 'wall|1', 'zone|0']), { schluessel: [], betrag: 0 });
    assert.deepEqual(nichtGezeichnet(netze, ['wall|0']), { schluessel: ['wall|1', 'zone|0'], betrag: 1202.5 });
  });
});

describe('kostenAufNetze — area for "per m²"', () => {
  it('passes the area on with the same shares as the amount', () => {
    // by hand: the hull wall of the 10 × 8 m house has 2 storeys × 36 m × 3 m = 216 m² and carries 21 600 €; edge 0 of storey 0 is
    // 10 m × 3 m = 30 m² → 3 000 € → 100 €/m². A window is a piece without an area: no amount per m².
    const { netze } = kostenAufNetze([bauteil('hull-wall', 21600, '331'), bauteil('env-window-0', 952, '334')], HAUS, new Map([['hull-wall', 216]]));
    assert.equal(netze.get('wallShell|0|0').flaeche, 30);
    assert.equal(netze.get('wallShell|0|0').je_m2, 100);
    assert.equal(netze.get('env|0').flaeche, 0);
    assert.equal(netze.get('env|0').je_m2, null);
  });

  it('without areas every mesh has an amount but none per m²', () => {
    const { netze } = kostenAufNetze([bauteil('wall-0', 300, '341')], HAUS);
    assert.equal(netze.get('wall|0').betrag, 300);
    assert.equal(netze.get('wall|0').je_m2, null);
  });
});

describe('kostenBild — look and legend from the amounts per mesh', () => {
  // two walls with an area, a window (a piece, no area) and earthworks the studio does not draw
  const netz = kostenAufNetze([bauteil('wall-0', 1190, '341'), bauteil('wall-1', 3570, '341'), bauteil('window-0', 952, '334'), bauteil('erdbau-aushub', 500, '311')],
    {}, new Map([['wall-0', 12], ['wall-1', 30]]));
  const o = kostenOptionen(null);

  it('by amount: one class per limit, every drawn element in exactly one row, the rows add up to the amounts on meshes', () => {
    const bild = kostenBild(netz, o, null);
    assert.deepEqual(bild.grenzen, [1000, 2000]);
    assert.deepEqual(bild.zeilen.map((z) => [z.von, z.bis, z.anzahl, z.betrag]), [[null, 1000, 1, 952], [1000, 2000, 1, 1190], [2000, null, 1, 3570]]);
    assert.equal(bild.gezeigt, 5712);
    assert.equal(bild.gezeigt, netz.summe.netze); // earthworks (500 €) are not on a mesh: the lens lists them as "not drawn"
    assert.deepEqual(bild.netze.get('wall|1'), { farbe: bild.zeilen[2].farbe, betrag: 3570, zahl: '3.570', einheit: '€' });
  });

  it('per m²: 1.190 € on 12 m² is 99 €/m²; a piece without an area stays grey and keeps its amount in a row of its own', () => {
    const bild = kostenBild(netz, { ...o, modus: 'je_m2' }, null);
    assert.deepEqual(bild.grenzen, [100]);
    assert.deepEqual(bild.netze.get('wall|0'), { farbe: bild.zeilen[0].farbe, betrag: 1190, zahl: '99', einheit: '€/m²' });
    assert.equal(bild.netze.has('custom|0'), false);
    assert.deepEqual(bild.zeilen.map((z) => [z.schluessel, z.anzahl, z.betrag]), [['stufe-0', 1, 1190], ['stufe-1', 1, 3570], ['ohne-flaeche', 1, 952]]);
    assert.equal(bild.gezeigt, 5712);
  });

  it('a mesh the scene did not show (layer off) is in no row; its look stays ready for when it is shown again', () => {
    const bild = kostenBild(netz, o, ['wall|0', 'custom|0']);
    assert.equal(bild.gezeigt, 2142);
    assert.equal(bild.zeilen.reduce((s, z) => s + z.anzahl, 0), 2);
    assert.equal(bild.netze.has('wall|1'), true);
  });

  it('the cost group scale lists only the groups that occur', () => {
    const bild = kostenBild(netz, { ...o, skala: 'kostengruppe' }, null);
    assert.deepEqual(bild.zeilen.map((z) => [z.schluessel, z.anzahl, z.betrag]), [['330', 1, 952], ['340', 2, 4760]]);
  });
});

describe('kostenOptionen — the switches as stored', () => {
  it('defaults: gross, amount on the surface, escalation as the project counts it', () => {
    assert.deepEqual(kostenOptionen(null), { skala: 'ampel', zahlen: true, stil: 'leuchtend', modus: 'betrag', brutto: true, steigerung: null });
  });

  it('unknown values fall back, known ones stay', () => {
    assert.deepEqual(kostenOptionen({ skala: 'bunt', zahlen: false, stil: 'neon', modus: 'je_m2', brutto: false, steigerung: true }),
      { skala: 'ampel', zahlen: false, stil: 'leuchtend', modus: 'je_m2', brutto: false, steigerung: true });
    assert.equal(kostenOptionen({ skala: 'gruen', stil: 'flaeche' }).skala, 'gruen');
    assert.equal(kostenOptionen({ skala: 'gruen', stil: 'flaeche' }).stil, 'flaeche');
  });
});

describe('netzSchluesselAusAuswahl', () => {
  it('names the mesh key of the studio\'s selection, the same key the mesh itself gives', () => {
    assert.equal(netzSchluesselAusAuswahl({ type: 'wall', index: 7 }), netzSchluessel({ layer: 'walls', kind: 'wall', id: 7 }));
    assert.equal(netzSchluesselAusAuswahl({ type: 'hullwall', level: 1, edge: 2 }), netzSchluessel({ layer: 'shell', kind: 'wallShell', level: 1, edge: 2 }));
    assert.equal(netzSchluesselAusAuswahl({ type: 'slab', index: 3 }), 'cslab|3');
    assert.equal(netzSchluesselAusAuswahl({ type: 'roof', index: 1 }), 'croof|1');
    assert.equal(netzSchluesselAusAuswahl({ type: 'opening', scope: 'env', index: 4 }), 'env|4');
    assert.equal(netzSchluesselAusAuswahl({ type: 'opening', index: 4 }), 'custom|4');
    assert.equal(netzSchluesselAusAuswahl({ type: 'autowin', kind: 'window', level: 0, edge: 3 }), 'auto|0|3');
    assert.equal(netzSchluesselAusAuswahl({ type: 'autowin', kind: 'door', level: 0, edge: 0 }), 'auto-door');
  });

  it('nothing selected, or a kind without an amount: null', () => {
    assert.equal(netzSchluesselAusAuswahl(null), null);
    assert.equal(netzSchluesselAusAuswahl({ type: 'wall' }), null);
    assert.equal(netzSchluesselAusAuswahl({ type: 'punkt', index: 1 }), null);
  });
});

describe('modellNeuerAlsLv — the note of the legend when the model is newer than the BoQ', () => {
  /** A model with one inner wall and four three-leaf windows. @returns {any} */
  const modell = () => ({
    id: 'm', project_id: 'p', storeys: 2, storeyHeight: 3, footprintM: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 8 }, { x: 0, z: 8 }],
    autoFenster: { aus: true }, entranceCfg: { enabled: false },
    customWalls: [{ a: { x: 0, z: 4 }, b: { x: 10, z: 4 }, level: 0, thickness: 0.3, height: 3, _idx: 1 }],
    customWindows: [1, 2, 3, 4].map((i) => ({ kind: 'window', typeId: 'triple', wallIdx: 1, u: i * 2 - 1, _idx: 10 + i })),
  });
  /** The project whose BoQ was checked against model m. @param {any} m */
  const geprueft = (m) => ({ id: 'p', modellabgleich: abgleichStempel({ id: 'p' }, modellGruppen(m), { weg: 'app', jetzt: '2026-12-24T00:00:00.000Z' }) });

  it('true only for a known difference: the window type was swapped after the check', () => {
    const anders = modell(); anders.customWindows.forEach((/** @type {any} */ w) => { w.typeId = 'double'; });
    assert.equal(modellNeuerAlsLv(geprueft(modell()), anders), true);
    assert.equal(modellNeuerAlsLv(geprueft(modell()), modell()), false, 'the model as it was checked');
    const verschoben = modell(); verschoben.customWindows.forEach((/** @type {any} */ w) => { w.u += 0.1; });
    assert.equal(modellNeuerAlsLv(geprueft(modell()), verschoben), false, 'a moved window does not change what is built');
  });

  it('no warning without a state to compare with', () => {
    assert.equal(modellNeuerAlsLv({ id: 'p' }, modell()), false, 'never compared');
    assert.equal(modellNeuerAlsLv(geprueft(modell()), undefined), false, 'model not loaded');
    assert.equal(modellNeuerAlsLv(null, modell()), false, 'no project record');
    assert.equal(modellNeuerAlsLv({ ...geprueft(modell()), id: 'kopie' }, modell()), false, 'a copied project starts without a comparison');
  });

  it('a model removed after the check is a difference', () => {
    assert.equal(modellNeuerAlsLv(geprueft(modell()), null), true);
  });
});
