// Generative variants: storeys from the project, typology-dependent strategies (run-B review, finding 2).
// Repro (synthetic "Test-EFH-B", plot 680 m², main body 116 m² x 2 storeys + KG, 1 dwelling): max. storeys 2, but 3 of 4
// variants computed 1 storey (footprint = GRZ target x plot ≥ BGF), and the strategies were named "Kompakter Hochpunkt",
// "Urbaner Block", "Maximale Dichte" — names for blocks of flats, not for a single-family house.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { variantenRahmen, erzeugeVarianten, strategienFuer, grundrissFuerVariante, STRATEGIEN, STRATEGIEN_EFH } from "@designer/lib/generativeVarianten";
import { polygonAreaM } from "@core/lib/useBuildingProgram";

const EFH_STORE = { footArea: 116.28, storeys: 2, bgf: 232.56 };
const basis = { siteArea: 680, efficiency: 0.8, parkKey: 1, gfzLimit: 1.2, grzLimit: null };
const efhVarianten = (extra = {}) => {
  const r = variantenRahmen({ metrics: EFH_STORE, typologie: "efh" });
  return erzeugeVarianten({ ...basis, residentialNUF: r.residentialNUF, maxFloors: r.maxFloors, wohneinheitenFest: r.wohneinheitenFest,
    zielGeschosse: r.zielGeschosse, typologie: r.typologie, ...extra });
};

describe("variantenRahmen — storeys and typology from the project", () => {
  it("zielGeschosse = storeys of the building model", () => {
    assert.equal(variantenRahmen({ metrics: EFH_STORE }).zielGeschosse, 2);
  });
  it("without a model no target", () => {
    assert.equal(variantenRahmen({ metrics: { footArea: 0, storeys: 0, bgf: 0 } }).zielGeschosse, null);
  });
  it("effective typology: project > workshop type efh > 1 fixed dwelling", () => {
    assert.equal(variantenRahmen({ metrics: EFH_STORE, typologie: "mfh", werkstattTyp: "efh" }).typologie, "mfh");
    assert.equal(variantenRahmen({ metrics: EFH_STORE, werkstattTyp: "efh" }).typologie, "efh");
    assert.equal(variantenRahmen({ metrics: EFH_STORE, wohneinheitenHand: 1 }).typologie, "efh");
    assert.equal(variantenRahmen({ metrics: EFH_STORE }).typologie, null);
  });
});

describe("strategienFuer", () => {
  it("EFH gets house strategies, MFH and unknown keep the existing ones", () => {
    assert.equal(strategienFuer("efh"), STRATEGIEN_EFH);
    assert.equal(strategienFuer("mfh"), STRATEGIEN);
    assert.equal(strategienFuer(null), STRATEGIEN);
  });
  it("no flat-block names for a house", () => {
    const namen = STRATEGIEN_EFH.map((s) => s.name).join(" | ");
    assert.doesNotMatch(namen, /Hochpunkt|Urbaner Block|Maximale Dichte|Familienhöfe/);
    assert.match(namen, /Stadtvilla/);
    assert.match(namen, /Satteldach/);
    assert.match(namen, /L-Form/);
  });
});

describe("erzeugeVarianten — EFH", () => {
  it("repro fixed: every variant has the 2 storeys of the project", () => {
    const v = efhVarianten();
    assert.deepEqual(v.map((x) => x.floors), v.map(() => 2), JSON.stringify(v.map((x) => [x.key, x.floors])));
  });
  it("names are EFH strategies, 1 dwelling, BGF above ground = model", () => {
    const v = efhVarianten();
    assert.deepEqual(v.map((x) => x.key), STRATEGIEN_EFH.map((s) => s.key));
    for (const x of v) { assert.equal(x.units, 1); assert.ok(Math.abs(x.bgf - 232.5) < 1, String(x.bgf)); }
  });
  it("no justification when the storeys match the project", () => {
    for (const x of efhVarianten()) assert.equal(x.begruendung, null);
  });
  it("a lower max. storeys caps and is justified on the card", () => {
    const v = efhVarianten({ maxFloors: 1 });
    for (const x of v) {
      assert.equal(x.floors, 1);
      assert.match(x.begruendung, /1 Geschoss statt 2/);
      assert.match(x.begruendung, /Max\. Gesch/);
    }
  });
});

describe("erzeugeVarianten — MFH keeps its strategies, deviations are justified", () => {
  it("MFH: existing strategy keys", () => {
    const v = erzeugeVarianten({ ...basis, siteArea: 3500, residentialNUF: 4500, maxFloors: 6, zielGeschosse: 5, typologie: "mfh" });
    assert.deepEqual(v.map((x) => x.key), STRATEGIEN.map((s) => s.key));
    for (const x of v) {
      if (x.floors !== 5) assert.match(String(x.begruendung), /statt 5/);
      else assert.equal(x.begruendung, null);
    }
  });
});

describe("grundrissFuerVariante", () => {
  it("rectangle and L-shape keep the variant footprint area", () => {
    for (const x of efhVarianten()) {
      const fp = grundrissFuerVariante(x);
      assert.ok(Math.abs(polygonAreaM(fp) - x.footprint) < 0.5, `${x.key}: ${polygonAreaM(fp)} vs ${x.footprint}`);
    }
    const l = efhVarianten().find((x) => x.form === "l");
    assert.ok(l, "an L-shaped strategy exists");
    assert.equal(grundrissFuerVariante(l).length, 6);
  });
});
