// Status-bar counter vs the generated building model (fix/projekt-daten-sync, issue 5).
// Repro (synthetic "Test-EFH", 2 storeys, 42° gable roof): the counter only counted DRAWN slabs/roofs (customSlabs,
// customRoofs), so it said "Decken 0 · Dächer 0" although the model has a ground slab, storey ceilings and the global roof.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBuildingModel } from "@core/lib/buildingModel";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { zaehleGeschoss } from "@designer/lib/zeichnenModell";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const LEER = { customWalls: [], customColumns: [], customWindows: [], envOpenings: [], customZones: [], customSlabs: [], customRoofs: [] };
const model = createBuildingModel({ footprintM: FP, storeys: 2, storeyHeight: 2.8, parapet: { enabled: false }, dachform: "sattel", dachneigung: 42 });
const dach = globalesDach(model, "sattel", 42);

describe("zaehleGeschoss with the generated hull", () => {
  it("repro: drawn counts stay 0 (their meaning is unchanged)", () => {
    const z = zaehleGeschoss(LEER, 1, { slabs: model.slabs, dach });
    assert.equal(z.decken, 0);
    assert.equal(z.daecher, 0);
  });
  it("the global gable roof counts on the top storey only", () => {
    assert.ok(dach && dach.ok, "roof computed");
    assert.equal(zaehleGeschoss(LEER, 1, { slabs: model.slabs, dach, oberstesGeschoss: 1 }).daecher_huelle, 1);
    assert.equal(zaehleGeschoss(LEER, 0, { slabs: model.slabs, dach, oberstesGeschoss: 1 }).daecher_huelle, 0);
  });
  it("model slabs: ground floor = ground slab + its ceiling, upper floor = its ceiling", () => {
    const slabsEg = zaehleGeschoss(LEER, 0, { slabs: model.slabs, dach, oberstesGeschoss: 1 }).decken_huelle;
    const slabsOg = zaehleGeschoss(LEER, 1, { slabs: model.slabs, dach, oberstesGeschoss: 1 }).decken_huelle;
    assert.equal(slabsEg, 2);
    assert.ok(slabsOg <= 1, String(slabsOg)); // top ceiling may be dropped/clipped with a knee wall
    assert.ok(model.slabs.length >= 2);
  });
  it("without hull info the result has no hull fields (old callers unchanged)", () => {
    const z = zaehleGeschoss(LEER, 0);
    assert.equal(z.decken_huelle, undefined);
    assert.equal(z.daecher_huelle, undefined);
  });
});
