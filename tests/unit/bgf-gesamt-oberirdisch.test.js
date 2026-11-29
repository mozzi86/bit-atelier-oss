// One BGF calculation for every view (finding 1 of the run-B review): "BGF gesamt (DIN 277, inkl. KG)" vs "BGF oberirdisch".
// Massing showed 349 m² (DIN 277 with the basement), Baufeld and Generativ 233 m² (above ground) — both unlabelled as "BGF".
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bgfAusProgramm, bgfAusBloecken, BGF_BEZEICHNUNG, GFZ_BASIS_HINWEIS } from "@core/lib/massing/bgfKennzahlen.js";
import { programMetrics } from "@core/lib/useBuildingProgram";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }]; // 116.28 m²
const HAUS_KG = { footprintM: FP, storeys: 2, untergeschosse: 1 };

describe("bgfAusProgramm", () => {
  it("EFH with 2 storeys + KG: gesamt 349, oberirdisch 233, KG 116", () => {
    const b = bgfAusProgramm(HAUS_KG);
    assert.equal(Math.round(b.gesamt_m2), 349);
    assert.equal(Math.round(b.oberirdisch_m2), 233);
    assert.equal(Math.round(b.untergeschoss_m2), 116);
    assert.equal(b.untergeschosse, 1);
    assert.equal(b.geschosse, 2);
  });
  it("GFZ basis = full storeys above ground, never the basement", () => {
    const b = bgfAusProgramm(HAUS_KG);
    assert.equal(Math.round(b.gfzFlaeche_m2), 233);
  });
  it("without a basement both figures are equal", () => {
    const b = bgfAusProgramm({ footprintM: FP, storeys: 2 });
    assert.equal(b.gesamt_m2, b.oberirdisch_m2);
  });
  it("empty programme gives zeros, no NaN", () => {
    const b = bgfAusProgramm(null);
    assert.deepEqual([b.gesamt_m2, b.oberirdisch_m2, b.untergeschoss_m2], [0, 0, 0]);
  });
  it("programMetrics carries the same two figures", () => {
    const pm = programMetrics(HAUS_KG);
    const b = bgfAusProgramm(HAUS_KG);
    assert.equal(pm.bgf, b.oberirdisch_m2); // old field = above ground (unchanged for cost / planners)
    assert.equal(pm.bgfOberirdisch, b.oberirdisch_m2);
    assert.equal(pm.bgfGesamt, b.gesamt_m2);
    assert.equal(pm.untergeschosse, 1);
  });
});

describe("bgfAusBloecken (Baufeld)", () => {
  it("one body + KG of the model: same gesamt as the massing", () => {
    const b = bgfAusBloecken([{ grundM2: 116.28, geschosse: 2 }], { kgGrundflaeche_m2: 116.28, untergeschosse: 1 });
    assert.equal(Math.round(b.oberirdisch_m2), 233);
    assert.equal(Math.round(b.gesamt_m2), Math.round(bgfAusProgramm(HAUS_KG).gesamt_m2));
  });
  it("a carport adds above ground only", () => {
    const b = bgfAusBloecken([{ grundM2: 116.28, geschosse: 2 }, { grundM2: 36, geschosse: 1 }], { kgGrundflaeche_m2: 116.28, untergeschosse: 1 });
    assert.equal(Math.round(b.oberirdisch_m2), 269);
    assert.equal(Math.round(b.gesamt_m2), 385);
  });
});

describe("labels", () => {
  it("say which BGF is meant and the GFZ basis", () => {
    assert.equal(BGF_BEZEICHNUNG.gesamt, "BGF gesamt (DIN 277, inkl. KG)");
    assert.equal(BGF_BEZEICHNUNG.oberirdisch, "BGF oberirdisch");
    assert.match(GFZ_BASIS_HINWEIS, /BauNVO § 20/);
    assert.match(GFZ_BASIS_HINWEIS, /Vollgeschoss/);
  });
});
