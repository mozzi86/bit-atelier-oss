// Unit tests of modellBlaetter.js (page "Pläne", 23.12.2026): the sheet list of the plan set without drawing. Synthetic house only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hatModell, modellBlaetter, ausschnittBlaetter } from "@designer/lib/modellBlaetter.js";
import { ANSICHT_NAMEN } from "@designer/lib/ansichtGrafik.js";

const UMRISS = [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }];
const HAUS = { footprintM: UMRISS, storeys: 2, storeyHeight: 2.9, untergeschosse: 1,
  geschosse: [{ level: -1, name: "KG", hoehe_m: 2.75 }, { level: 0, name: "EG", hoehe_m: 2.9 }, { level: 1, name: "DG", hoehe_m: 2.6 }] };

test("KG/EG/DG: 11 Blätter in der Reihenfolge des Plansatzes, durchnummeriert", () => {
  const b = modellBlaetter(HAUS);
  assert.deepEqual(b.map((x) => x.titel), ["Grundriss KG", "Grundriss EG", "Grundriss DG", "Schnitt A-A", "Schnitt B-B",
    "Ansicht Süd", "Ansicht Ost", "Ansicht Nord", "Ansicht West", "Isometrie", "Exposé"]);
  assert.deepEqual(b.map((x) => x.nr), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(b.slice(0, 3).map((x) => x.level), [-1, 0, 1]);
  assert.equal(new Set(b.map((x) => x.schluessel)).size, 11);
});

test("ein Geschoss: 9 Blätter; ohne Geschosszahl gilt die Vorgabe des Programms (4)", () => {
  assert.equal(modellBlaetter({ footprintM: UMRISS, storeys: 1 }).length, 9);
  assert.equal(modellBlaetter({ footprintM: UMRISS }).length, 12);
});

test("ohne Modell keine Blätter — auch nicht für einen Datensatz, der nur Fachlayer trägt", () => {
  for (const m of [null, undefined, {}, { storeys: 3, bauteilblatt_layer: { blaetter: [{ id: "a" }] } }, { footprintM: [], customWalls: [] }]) {
    assert.equal(hatModell(m), false);
    assert.deepEqual(modellBlaetter(m), []);
  }
});

test("gezeichnete Fläche oder Wand genügt; ein Baufeld ist kein Gebäude", () => {
  const punkte = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }];
  assert.equal(hatModell(null, { designated_areas: [{ points: punkte }] }), true);
  assert.equal(modellBlaetter(null, { designated_areas: [{ type: "footprint", points: punkte }] }).length, 12);
  assert.equal(hatModell(null, { designated_areas: [{ type: "baufeld", points: punkte }] }), false);
  assert.equal(hatModell({ customWalls: [{ a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, level: 0 }] }), true);
});

test("Ansichten heißen wie im Studio; ohne DXF steht ein Grund dabei", () => {
  const b = modellBlaetter(HAUS);
  for (const x of b.filter((y) => y.art === "ansicht")) assert.equal(x.titel, ANSICHT_NAMEN[/** @type {"sued"} */ (x.richtung)]);
  for (const x of b) assert.equal(!!x.dxfGrund, x.formate.dxf === null, x.titel);
});

test("die Eingabe bleibt unverändert", () => {
  const vorher = JSON.stringify(HAUS);
  modellBlaetter(HAUS);
  assert.equal(JSON.stringify(HAUS), vorher);
});

test("Ausschnitte: nur 2D, mit Namen", () => {
  const layer = { ausschnitte: [{ id: "v1", name: "EG Bad", type: "grundriss", level: 0, scale: 50 }, { id: "v2", name: "Blick", type: "3d" }, { id: "v3", name: "Treppe", type: "schnitt" }] };
  assert.deepEqual(ausschnittBlaetter({ ansicht_layer: layer }).map((a) => [a.id, a.titel, a.typ]), [["v1", "EG Bad", "grundriss"], ["v3", "Treppe", "schnitt"]]);
  assert.deepEqual(ausschnittBlaetter(null), []);
});
