// Bodies of Baufeld-Planung vs Massing (fix/projekt-daten-sync, issue 2).
// Repro (synthetic "Test-EFH"): the site planning holds two blocks — house 11.40 x 10.20 m, 2 storeys, and
// a 6 x 6 m block with 1 storey — and sums them to ~269 m² BGF; the massing studio's BGF tile is the main
// body of the building model only (116 m² x 2 = 233 m²). Two independent stores (BuildingComplex.buildings
// vs BimModel.footprintM), so the numbers never met. Polygon total mixed envelope and footprint areas.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { baukoerperAbgleich, polygonFlaechenJeTyp } from "@designer/lib/baukoerperAbgleich";

const MPP = 1.25;
const block = (id, bM, tM, floors) => ({ id, x: 500, y: 300, width: bM / MPP, height: tM / MPP, floors });
const PARZELLE = { m_per_px: MPP, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }] };
const HAUS = block("b1", 11.4, 10.2, 2);
const CARPORT = block("b2", 6, 6, 1);

describe("baukoerperAbgleich", () => {
  it("names the block that is not in the massing BGF (repro of 233 vs ~269 m²)", () => {
    const a = baukoerperAbgleich({ buildings: [HAUS, CARPORT], parcel: PARZELLE, hauptFootprintM2: 116.28, hauptGeschosse: 2 });
    assert.equal(a.massing.bgfM2, 233);
    assert.equal(a.baufeld.anzahl, 2);
    assert.equal(a.baufeld.bgfM2, 269);
    assert.equal(a.hauptBlockId, "b1");
    assert.deepEqual(a.weitere.map((w) => [w.id, w.grundM2, w.geschosse, w.bgfM2]), [["b2", 36, 1, 36]]);
    assert.equal(a.abweichend, true);
    assert.equal(a.differenzM2, 36);
  });

  it("one block equal to the main body -> consistent", () => {
    const a = baukoerperAbgleich({ buildings: [HAUS], parcel: PARZELLE, hauptFootprintM2: 116.28, hauptGeschosse: 2 });
    assert.equal(a.abweichend, false);
    assert.deepEqual(a.weitere, []);
  });

  it("storeys differ -> deviation even with one block", () => {
    const a = baukoerperAbgleich({ buildings: [{ ...HAUS, floors: 3 }], parcel: PARZELLE, hauptFootprintM2: 116.28, hauptGeschosse: 2 });
    assert.equal(a.abweichend, true);
    assert.equal(a.hauptBlockId, "b1");
  });

  it("no blocks or no main body -> nothing to compare", () => {
    assert.equal(baukoerperAbgleich({ buildings: [], parcel: PARZELLE, hauptFootprintM2: 116, hauptGeschosse: 2 }).abweichend, false);
    assert.equal(baukoerperAbgleich({ buildings: [HAUS], parcel: PARZELLE, hauptFootprintM2: 0, hauptGeschosse: 0 }).abweichend, false);
  });
});

describe("polygonFlaechenJeTyp", () => {
  it("keeps building envelope and body footprint apart (was one 'Polygon-Fläche gesamt')", () => {
    const quadrat = (s) => [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }];
    const f = polygonFlaechenJeTyp([{ type: "baufeld", points: quadrat(16) }, { type: "footprint", points: quadrat(8) }], PARZELLE);
    assert.deepEqual(f, { baufeld: 400, footprint: 100, sonstige: 0 });
  });
});

describe("removing the carport block in Baufeld (follow-up decision)", () => {
  it("after the removal (the list filter removeBuilding commits) Baufeld BGF = Massing BGF = main body", () => {
    const vorher = [HAUS, CARPORT];
    const nachher = vorher.filter((b) => b.id !== "b2");
    const a = baukoerperAbgleich({ buildings: nachher, parcel: PARZELLE, hauptFootprintM2: 116.28, hauptGeschosse: 2 });
    assert.equal(a.abweichend, false);
    assert.equal(a.baufeld.bgfM2, 233);
    assert.equal(a.massing.bgfM2, 233);
    assert.equal(a.differenzM2, 0);
  });
});
