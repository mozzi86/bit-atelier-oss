// 115-09: helpers of the ordered BIM studio header (house summary, storey step, tool groups).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hausZusammenfassung, geschossSchritt, WERKZEUG_GRUPPEN } from "@designer/lib/studioLeiste.js";

test("house summary: storeys, basements, roof with pitch", () => {
  assert.equal(hausZusammenfassung({ storeys: 2, untergeschosse: 1, dachform: "sattel", dachneigung: 42 }), "2 Geschosse · 1 UG · Satteldach 42°");
  assert.equal(hausZusammenfassung({ storeys: 1, dachform: "flach", dachneigung: 30 }), "1 Geschoss · Flachdach");
  assert.equal(hausZusammenfassung({ storeys: 3, untergeschosse: 0, dachform: "walm", dachneigung: 27.6 }), "3 Geschosse · Walmdach 28°");
});

test("house summary: unknown roof form and missing values fall back", () => {
  assert.equal(hausZusammenfassung({ storeys: 0, dachform: "kuppel" }), "1 Geschoss · Flachdach");
  assert.equal(hausZusammenfassung(/** @type {any} */ (null)), "1 Geschoss · Flachdach");
});

test("house summary goes through the translation function", () => {
  const en = /** @type {Record<string, string>} */ ({ Geschosse: "storeys", UG: "basement", Pultdach: "mono-pitch roof" });
  assert.equal(hausZusammenfassung({ storeys: 2, untergeschosse: 1, dachform: "pult", dachneigung: 10 }, (s) => en[s] ?? s), "2 storeys · 1 basement · mono-pitch roof 10°");
});

test("storey step: up, down, ends, clamping", () => {
  const ebenen = [{ level: -1 }, { level: 0 }, { level: 1 }];
  assert.equal(geschossSchritt(ebenen, 0, 1), 1);
  assert.equal(geschossSchritt(ebenen, 0, -1), -1);
  assert.equal(geschossSchritt(ebenen, 1, 1), null);
  assert.equal(geschossSchritt(ebenen, -1, -1), null);
  assert.equal(geschossSchritt(ebenen, 5, -1), 0, "a level above the list counts as the top storey");
  assert.equal(geschossSchritt([], 0, 1), null);
});

test("tool box has the four groups of D-115-05 in Archicad order", () => {
  assert.deepEqual(WERKZEUG_GRUPPEN.map((g) => g.id), ["auswahl", "planung", "sichten", "dokumentation"]);
});
