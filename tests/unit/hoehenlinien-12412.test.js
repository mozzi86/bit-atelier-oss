// 124-12 (W-1118-06, D-115-23): lines of clear height 1.00 / 2.00 m in the attic plan and WoFlV per room of the building model.
// Test house: tests/unit/fixtures/efh-108.js with a knee wall of 0.50 m (invented): gable roof 45°, ridge along x, eaves at z = ±5.10,
// footprint 11.40 × 10.20 m. Hand calculation (108-02 frame: default hull slab 0.25 m stands on the DG elevation 2.90):
//   attic floor = top of the structural slab 3.15 m, eaves 3.15 + 0.50 = 3.65 m → at the eaves 0.50 m clear height;
//   45° → 1.00 m line 0.50 m in from each eave (z = ±4.60), 2.00 m line 1.50 m in (z = ±3.60), both 11.40 m long (x −5.70 … 5.70).
//   Areas of the whole footprint (116.28 m²): < 1 m 11.40 · 2 · 0.50 = 11.40; 1–2 m 11.40 · 2 · 1.00 = 22.80; ≥ 2 m 11.40 · 7.20 = 82.08.
//   WoFlV § 4: 82.08 + 22.80 / 2 = 93.48 m².
// Dormer on edge 0 (north, z = −5.10), u 2.00 … 4.30 (x −3.70 … −1.40), 1.00 m behind the wall, front top 3.00 m over the DG elevation
//   (y 5.90): roof at the front line 3.65 + 1.00 = 4.65, depth (5.90 − 4.65) / (1 − tan 20°) = 1.965 m → outline z −4.10 … −2.135.
//   The 1.00 m line (z −4.60) runs in front of the dormer and stays whole; the 2.00 m line (z −3.60) is cut between x −3.70 and −1.40.
//   Inside the outline the clear height is ≥ 5.90 − 3.15 = 2.75 m: the strip z −4.10 … −3.60 (2.30 × 0.50 = 1.15 m²) moves from 1–2 m to ≥ 2 m.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { dachgeschossHoehen, dachgeschossHoehenLinien, hoehenLinie, hoehenAnteile, hoehenLinienText, hoehenLinienAnker, woflvRaum, woflvSummen, WOFLV_BALKON_FAKTOR } from "@core/lib/bauteil/hoehenLinien.js";
import { dachschraegenAnteile, dachgeschossDach } from "@designer/lib/dachschraegenAnteile";
import { planGrafik } from "@designer/lib/vektorPlan";
import { grundrissDxfDaten, dxfDatei } from "@designer/lib/dxfPlaene";
import { efhModellMitKniestock, efhGeschosseMitKniestock, efhModell, EFH_108 } from "./fixtures/efh-108.js";

