// Wohnungs-Werkstatt vs the project's dwellings (fix/projekt-daten-sync, issue 3).
// Repro (synthetic "Test-EFH", 11.40 x 10.20 m, 2 storeys): without a stored workshop layer the workshop starts
// with WERKSTATT_DEFAULT.typ "mittelflur" and the three standard types — it tessellates a single-family house
// into several small units. Nothing compared it with the dwellings the project declares.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tesseliere } from "@designer/lib/tesselierung";
import { WERKSTATT_DEFAULT } from "@designer/lib/werkstattDefaults";
import { eindeutigeWEs } from "@designer/lib/keller";
import { werkstattProjektAbgleich } from "@designer/lib/werkstattProjektAbgleich";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const weZahl = (typ) => eindeutigeWEs(tesseliere({ footprintM: FP, storeys: 2, typ, einheiten: WERKSTATT_DEFAULT.einheiten, raumzonen: true }).weListe).length;

describe("workshop on a single-family body", () => {
  it("repro: the default type splits the house into several units", () => {
    assert.equal(WERKSTATT_DEFAULT.typ, "mittelflur");
    assert.ok(weZahl("mittelflur") > 1, String(weZahl("mittelflur")));
  });
  it("type 'efh' gives exactly one unit", () => {
    assert.equal(weZahl("efh"), 1);
  });
});

describe("werkstattProjektAbgleich", () => {
  it("project declares 1 dwelling, workshop has 4 -> deviation, suggests 'efh'", () => {
    const a = werkstattProjektAbgleich({ typ: "mittelflur", weAnzahl: 4, wohneinheitenProjekt: 1 });
    assert.deepEqual(a, { abweichend: true, projekt: 1, werkstatt: 4, vorschlagTyp: "efh" });
  });
  it("project declares 3, workshop 4 -> deviation without a type suggestion", () => {
    assert.deepEqual(werkstattProjektAbgleich({ typ: "mittelflur", weAnzahl: 4, wohneinheitenProjekt: 3 }), { abweichend: true, projekt: 3, werkstatt: 4, vorschlagTyp: null });
  });
  it("nothing declared or equal -> no deviation", () => {
    assert.equal(werkstattProjektAbgleich({ typ: "mittelflur", weAnzahl: 4, wohneinheitenProjekt: null }).abweichend, false);
    assert.equal(werkstattProjektAbgleich({ typ: "efh", weAnzahl: 1, wohneinheitenProjekt: 1 }).abweichend, false);
  });
});
