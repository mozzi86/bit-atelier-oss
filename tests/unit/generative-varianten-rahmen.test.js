// Generated variants respect the project (fix/projekt-daten-sync, issue 4).
// Repro (synthetic "Test-EFH", 695 m² plot, main body 116 m² x 2 storeys): the generator started from fixed
// tool values (4,500 m² living NUF, max. 10 storeys) and never capped the storeys — it produced 52–93
// units on 18–32 storeys, and "max. storeys" was only a failed check afterwards.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { variantenRahmen, erzeugeVarianten, STRATEGIEN } from "@designer/lib/generativeVarianten";

const EFH_STORE = { footArea: 116.28, storeys: 2, bgf: 232.56 };

describe("variantenRahmen — start values from the project", () => {
  it("old tool values without a building model", () => {
    const r = variantenRahmen({ metrics: { footArea: 0, storeys: 0, bgf: 0 } });
    assert.equal(r.residentialNUF, 4500);
    assert.equal(r.maxFloors, 10);
    assert.equal(r.wohneinheitenFest, null);
  });
  it("with a building model: NUF = BGF x efficiency, max. storeys = storeys of the model", () => {
    const r = variantenRahmen({ metrics: EFH_STORE, efficiency: 0.8 });
    assert.equal(r.residentialNUF, 186);
    assert.equal(r.maxFloors, 2);
  });
  it("single-family workshop type -> exactly 1 unit; a hand value wins", () => {
    assert.equal(variantenRahmen({ metrics: EFH_STORE, werkstattTyp: "efh" }).wohneinheitenFest, 1);
    assert.equal(variantenRahmen({ metrics: EFH_STORE, werkstattTyp: "efh", wohneinheitenHand: 2 }).wohneinheitenFest, 2);
    assert.equal(variantenRahmen({ metrics: EFH_STORE, werkstattTyp: "mittelflur" }).wohneinheitenFest, null);
  });
});

describe("erzeugeVarianten — constraints are kept", () => {
  const basis = { siteArea: 695, efficiency: 0.8, parkKey: 1, gfzLimit: 1.2, grzLimit: null };
  it("repro: the old defaults on an EFH plot gave towers (documented numbers)", () => {
    const v = erzeugeVarianten({ ...basis, residentialNUF: 4500, maxFloors: Infinity, wohneinheitenFest: null });
    assert.ok(Math.max(...v.map((x) => x.floors)) >= 18);
  });
  it("storeys never exceed max. storeys", () => {
    const v = erzeugeVarianten({ ...basis, residentialNUF: 4500, maxFloors: 10, wohneinheitenFest: null });
    assert.ok(v.every((x) => x.floors <= 10), JSON.stringify(v.map((x) => x.floors)));
  });
  it("EFH frame: 2 storeys, 1 unit in every variant", () => {
    const r = variantenRahmen({ metrics: EFH_STORE, werkstattTyp: "efh" });
    const v = erzeugeVarianten({ ...basis, residentialNUF: r.residentialNUF, maxFloors: r.maxFloors, wohneinheitenFest: r.wohneinheitenFest });
    assert.equal(v.length, STRATEGIEN.length);
    for (const x of v) {
      assert.ok(x.floors <= 2);
      assert.equal(x.units, 1);
      assert.ok(Math.abs(x.avg - 186) < 1);
    }
  });
});
