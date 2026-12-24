// Unit-Tests für packages/nova-designer/src/lib/nordwinkel.js (75-06 Task 6,
// D-P75-05): Vorrang Layer > Projekt > 0; 0 gilt als GESETZT; kein NaN nach
// außen. Die Bestandsfelder (raumklima/schallschutz/werkstatt) werden nur
// gelesen — dieser Test prüft die Auflösung, nicht die Persistenz.
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { nordwinkelEingabe, nordwinkelFuer } from "@designer/lib/nordwinkel";
import { WERKSTATT_DEFAULT } from "@designer/lib/werkstattDefaults";
import { mfhVorschlag } from "@designer/lib/mfhModell";

describe("nordwinkelFuer (D-P75-05)", () => {
  it("Layer-Wert gewinnt über den Projektwert", () => {
    assert.deepEqual(nordwinkelFuer({ projekt: 12, layer: 30 }), { winkel: 30, quelle: "layer" });
  });

  it("ohne Layer gilt der Projektwert", () => {
    assert.deepEqual(nordwinkelFuer({ projekt: 12, layer: null }), { winkel: 12, quelle: "projekt" });
    assert.deepEqual(nordwinkelFuer({ projekt: 12 }), { winkel: 12, quelle: "projekt" });
  });

  it("Layer 0 ist GESETZT, nicht leer", () => {
    assert.deepEqual(nordwinkelFuer({ projekt: 12, layer: 0 }), { winkel: 0, quelle: "layer" });
  });

  it("ohne alles → 0/default", () => {
    assert.deepEqual(nordwinkelFuer({}), { winkel: 0, quelle: "default" });
    assert.deepEqual(nordwinkelFuer(), { winkel: 0, quelle: "default" });
  });

  it("Müll-Eingaben ergeben nie NaN", () => {
    assert.deepEqual(nordwinkelFuer({ projekt: "abc" }), { winkel: 0, quelle: "default" });
    assert.deepEqual(nordwinkelFuer({ projekt: 12, layer: "quatsch" }), { winkel: 12, quelle: "projekt" });
    assert.deepEqual(nordwinkelFuer({ projekt: NaN, layer: undefined }), { winkel: 0, quelle: "default" });
  });
});

describe("project angle without an angle of the workshop (plan2030 A-10)", () => {
  const programm = { footprintM: [{ x: -12, z: -7 }, { x: 12, z: -7 }, { x: 12, z: 7 }, { x: -12, z: 7 }], storeys: 3, storeyHeight: 3, geschosse: null };

  it("the workshop default is not an entered angle, so the project's applies", () => {
    assert.deepEqual(nordwinkelFuer({ projekt: 30, layer: WERKSTATT_DEFAULT.nordwinkel }), { winkel: 30, quelle: "projekt" });
  });

  it("an empty field stays empty, a typed 0 stays 0", () => {
    assert.equal(nordwinkelEingabe(""), null);
    assert.equal(nordwinkelEingabe(undefined), null);
    assert.equal(nordwinkelEingabe("0"), 0);
    assert.equal(nordwinkelEingabe("-15"), -15);
  });

  it("the multi-family proposal computes with the project angle and does not store one", () => {
    const vorschlag = (nordwinkel, layer) => mfhVorschlag({ programm, satz: { werkstatt_layer: { regeln: { himmelsrichtung: true }, ...layer } }, nordwinkel });
    assert.equal(vorschlag(90, {}).patch.werkstatt_layer.nordwinkel, null);
    const seiten = (v) => v.wohnungen.map((w) => w.orientierung);
    assert.notDeepEqual(seiten(vorschlag(90, {})), seiten(vorschlag(0, {})));
    assert.deepEqual(seiten(vorschlag(90, {})), seiten(vorschlag(0, { nordwinkel: 90 })));
    assert.equal(vorschlag(90, { nordwinkel: 0 }).patch.werkstatt_layer.nordwinkel, 0); // entered: stays and wins
  });
});
