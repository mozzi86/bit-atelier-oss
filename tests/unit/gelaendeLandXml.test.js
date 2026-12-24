// Plan 2030 D3: terrain layers of the BIM studio as LandXML surfaces — height reference and what the file says about it.
import { it } from "node:test";
import assert from "node:assert/strict";
import { gelaendeBezug, gelaendeFlaechen } from "@core/lib/plan/gelaendeLandXml.js";
import { gelaendeEbenen } from "@core/lib/massing/gelaendeEbenen.js";

const FP = [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }];
const NEU = { nx: 2, ny: 2, zelle: 20, x0: -10, y0: -10, h: [0, 0, 1, 1] };
const EBEN = [[123, 123], [123, 123]];

it("new ground offline without OKFF: no height from the invented elevation model (finding D-2)", () => {
  const ebenen = gelaendeEbenen({ massing: { gelaende: NEU, bezug: { x: 0, y: 0 } }, demGrid: EBEN, umriss: FP });
  assert.equal(ebenen.bezugNHN_m, 123, "the stand-in does give a level");
  const f = gelaendeFlaechen({ ebenen, geo: null, demo: true, umriss: FP });
  assert.deepEqual(f.map((x) => x.name), ["Gelände neu"]);
  assert.deepEqual(f[0].punkte.map((p) => p.h), NEU.h);
  assert.equal(f[0].beschreibung, "Quelle: Massing-Studio; Höhen bezogen auf ±0,00");
});

it("online without OKFF both surfaces say that ±0,00 is assumed from the elevation model; a surveyed OKFF wins, also 0 m (finding D-2)", () => {
  const ebenen = gelaendeEbenen({ massing: { gelaende: NEU, bezug: { x: 0, y: 0 } }, demGrid: EBEN, umriss: FP });
  const f = gelaendeFlaechen({ ebenen, geo: null, demo: false, umriss: FP });
  assert.equal(f.length, 2);
  for (const x of f) assert.match(x.beschreibung, /±0,00 = 123,00 m angenommen aus dem Höhenmodell 90 m/);
  assert.equal(f[1].punkte[0].h, 123);
  assert.deepEqual(gelaendeBezug(ebenen, { okff_eg_nhn: 310.5 }, true), { null_m: 310.5, text: "Höhen in m ü. NHN" });
  assert.deepEqual(gelaendeBezug(ebenen, { okff_eg_nhn: 0 }, false), { null_m: 0, text: "Höhen in m ü. NHN" });
});

it("elevation model with a rotated plan: every point keeps its height at its grid position (finding D-5)", () => {
  const HANG = [[300, 310, 320], [302, 312, 322], [304, 314, 324]]; // rows south → north
  const geo = { nullpunkt_e: 1000, nullpunkt_n: 2000, okff_eg_nhn: 312, drehung_grad: 30 };
  const [f] = gelaendeFlaechen({ ebenen: gelaendeEbenen({ demGrid: HANG, patch_m: 200, umriss: FP, okffNHN_m: 312, drehung_grad: 30 }), geo, demo: false, umriss: FP });
  for (const p of [...f.punkte, ...f.kanten[0].punkte]) assert.ok(Math.abs(p.h - (312 + (p.e - 1000) * 0.1 + (p.n - 2000) * 0.02)) < 1e-9);
});

it("a missing rotation stands in the file, an entered 0 does not (finding D-6)", () => {
  const ebenen = gelaendeEbenen({ demGrid: EBEN, umriss: FP });
  const text = (/** @type {number|null} */ drehung_grad) => gelaendeFlaechen({ ebenen, geo: { nullpunkt_e: 1, nullpunkt_n: 2, okff_eg_nhn: 123, drehung_grad }, demo: false, umriss: FP })[0].beschreibung;
  assert.match(text(null), /Drehung nicht eingetragen/);
  assert.doesNotMatch(text(0), /Drehung/);
});