const KNIE = 0.5;
const gs = efhGeschosseMitKniestock(KNIE);
const model = efhModellMitKniestock(KNIE);
const dach = globalesDach(model, "sattel", 45, gs);
const GAUBE = { _idx: 1, edge: 0, u_von_m: 2, u_bis_m: 4.3, neigung_grad: 20, ruecksprung_m: 1, front_hoehe_m: 3 };
const nahe = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ was, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${was}: ${a} ≠ ${b}`);
/** segments sorted for comparison @param {Array<[any, any]>} s */
const sortiert = (s) => s.map(([a, b]) => (a.x < b.x || (a.x === b.x && a.z < b.z) ? [a, b] : [b, a])).sort((p, q) => p[0].z - q[0].z || p[0].x - q[0].x);

describe("124-12 dachgeschossHoehen", () => {
  it("attic of the test house: floor 3.15 m, two roof planes, level 1", () => {
    const dg = dachgeschossHoehen({ model, dach, gauben: [], geschosse: gs });
    assert.ok(dg);
    nahe(dg.boden_m, 3.15, "boden");
    assert.equal(dg.level, 1);
    assert.equal(dg.ebenen.length, 2);
    assert.deepEqual(dg.aussparungen, []);
  });
  it("no attic without a knee wall, with a flat roof or without a roof", () => {
    const ohne = efhModell({ dachform: "sattel", dachneigung: 45 });
    assert.equal(dachgeschossHoehen({ model: ohne, dach: globalesDach(ohne, "sattel", 45, EFH_108.geschosse), geschosse: EFH_108.geschosse }), null);
    assert.equal(dachgeschossHoehen({ model, dach: globalesDach(model, "flach", 0, gs), geschosse: gs }), null);
    assert.equal(dachgeschossHoehen({ model, dach: null }), null);
  });
  it("a dormer becomes a cut-out with its clear height over the attic floor", () => {
    const dg = dachgeschossHoehen({ model, dach, gauben: [GAUBE], geschosse: gs });
    assert.equal(dg?.aussparungen.length, 1);
    nahe(dg.aussparungen[0].ab_m, 2.75, "ab_m");
    // a dormer the library refuses (gable edge 1) is ignored
    assert.equal(dachgeschossHoehen({ model, dach, gauben: [{ ...GAUBE, edge: 1 }], geschosse: gs })?.aussparungen.length, 0);
  });
});

describe("124-12 hoehenLinie", () => {
  it("1.00 m and 2.00 m lines of the gable roof, 11.40 m each side", () => {
    const linien = dachgeschossHoehenLinien(dachgeschossHoehen({ model, dach, geschosse: gs }));
    assert.deepEqual(linien.map((l) => l.hoehe_m), [1, 2]);
    assert.deepEqual(sortiert(linien[0].segmente), [[{ x: -5.7, z: -4.6 }, { x: 5.7, z: -4.6 }], [{ x: -5.7, z: 4.6 }, { x: 5.7, z: 4.6 }]]);
    assert.deepEqual(sortiert(linien[1].segmente), [[{ x: -5.7, z: -3.6 }, { x: 5.7, z: -3.6 }], [{ x: -5.7, z: 3.6 }, { x: 5.7, z: 3.6 }]]);
  });
  it("interrupted inside the dormer outline (2.00 m line), the 1.00 m line in front of it stays whole", () => {
    const linien = dachgeschossHoehenLinien(dachgeschossHoehen({ model, dach, gauben: [GAUBE], geschosse: gs }));
    assert.equal(linien[0].segmente.length, 2);
    assert.deepEqual(sortiert(linien[1].segmente), [
      [{ x: -5.7, z: -3.6 }, { x: -3.7, z: -3.6 }], [{ x: -1.4, z: -3.6 }, { x: 5.7, z: -3.6 }], [{ x: -5.7, z: 3.6 }, { x: 5.7, z: 3.6 }]]);
  });
  it("clipped to a concave floor polygon (L shape): the line leaves the notch out", () => {
    const L = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: 0, z: 5.1 }, { x: 0, z: 0 }, { x: -5.7, z: 0 }];
    const dg = /** @type {any} */ (dachgeschossHoehen({ model, dach, geschosse: gs }));
    const s = sortiert(hoehenLinie(L, dg.ebenen, 2, dg.boden_m));
    assert.deepEqual(s, [[{ x: -5.7, z: -3.6 }, { x: 5.7, z: -3.6 }], [{ x: 0, z: 3.6 }, { x: 5.7, z: 3.6 }]]);
  });
  it("hip roof: the line turns at the hips (closed ring of four pieces inside the footprint)", () => {
    const d = globalesDach(model, "walm", 45, gs);
    const dg = /** @type {any} */ (dachgeschossHoehen({ model, dach: d, geschosse: gs }));
    const s = hoehenLinie(dg.grundriss, dg.ebenen, 2, dg.boden_m);
    assert.equal(s.length, 4);
    // every end point is shared by exactly two pieces (a closed ring)
    const key = (/** @type {any} */ p) => `${p.x.toFixed(3)};${p.z.toFixed(3)}`;
    const zaehl = new Map();
    for (const [a, b] of s) for (const p of [a, b]) zaehl.set(key(p), (zaehl.get(key(p)) || 0) + 1);
    assert.ok([...zaehl.values()].every((n) => n === 2), JSON.stringify([...zaehl]));
  });
  it("label text after D-115-23 and its anchor on the longest piece", () => {
    assert.equal(hoehenLinienText(2), "2.00 m L.H.");
    assert.equal(hoehenLinienText(1), "1.00 m L.H.");
    assert.deepEqual(hoehenLinienAnker([[{ x: 0, z: 0 }, { x: 1, z: 0 }], [{ x: 2, z: 5 }, { x: 2, z: 1 }]]), { x: 2, z: 3, winkel_grad: -90 });
    assert.equal(hoehenLinienAnker([]), null);
  });
});

describe("124-12 Flächen nach WoFlV", () => {
  it("partial areas of the footprint by hand calculation, equal to the workshop computation without dormers", () => {
    const dg = /** @type {any} */ (dachgeschossHoehen({ model, dach, geschosse: gs }));
    const h = hoehenAnteile(dg.grundriss, dg);
    nahe(h.flaeche_m2, 116.28, "A");
    nahe(h.unter1m_m2, 11.4, "< 1 m");
    nahe(h.zwischen1und2m_m2, 22.8, "1–2 m");
    nahe(h.ab2m_m2, 82.08, "≥ 2 m");
    const w = dachschraegenAnteile(dg.grundriss, dg.ebenen, { boden_m: dg.boden_m });
    assert.equal(w.unter1m_m2, h.unter1m_m2);
    assert.equal(w.zwischen1und2m_m2, h.zwischen1und2m_m2);
    // the workshop's own roof (eaves at the knee wall over a 0-floor) gives the same shares
    const ws = dachschraegenAnteile(dg.grundriss, dachgeschossDach({ footprint: dg.grundriss, dachform: "sattel", dachneigung: 45, kniestock_m: KNIE }));
    nahe(ws.zwischen1und2m_m2, 22.8, "Werkstatt 1–2 m");
  });
  it("the dormer moves its strip under 2 m into the full area", () => {
    const dg = /** @type {any} */ (dachgeschossHoehen({ model, dach, gauben: [GAUBE], geschosse: gs }));
    const h = hoehenAnteile(dg.grundriss, dg);
    nahe(h.unter1m_m2, 11.4, "< 1 m");
    nahe(h.zwischen1und2m_m2, 22.8 - 1.15, "1–2 m");
    nahe(h.ab2m_m2, 82.08 + 1.15, "≥ 2 m");
  });
  it("woflvRaum: attic room by clear height, proportional to the net area", () => {
    const dg = dachgeschossHoehen({ model, dach, geschosse: gs });
    // room along the north eave: x 0 … 4, z −5.1 … −1.1 (16 m²): < 1 m 4 · 0.5 = 2, 1–2 m 4 · 1 = 4, ≥ 2 m 4 · 2.5 = 10 → 10 + 2 = 12 m²
    const raum = { points: [{ x: 0, z: -5.1 }, { x: 4, z: -5.1 }, { x: 4, z: -1.1 }, { x: 0, z: -1.1 }], level: 1 };
    const r = woflvRaum(raum, 16, dg);
    assert.equal(r.regel, "dachschraege");
    assert.equal(r.woflv_m2, 12);
    nahe(r.faktor, 0.75, "faktor");
    assert.deepEqual(r.hoehen, { unter1m_m2: 2, zwischen1und2m_m2: 4, ab2m_m2: 10 });
    assert.match(r.grund, /§ 4 Nr\. 1–2 WoFlV/);
    // a net area smaller than the polygon (a column cut out) is reduced by the same factor
    assert.equal(woflvRaum(raum, 15.84, dg).woflv_m2, 11.88);
    // the same room in the ground floor counts in full
    assert.equal(woflvRaum({ ...raum, level: 0 }, 16, dg).regel, "voll");
    assert.equal(woflvRaum({ ...raum, level: 0 }, 16, dg).woflv_m2, 16);
    // without an attic (no knee wall) every room above ground counts in full
    assert.equal(woflvRaum(raum, 16, null).woflv_m2, 16);
  });
  it("woflvRaum: stairs, lift, technical room, basement, balcony", () => {
    const p = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }];
    assert.equal(woflvRaum({ points: p, level: 0, raumart: "treppenraum" }, 4, null).woflv_m2, 0);
    assert.equal(woflvRaum({ points: p, level: 0, raumart: "aufzug" }, 4, null).regel, "schacht");
    assert.equal(woflvRaum({ points: p, level: 0, raumart: "technik" }, 4, null).regel, "zubehoer");
    assert.equal(woflvRaum({ points: p, level: 0, use: "technik" }, 4, null).regel, "zubehoer");
    assert.equal(woflvRaum({ points: p, level: -1 }, 4, null).regel, "keller");
    const b = woflvRaum({ points: p, level: 0, raumart: "balkon" }, 4, null);
    assert.equal(b.woflv_m2, 4 * WOFLV_BALKON_FAKTOR);
    assert.match(b.grund, /§ 4 Nr\. 4/);
  });
  it("woflvSummen per storey and in total", () => {
    const dg = dachgeschossHoehen({ model, dach, geschosse: gs });
    const zonen = [
      { points: [{ x: 0, z: -5.1 }, { x: 4, z: -5.1 }, { x: 4, z: -1.1 }, { x: 0, z: -1.1 }], level: 1 },
      { points: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }, { x: 0, z: 3 }], level: 0 },
      { points: [{ x: 0, z: 0 }], level: 0 },
    ];
    const s = woflvSummen(zonen, (z) => (z.level === 1 ? 16 : 9), dg);
    assert.equal(s.jeGeschoss.get(1), 12);
    assert.equal(s.jeGeschoss.get(0), 9);
    assert.equal(s.gesamt_m2, 21);
  });
});

describe("124-12 Grundriss-Blatt (PDF/DXF)", () => {
  const blatt = (/** @type {any} */ extra = {}) => planGrafik({ model, level: 1, dach, geschosse: gs, gauben: [], ...extra });
  it("the attic sheet carries the dashed lines and their labels on layer lichte_hoehe", () => {
    const g = blatt();
    const linien = g.elemente.filter((e) => e.ebene === "lichte_hoehe" && e.art === "poly");
    const texte = g.elemente.filter((e) => e.ebene === "lichte_hoehe" && e.art === "text");
    assert.equal(linien.length, 4);
    assert.ok(linien.every((l) => l.dash && l.offen));
    assert.deepEqual(texte.map((t) => /** @type {any} */ (t).text).sort(), ["1.00 m L.H.", "2.00 m L.H."]);
  });
  it("other storeys, no knee wall or the roof layer switched off: no lines (output as before)", () => {
    assert.equal(planGrafik({ model, level: 0, dach, geschosse: gs }).elemente.some((e) => e.ebene === "lichte_hoehe"), false);
    assert.equal(blatt({ layerVis: { attika: false } }).elemente.some((e) => e.ebene === "lichte_hoehe"), false);
    const ohne = efhModell({ dachform: "sattel", dachneigung: 45 });
    const g = planGrafik({ model: ohne, level: 1, dach: globalesDach(ohne, "sattel", 45, EFH_108.geschosse), geschosse: EFH_108.geschosse });
    assert.equal(g.elemente.some((e) => e.ebene === "lichte_hoehe"), false);
  });
  it("the DXF puts them on layer A_LICHTE_HOEHE", () => {
    const daten = grundrissDxfDaten(blatt(), { massstab: 100 });
    assert.ok(daten.elemente.some((e) => /** @type {any} */ (e).ebene === "A_LICHTE_HOEHE"));
    assert.match(dxfDatei(daten).text, /A_LICHTE_HOEHE/);
  });
});
