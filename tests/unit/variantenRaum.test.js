// Plan 2030 A3 — variant space and Pareto front.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { erzeugeVarianten, raumprogrammAusVariante, variantenId } from "../../packages/nova-designer/src/lib/generativeVarianten.js";
import { variantenRaster, paretoFront, RAUM_ZIELE } from "../../packages/nova-designer/src/lib/variantenRaum.js";

const p = { siteArea: 6000, residentialNUF: 4500, efficiency: 0.8, parkKey: 1, gfzLimit: 1.2, grzLimit: 0.4, maxFloors: 8 };

describe("variantenRaum", () => {
  const basis = erzeugeVarianten(p);
  const raster = variantenRaster(basis, { ...p, storeyHeight_m: 3 });
  it("many variants per strategy (up to 5 GRZ × 3 efficiencies, equal bodies once)", () => {
    assert.ok(raster.length > basis.length * 3 && raster.length <= basis.length * 15);
    assert.equal(new Set(raster.map((v) => v.id)).size, raster.length);
  });
  it("the body is the checked BGF: footprint × storeys = BGF, no doubles, GRZ text = checked GRZ (finding A-1)", () => {
    for (const q of [{ ...p, siteArea: 1000, residentialNUF: 800, wohneinheitenFest: 10, gfzLimit: 1, grzLimit: null, maxFloors: 3 },
      { ...p, siteArea: 3500, residentialNUF: 600, wohneinheitenFest: 8, grzLimit: null }, { ...p, siteArea: 3500, gfzLimit: 1.7, grzLimit: null }]) {
      const r = variantenRaster(erzeugeVarianten(q), q);
      for (const v of r) {
        assert.ok(Math.abs(v.footprint * v.floors - v.bgf) <= v.floors / 2 + 1e-9, `${v.id}: ${v.footprint} × ${v.floors} != ${v.bgf}`);
        if (v.zulaessig) assert.ok((v.footprint * v.floors) / q.siteArea <= q.gfzLimit + v.floors / 2 / q.siteArea + 1e-9);
        assert.ok(v.parameter.startsWith(`GRZ ${v.check.grz.toFixed(2).replace(".", ",")},`), v.parameter);
      }
      assert.equal(new Set(r.map((v) => [v.key, v.footprint, v.floors, v.werte.effizienz].join("|"))).size, r.length);
    }
  });
  it("taking over a grid variant stores the efficiency it was sized with (finding A-6)", () => {
    const eff = { parkKey: 1, siteArea: p.siteArea, efficiency: 0.8 };
    for (const v of raster) {
      const s = raumprogrammAusVariante(v, eff);
      const wohnen = s.items.find((i) => i.use === "wohnen");
      assert.ok(v.parameter.endsWith(`Effizienz ${s.efficiency.toFixed(2).replace(".", ",")}`));
      assert.ok(Math.abs((v.avg * wohnen.count) / s.efficiency - v.bgf) < 1e-6 * v.bgf);
    }
    assert.ok(raster.some((v) => raumprogrammAusVariante(v, eff).efficiency === 0.85));
    assert.equal(raumprogrammAusVariante(basis[0], eff).efficiency, 0.8);
    assert.notEqual(variantenId(raster[0]), variantenId(basis[0]));
  });
  it("front only admissible, no variant on it dominated", () => {
    const f = paretoFront(raster);
    assert.ok(f.length >= 1 && f.length < raster.length);
    assert.ok(f.every((v) => v.zulaessig && v.warum));
    for (const a of f) for (const b of f) {
      if (a === b) continue;
      const allesBesser = RAUM_ZIELE.every((z) => (z.richtung === "hoch" ? a.werte[z.key] >= b.werte[z.key] : a.werte[z.key] <= b.werte[z.key]));
      const strikt = RAUM_ZIELE.some((z) => a.werte[z.key] !== b.werte[z.key]);
      assert.ok(!(allesBesser && strikt), `${a.id} dominates ${b.id}`);
    }
  });
  it("houses vary proportion and storeys", () => {
    const b = erzeugeVarianten({ ...p, residentialNUF: 160, wohneinheitenFest: 1, typologie: "efh", zielGeschosse: 2, grzLimit: null, siteArea: 600 });
    const r = variantenRaster(b, { ...p, siteArea: 600, grzLimit: null, storeyHeight_m: 2.8 });
    assert.equal(r.length, b.length * 5 * 3 * 3);
    assert.ok(paretoFront(r).length >= 1);
  });
});
