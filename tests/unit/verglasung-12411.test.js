// 124-11 (W-1118-20): glazing Ug/Uw/g as a project default, overridable per opening — the one reader (verglasungVon), the IFC
// property set (only once set: byte-identical otherwise) and the model import of the project field.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBuildingModel } from "@core/lib/buildingModel";
import { VERGLASUNG_STANDARD, projektVerglasung, verglasungVon, verglasungGesetzt } from "@core/lib/bauteil/verglasung.js";
import { STUDIO_WERTE } from "@core/lib/abgleich/modellAbgleich.js";
import { exportIFC } from "@designer/lib/ifcExport";
import { studioWerteAusDatensatz, studioPatch } from "@designer/lib/studioLaden";
import fs from "node:fs";
import { modellPruefen, importPatch } from "../../packages/nova-core/src/lib/bauteil/modellImport.js";

const FIXTURE = JSON.parse(fs.readFileSync(new URL("./fixtures/efh-108-import.json", import.meta.url), "utf8"));

describe("124-11 Verglasung je Projekt und je Fenster", () => {
  it("Vorgabe ohne Projektwert = Dreifachverglasung Ug 0,6 / Uw 0,8 / g 0,50", () => {
    assert.deepEqual(VERGLASUNG_STANDARD, { ug: 0.6, uw: 0.8, g: 0.5 });
    const v = verglasungVon({ kind: "window", typeId: "single" }, null);
    assert.deepEqual([v.ug, v.uw, v.g], [0.6, 0.8, 0.5]);
    assert.deepEqual(v.quelle, { ug: "standard", uw: "standard", g: "standard" });
  });

  it("Projektvorgabe gilt feldweise, ungültige Werte fallen durch", () => {
    const p = projektVerglasung({ ug: 0.5, g: 0.45, uw: "x" });
    assert.deepEqual([p.ug, p.uw, p.g], [0.5, 0.8, 0.45]);
    assert.deepEqual(p.quelle, { ug: "projekt", uw: "standard", g: "projekt" });
    assert.equal(projektVerglasung({ g: 1.5 }).g, 0.5); // g above 1 is no g-value
    assert.equal(projektVerglasung({ ug: 0 }).ug, 0.6);
    assert.equal(projektVerglasung({ ug: 12 }).ug, 0.6); // above MAX_U_GLAS: typo
    assert.equal(projektVerglasung("kaputt").ug, 0.6);
  });

  it("Wert am Fenster gewinnt; Uw ist das Steckbrief-Feld u_wert", () => {
    const v = verglasungVon({ kind: "window", ug: 0.7, u_wert: 0.95, g: 0.6 }, { ug: 0.5, uw: 0.7, g: 0.4 });
    assert.deepEqual([v.ug, v.uw, v.g], [0.7, 0.95, 0.6]);
    assert.deepEqual(v.quelle, { ug: "oeffnung", uw: "oeffnung", g: "oeffnung" });
    const nurG = verglasungVon({ kind: "window", g: 0.35 }, { ug: 0.5 });
    assert.deepEqual([nurG.ug, nurG.uw, nurG.g], [0.5, 0.8, 0.35]);
  });

  it("verglasungGesetzt: nur wenn irgendwo ein Wert steht", () => {
    assert.equal(verglasungGesetzt({ kind: "window" }, null), false);
    assert.equal(verglasungGesetzt({ kind: "window" }, {}), false);
    assert.equal(verglasungGesetzt({ kind: "window" }, { g: 0.5 }), true);
    assert.equal(verglasungGesetzt({ kind: "window", ug: 0.6 }, null), true);
  });

  it("Projektvorgabe ist ein abgeglichener Studio-Wert, wird geladen und additiv gespeichert", () => {
    assert.ok(Object.keys(STUDIO_WERTE).includes("verglasung"));
    assert.deepEqual(studioWerteAusDatensatz({ verglasung: { ug: 0.5 } }).verglasung, { ug: 0.5 });
    assert.equal(studioWerteAusDatensatz({}).verglasung, null);
    const hatte = { verschneidung: false, dachIfc: false, treppen: false, gauben: false, notizen: false };
    const basis = studioWerteAusDatensatz({});
    assert.ok(!("verglasung" in studioPatch(basis, "p", hatte).patch), "a record that never had the field stays without");
    assert.deepEqual(studioPatch({ ...basis, verglasung: { g: 0.4 } }, "p", hatte).patch.verglasung, { g: 0.4 });
    assert.deepEqual(studioPatch({ ...basis, verglasung: {} }, "p", hatte).patch.verglasung, {}, "emptied: the removal is written");
  });

  it("Modell-Import: verglasung ist ein bekanntes Feld, wird geprüft und in den Datensatz übernommen", () => {
    const gut = modellPruefen({ ...structuredClone(FIXTURE), verglasung: { ug: 0.5, uw: 0.7, g: 0.45 } });
    assert.equal(gut.ok, true, JSON.stringify(gut.fehler));
    assert.deepEqual(gut.warnungen.filter((/** @type {any} */ w) => w.pfad === "verglasung"), []);
    assert.deepEqual(importPatch(gut.normalisiert, "p-test").verglasung, { ug: 0.5, uw: 0.7, g: 0.45 });
    const schlecht = modellPruefen({ ...structuredClone(FIXTURE), verglasung: { ug: -1, g: 2 } });
    assert.equal(schlecht.ok, false);
    assert.deepEqual(schlecht.fehler.map((/** @type {any} */ f) => f.pfad).filter((/** @type {string} */ p) => p.startsWith("verglasung")).sort(), ["verglasung.g", "verglasung.ug"]);
  });

  it("IFC: ohne Verglasungswerte bytegleich; mit Projektvorgabe Pset_BIT_Verglasung je Fenster, nicht an Türen", () => {
    const model = createBuildingModel({ footprintM: null, storeys: 1, storeyHeight: 3 });
    const opts = {
      customWalls: [{ a: { x: 0, z: 0 }, b: { x: 8, z: 0 }, level: 0, height: 3, _idx: 1 }],
      customWindows: [{ kind: "window", typeId: "single", u: 2, wallIdx: 1, _idx: 3 }, { kind: "door", typeId: "single", u: 6, wallIdx: 1, _idx: 4 }],
    };
    const ohne = exportIFC(model, opts);
    assert.equal(exportIFC(model, { ...opts, verglasung: null }), ohne);
    assert.doesNotMatch(ohne, /Pset_BIT_Verglasung/);
    const mit = exportIFC(model, { ...opts, verglasung: { ug: 0.5, uw: 0.7, g: 0.45 } });
    assert.equal((mit.match(/'Pset_BIT_Verglasung'/g) || []).length, 1);
    assert.match(mit, /'Ug',\$,IFCTHERMALTRANSMITTANCEMEASURE\(0\.5/);
    assert.match(mit, /'Uw',\$,IFCTHERMALTRANSMITTANCEMEASURE\(0\.7/);
    assert.match(mit, /'g',\$,IFCNORMALISEDRATIOMEASURE\(0\.45/);
    assert.match(mit, /'Ug_Quelle',\$,IFCLABEL\('Projektvorgabe'\)/);
    // a value on the window alone also writes the set (the rest from the triple-glazing default)
    const eigen = exportIFC(model, { ...opts, customWindows: [{ ...opts.customWindows[0], g: 0.3 }] });
    assert.match(eigen, /'g_Quelle',\$,IFCLABEL\('Fenster'\)/);
    assert.match(eigen, /'Ug_Quelle',\$,IFCLABEL\('Vorgabe Dreifachverglasung \(Annahme\)'\)/);
  });
});
