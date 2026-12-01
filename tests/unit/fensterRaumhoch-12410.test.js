// 124-10 (W-1118-04): window type "raumhoch mit Festverglasung unten" — type table, fall-protection height (BayBO Art. 36 Abs. 4:
// 0.90 m, from 12 m fall height 1.10 m), transom height, and the IFC (PartitioningType + Pset_BIT_Absturzsicherung); other windows unchanged.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBuildingModel, WINDOW_TYPES, windowTypeById } from "@core/lib/buildingModel";
import { absturzHoeheStandard, festverglasungUnten, istFestverglasungUnten, ABSTURZ_HOEHE_BIS_12_M, ABSTURZ_HOEHE_UEBER_12_M } from "@core/lib/bauteil/verglasung.js";
import { oeffnungsMasse } from "@core/lib/bauteil/oeffnungen.js";
import { exportIFC } from "@designer/lib/ifcExport";

const FEST = { kind: "window", typeId: "raumhochFest", u: 3, wallIdx: 1, _idx: 3 };

describe("124-10 Fenstertyp raumhoch mit Festverglasung unten", () => {
  it("Typ steht in der Bibliothek, raumhoch ab Boden, mit Kennzeichen festUnten", () => {
    const ty = /** @type {any} */ (windowTypeById("raumhochFest"));
    assert.equal(ty.id, "raumhochFest");
    assert.equal(ty.sill, 0);
    assert.ok(ty.h >= 2.3);
    assert.equal(ty.festUnten, true);
    assert.equal(WINDOW_TYPES.filter((/** @type {any} */ t) => t.festUnten).length, 1);
  });

  it("Absturzsicherung: 0,90 m bis 12 m Absturzhöhe, darüber 1,10 m", () => {
    assert.equal(absturzHoeheStandard(0), ABSTURZ_HOEHE_BIS_12_M);
    assert.equal(absturzHoeheStandard(12), 0.9);
    assert.equal(absturzHoeheStandard(12.01), ABSTURZ_HOEHE_UEBER_12_M);
    assert.equal(absturzHoeheStandard(null), 0.9);
  });

  it("nur der neue Typ hat eine Festverglasung (kein Rückfall auf den ersten Typ)", () => {
    assert.equal(istFestverglasungUnten(FEST), true);
    assert.equal(istFestverglasungUnten({ kind: "window", typeId: "french" }), false);
    assert.equal(istFestverglasungUnten({ kind: "window", typeId: "gibtsnicht" }), false);
    assert.equal(istFestverglasungUnten({ kind: "door", typeId: "raumhochFest" }), false);
    assert.equal(festverglasungUnten({ kind: "window", typeId: "single" }, { h: 1.4 }, 0), null);
  });

  it("Riegel auf Absturzhöhe; eigener Wert je Fenster gewinnt; Vorgabe folgt der Absturzhöhe", () => {
    const m = oeffnungsMasse(FEST);
    const std = /** @type {any} */ (festverglasungUnten(FEST, m, 3));
    assert.deepEqual([std.absturzhoehe_m, std.riegel_m, std.quelle, std.norm], [0.9, 0.9, "standard", "DIN 18008-4"]);
    const hoch = /** @type {any} */ (festverglasungUnten(FEST, m, 15));
    assert.equal(hoch.absturzhoehe_m, 1.1);
    const eigen = /** @type {any} */ (festverglasungUnten({ ...FEST, absturzhoehe: 1.0 }, m, 15));
    assert.deepEqual([eigen.absturzhoehe_m, eigen.quelle], [1.0, "oeffnung"]);
    // a transom must lie inside the element (5 cm frame): an element lower than the protection height has none
    assert.equal(/** @type {any} */ (festverglasungUnten({ ...FEST, height: 0.9 }, oeffnungsMasse({ ...FEST, height: 0.9 }), 0)).riegel_m, null);
    // invalid own values fall back to the default
    assert.equal(/** @type {any} */ (festverglasungUnten({ ...FEST, absturzhoehe: "x" }, m, 0)).quelle, "standard");
  });

  it("IFC: Fenster mit Riegel = DOUBLE_PANEL_HORIZONTAL + Pset_BIT_Absturzsicherung; andere Fenster unverändert", () => {
    const model = createBuildingModel({ footprintM: null, storeys: 1, storeyHeight: 3 });
    const wand = { a: { x: 0, z: 0 }, b: { x: 6, z: 0 }, level: 0, height: 3, _idx: 1 };
    const ifc = exportIFC(model, { customWalls: [wand], customWindows: [FEST] });
    const fenster = ifc.split("\n").filter((l) => l.includes("=IFCWINDOW("));
    assert.equal(fenster.length, 1);
    assert.match(fenster[0], /,\.WINDOW\.,\.DOUBLE_PANEL_HORIZONTAL\.,\$\);$/);
    assert.match(ifc, /'Pset_BIT_Absturzsicherung'/);
    assert.match(ifc, /'Absturzsicherung_Hoehe',\$,IFCREAL\(0\.9/);
    assert.match(ifc, /DIN 18008-4 Kategorie A/);
    const normal = exportIFC(model, { customWalls: [wand], customWindows: [{ ...FEST, typeId: "single" }] });
    assert.match(normal.split("\n").find((l) => l.includes("=IFCWINDOW(")) || "", /,\$,\$,\$\);$/);
    assert.doesNotMatch(normal, /Pset_BIT_Absturzsicherung/);
  });
});
