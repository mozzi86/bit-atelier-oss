// 108-03 follow-up: the hull slabs end at the insulation of the envelope build-up (deckenRand.js) — one polygon for 3D, IFC and quantities.
// Build-up "cavity" (aufbauten.js): Klinker 115 + Luft 40 + Dämmung 120 + KS 175 + Putz 15 → insulation 0.12 m. Footprint 11.40 × 10.20 →
// slab 11.16 × 9.96 = 111.15 m² instead of 116.28 m²; the base slab keeps the footprint.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { daemmstaerke_m, polygonEinruecken, deckenUmriss } from "@core/lib/bauteil/deckenRand.js";
import { compositeById, createBuildingModel } from "@core/lib/buildingModel";
import { synthHull } from "@core/lib/bimClassification";
import { EFH_108, efhModell } from "./fixtures/efh-108.js";

const nah = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≈ ${b}`);

describe("108-03 deckenRand", () => {
  it("insulation of the cavity build-up is 0.12 m; concrete wall 0; no build-up 0", () => {
    nah(daemmstaerke_m(compositeById("cavity")), 0.12, "cavity");
    nah(daemmstaerke_m(compositeById("single24")), 0, "single24");
    nah(daemmstaerke_m(null), 0, "none");
  });
  it("polygonEinruecken: rectangle inset by 0.12 on every side, winding independent; d ≤ 0 returns the same array", () => {
    const fp = EFH_108.footprintM.map((p) => ({ ...p }));
    const inn = polygonEinruecken(fp, 0.12);
    assert.deepEqual(inn, [{ x: -5.58, z: -4.98 }, { x: 5.58, z: -4.98 }, { x: 5.58, z: 4.98 }, { x: -5.58, z: 4.98 }]);
    const rev = polygonEinruecken([...fp].reverse(), 0.12);
    assert.deepEqual(rev[0], { x: -5.58, z: 4.98 });
    assert.equal(polygonEinruecken(fp, 0), fp);
  });
  it("createBuildingModel with the cavity envelope: storey slabs inset, base slab on the footprint; without build-up unchanged", () => {
    const m = efhModell({ wallComposite: "cavity" });
    const decke = m.slabs.find((s) => s.level === 0 && s.id === undefined);
    assert.deepEqual(decke.polygon[0], { x: -5.58, z: -4.98 });
    const boden = m.slabs.find((s) => s.id === "-1");
    assert.deepEqual(boden.polygon, EFH_108.footprintM);
    const ohne = efhModell();
    for (const s of ohne.slabs) assert.deepEqual(s.polygon, EFH_108.footprintM);
    assert.deepEqual(deckenUmriss(EFH_108.footprintM, compositeById("single24")), { polygon: EFH_108.footprintM, einzug_m: 0 });
  });
  it("synthHull: hull-slab area follows the inset polygon (3 ceilings × 111.15 m²), base slab the footprint", () => {
    const h = synthHull({ footprintM: EFH_108.footprintM, storeys: 2, storeyHeight: 2.9, untergeschosse: 1, geschosse: EFH_108.geschosse, envComposite: "cavity" });
    nah(h.find((x) => x.id === "hull-slab").mengen.area, 3 * 11.16 * 9.96, "ceilings");
    nah(h.find((x) => x.id === "hull-floor").mengen.area, 116.28, "base slab");
    const alt = synthHull({ footprintM: EFH_108.footprintM, storeys: 2, storeyHeight: 2.9, untergeschosse: 1, geschosse: EFH_108.geschosse });
    nah(alt.find((x) => x.id === "hull-slab").mengen.area, 3 * 116.28, "no build-up: footprint");
    void createBuildingModel;
  });
});

// 108-03 follow-up (user 23.11.2026, Musterhaus): monolithic masonry has no insulation layer — the slab ends behind a slab-edge shell
// (Deckenrandschale + Dämmstreifen). Build-up "Ziegel 36,5 dämmgefüllt": Außenputz 20 + Hochlochziegel dämmgefüllt 365 + Innenputz 15,
// deckenrand_m 0.12 → slab 11.40 − 2 × 0.12 = 11.16 m wide, as with the cavity wall.
describe("108-03 Deckenrandschale (monolithic masonry)", () => {
  const MONO = { id: "p-mono", name: "Ziegel 36,5 dämmgefüllt", deckenrand_m: 0.12, skins: [
    { name: "Außenputz", material: "kalkputz", thickness: 20 },
    { name: "Hochlochziegel dämmgefüllt", material: "hlz", thickness: 365, schicht: "Mauerwerk" },
    { name: "Innenputz", material: "gipsputz", thickness: 15 },
  ] };
  it("a filled brick is no insulation layer (the name says 'dämmgefüllt'), a real insulation layer still is", () => {
    nah(daemmstaerke_m(MONO), 0, "filled brick");
    nah(daemmstaerke_m({ skins: [{ name: "Ziegel mit Dämmfüllung", thickness: 365 }] }), 0, "brick with filling");
    nah(daemmstaerke_m({ skins: [{ name: "Holzfaserdämmplatte", thickness: 60 }] }), 0.06, "insulation board");
  });
  it("deckenUmriss takes the slab-edge shell of the build-up; an explicit shell wins over the insulation layers", () => {
    const u = deckenUmriss(EFH_108.footprintM, MONO);
    nah(u.einzug_m, 0.12, "shell");
    assert.deepEqual(u.polygon[0], { x: -5.58, z: -4.98 });
    nah(deckenUmriss(EFH_108.footprintM, { ...compositeById("cavity"), deckenrand_m: 0.08 }).einzug_m, 0.08, "explicit wins");
    nah(deckenUmriss(EFH_108.footprintM, { ...MONO, deckenrand_m: 0 }).einzug_m, 0, "0 = none");
    nah(deckenUmriss(EFH_108.footprintM, { ...MONO, deckenrand_m: 0.5 }).einzug_m, 0.4, "capped at the wall thickness");
  });
});

describe("108-03 follow-up: section and exposé read the inset slab", () => {
  it("schnittGrafik: with an inset the ceiling ends 0.12 m inside the outer face on both axes; without, it spans the footprint", async () => {
    const { schnittGrafik } = await import("@designer/lib/vektorPlan.js");
    const spanne = (/** @type {any} */ m, /** @type {"x"|"z"} */ achse) => {
      const decken = schnittGrafik({ model: m, storeyHeight: 2.9, achse }).elemente.filter((/** @type {any} */ e) => e.ebene === "decke");
      return decken.map((/** @type {any} */ e) => [Math.min(...e.pts.map((/** @type {any} */ p) => p.x)), Math.max(...e.pts.map((/** @type {any} */ p) => p.x))]);
    };
    const mit = spanne(efhModell({ wallComposite: "cavity" }), "x");
    assert.ok(mit.some(([a, b]) => Math.abs(a + 5.58) < 1e-6 && Math.abs(b - 5.58) < 1e-6), JSON.stringify(mit));
    assert.ok(mit.some(([a, b]) => Math.abs(a + 5.7) < 1e-6 && Math.abs(b - 5.7) < 1e-6), "base slab keeps the footprint");
    const mitB = spanne(efhModell({ wallComposite: "cavity" }), "z");
    assert.ok(mitB.some(([a, b]) => Math.abs(a + 4.98) < 1e-6 && Math.abs(b - 4.98) < 1e-6), JSON.stringify(mitB));
    for (const [a, b] of spanne(efhModell(), "x")) { nah(a, -5.7, "no inset from"); nah(b, 5.7, "no inset to"); }
  });
  it("huellDeckenBisAussen: true without build-up (picture leaves the slabs out), false with the inset", async () => {
    const { huellDeckenBisAussen } = await import("@designer/lib/exposeSzene.js");
    assert.equal(huellDeckenBisAussen(efhModell()), true);
    assert.equal(huellDeckenBisAussen(efhModell({ wallComposite: "cavity" })), false);
    assert.equal(huellDeckenBisAussen(null), false);
  });
});
