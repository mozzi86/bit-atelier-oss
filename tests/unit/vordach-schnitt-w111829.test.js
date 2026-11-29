// W-1118-29 follow-up: the canopy in section A-A / B-B (screen and sheet read vordach.vordachImSchnitt).
// Test house as in vordach-w111829.test.js (tests/unit/fixtures/efh-108.js, edge 3 = west gable at x = −5.7, outward −x).
// Hand calculation, canopy on edge 3 from u = 4.30 to 5.90, 1.00 m deep, underside 2.40, plate 0.02, two brackets:
//   plate in plan x −6.7 … −5.7, z −0.8 … +0.8; heights 2.40 … 2.42.
//   brackets: z 0.63 … 0.67 and −0.67 … −0.63, x −6.6 … −5.7 (0.90 long), heights 2.28 … 2.40.
//   A-A (plane z = 0, s = x): the plate crosses z = 0 → cut, s −6.7 … −5.7; both brackets lie beside the plane → elevation.
//   B-B (plane x = 0, s = z): the canopy lies wholly at x < 0 → nothing cut; plate s −0.8 … +0.8, brackets s ±0.63 … ±0.67.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { vordachBerechnen, vordachImSchnitt } from "@core/lib/bauteil/vordach.js";
import { schnittGrafik } from "@designer/lib/vektorPlan.js";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const model = efhModellMitKniestock(1);
const basis = { _idx: 1, edge: 3, u_von_m: 4.3, u_bis_m: 5.9, level: 0, tiefe_m: 1, unterkante_m: 2.4, dicke_m: 0.02, konsolen: 2 };

describe("W-1118-29 vordachImSchnitt", () => {
  it("A-A: the plate is cut, the brackets beside the plane are seen in elevation", () => {
    const b = vordachImSchnitt(vordachBerechnen(basis, model, gs), "x");
    assert.deepEqual(b, [
      { teil: "platte", geschnitten: true, s_von_m: -6.7, s_bis_m: -5.7, h_unten_m: 2.4, h_oben_m: 2.42 },
      { teil: "konsole", geschnitten: false, s_von_m: -6.6, s_bis_m: -5.7, h_unten_m: 2.28, h_oben_m: 2.4 },
      { teil: "konsole", geschnitten: false, s_von_m: -6.6, s_bis_m: -5.7, h_unten_m: 2.28, h_oben_m: 2.4 },
    ]);
  });
  it("B-B: nothing cut, plate and brackets along z in elevation", () => {
    const b = vordachImSchnitt(vordachBerechnen(basis, model, gs), "z");
    assert.deepEqual(b, [
      { teil: "platte", geschnitten: false, s_von_m: -0.8, s_bis_m: 0.8, h_unten_m: 2.4, h_oben_m: 2.42 },
      { teil: "konsole", geschnitten: false, s_von_m: 0.63, s_bis_m: 0.67, h_unten_m: 2.28, h_oben_m: 2.4 },
      { teil: "konsole", geschnitten: false, s_von_m: -0.67, s_bis_m: -0.63, h_unten_m: 2.28, h_oben_m: 2.4 },
    ]);
  });
  it("heights follow the storey: the same canopy on the upper floor sits one storey higher", () => {
    const eg = vordachImSchnitt(vordachBerechnen(basis, model, gs), "x")[0];
    const og = vordachImSchnitt(vordachBerechnen({ ...basis, level: 1 }, model, gs), "x")[0];
    assert.ok(og.h_unten_m > eg.h_unten_m + 2);
    assert.equal(Math.round((og.h_oben_m - og.h_unten_m) * 1000), 20);
  });
  it("a failed canopy gives nothing", () => {
    assert.deepEqual(vordachImSchnitt(vordachBerechnen({ ...basis, u_bis_m: 4.4 }, model, gs), "x"), []);
    assert.deepEqual(vordachImSchnitt(null, "x"), []);
  });
});

describe("W-1118-29 schnittGrafik draws the canopy on layer vordach", () => {
  const vd = (/** @type {any} */ g) => g.elemente.filter((/** @type {any} */ e) => e.ebene === "vordach");
  it("without canopies the sheet section is unchanged", () => {
    const ohne = schnittGrafik({ model, storeyHeight: 2.9 });
    const leer = schnittGrafik({ model, storeyHeight: 2.9, vordaecher: [], geschosse: gs });
    assert.equal(JSON.stringify(leer), JSON.stringify(ohne));
    assert.equal(vd(ohne).length, 0);
  });
  it("A-A: cut plate in cut weight without fill, brackets in elevation weight, heights as in the model (z down)", () => {
    const g = schnittGrafik({ model, storeyHeight: 2.9, vordaecher: [basis], geschosse: gs });
    const els = vd(g);
    assert.equal(els.length, 3);
    const [platte, k0] = els;
    assert.deepEqual(platte.pts, [{ x: -6.7, z: -2.4 }, { x: -5.7, z: -2.4 }, { x: -5.7, z: -2.42 }, { x: -6.7, z: -2.42 }]);
    assert.equal(platte.fill, null);
    assert.ok(platte.breite_mm > k0.breite_mm, "cut plate drawn heavier than the brackets in elevation");
    assert.equal(k0.fill, null);
  });
  it("hidden with the hull layer, like the plan outline", () => {
    const g = schnittGrafik({ model, storeyHeight: 2.9, vordaecher: [basis], geschosse: gs, layerVis: { shell: false } });
    assert.equal(vd(g).length, 0);
  });
});
