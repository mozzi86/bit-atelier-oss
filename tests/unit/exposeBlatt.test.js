// exposeBlatt.test.js — exposé sheet of the plan set (@designer/lib/exposeBlatt.js, PLAN-10X stage 3): apartment mix from the room
// zones, key figure rows, layout next to the iso drawing at the set's scale, input untouched.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { exposeBlatt, wohnungsMix, kennzahlZeilen, kostenstandFuerExpose, raumflaecheOberirdisch } from "@designer/lib/exposeBlatt";

/** Rectangle zone w × d m of apartment `we` on `level`. */
const zone = (we, w, d, level = 0, x = 0) => ({ we, level, points: [{ x, z: 0 }, { x: x + w, z: 0 }, { x: x + w, z: d }, { x, z: d }] });
// W1 40 m² (1-Zi.), W2 60 m² (2-Zi., two storeys 30 + 30), W3 62 m² (2-Zi.), W4 100 m² (4-Zi.), a staircase without `we`
const ZONEN = [zone("W1", 8, 5), zone("W2", 6, 5, 0, 10), zone("W2", 6, 5, 1, 10), zone("W3", 6.2, 10), zone("W4", 10, 10, 1), { level: 0, points: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }] }];
const ISO = { elemente: [{ art: "poly", pts: [{ x: 0, z: -10 }, { x: 20, z: -10 }, { x: 20, z: 0 }] }], bbox: { x0: 0, z0: -12, x1: 20, z1: 2 } };

describe("wohnungsMix", () => {
  it("counts apartments per size class over all storeys, skips zones without an apartment", () => {
    const m = wohnungsMix(ZONEN);
    assert.deepEqual(m.zeilen.map((z) => [z.name, z.anzahl, Math.round(z.flaeche_m2), Math.round(z.mittel_m2)]),
      [["1-Zimmer", 1, 40, 40], ["2-Zimmer", 2, 122, 61], ["4-Zimmer", 1, 100, 100]]);
    assert.equal(m.anzahl, 4);
    assert.equal(Math.round(m.flaeche_m2), 262);
  });
  it("no zones → empty mix", () => {
    assert.deepEqual(wohnungsMix([]), { zeilen: [], anzahl: 0, flaeche_m2: 0 });
    assert.deepEqual(wohnungsMix(undefined), { zeilen: [], anzahl: 0, flaeche_m2: 0 });
  });
});

describe("kennzahlZeilen", () => {
  it("lists the figures that exist, German number format, basements and cost", () => {
    const z = kennzahlZeilen({ grundflaeche_m2: 240, bgf_m2: 960, geschosse: 4, untergeschosse: 1, grobkosten: { netto: 2016000, eur_m2: 2100 } },
      wohnungsMix(ZONEN), (s) => s);
    assert.deepEqual(z, [
      ["Grundfläche", "240 m²"], ["Geschosse", "4 + 1 UG"], ["BGF oberirdisch", "960 m²"], ["Wohnungen", "4"], ["Wohnfläche", "262 m²"],
      ["Grobkosten KG 300+400 netto", "2.016.000 € (2.100 €/m² BGF)"],
    ]);
  });
  it("leaves out missing figures (no cost, no apartments)", () => {
    const z = kennzahlZeilen({ grundflaeche_m2: 100, bgf_m2: 200, geschosse: 2, grobkosten: { netto: null, eur_m2: null } }, { anzahl: 0, flaeche_m2: 0 }, (s) => s);
    assert.deepEqual(z.map((r) => r[0]), ["Grundfläche", "Geschosse", "BGF oberirdisch"]);
  });
});

describe("exposeBlatt", () => {
  it("null without an iso drawing", () => {
    assert.equal(exposeBlatt(null), null);
    assert.equal(exposeBlatt({ elemente: [], bbox: null }), null);
  });
  it("keeps the iso, puts the block right of it at the set's scale, grows the bbox, input untouched", () => {
    const vorher = JSON.stringify(ISO);
    const g = exposeBlatt(ISO, { projekt: "Musterhaus", zonen: ZONEN, massstab: 100, t: (s) => s,
      kennzahlen: { grundflaeche_m2: 240, bgf_m2: 960, geschosse: 4, grobkosten: { netto: 2016000, eur_m2: 2100 } } });
    assert.equal(JSON.stringify(ISO), vorher);
    assert.ok(g);
    assert.deepEqual(g.elemente[0], ISO.elemente[0]);
    const neu = g.elemente.slice(ISO.elemente.length);
    assert.ok(neu.every((e) => e.ebene === "expose"));
    assert.ok(neu.every((e) => (e.art === "text" ? e.x : Math.min(...e.pts.map((p) => p.x))) >= ISO.bbox.x1 + 1.5 - 1e-9), "15 mm at 1:100 = 1.5 m right of the drawing");
    const texte = neu.filter((e) => e.art === "text").map((e) => e.text);
    assert.equal(texte[0], "Musterhaus");
    assert.ok(texte.includes("Wohnungsmix"));
    assert.ok(texte.includes("2 × 2-Zimmer"));
    assert.ok(texte.includes("Ø 61 m²"));
    assert.equal(neu.filter((e) => e.art === "poly").length, 3, "one colour swatch per occurring class");
    assert.ok(g.bbox.x1 >= ISO.bbox.x1 + 1.5 + 12 - 1e-9);
    assert.equal(g.bbox.x0, ISO.bbox.x0);
  });
  it("without figures it says so instead of an empty block; the scale changes the spacing", () => {
    const g = exposeBlatt(ISO, { massstab: 50 });
    assert.ok(g.elemente.some((e) => e.text === "Keine Kennzahlen — Gebäudemodell ohne Grundfläche."));
    assert.ok(!g.elemente.some((e) => e.text === "Wohnungsmix"));
    assert.equal(g.elemente.find((e) => e.ebene === "expose").x, ISO.bbox.x1 + 0.75);
  });
});

// invented figures: two estimates (the later one with cents, to test the rounding of the row), a later but less advanced cost frame
describe("project cost and living area of a house without apartments", () => {
  const rec = (stufe, betrag, datum) => ({ stufe, betrag, datum });
  it("the most advanced cost stage wins, within it the latest date; else the project's estimated cost; else null", () => {
    const r = [rec("kostenschaetzung", 500000, "2026-03-10"), rec("kostenschaetzung", 540000.4, "2026-04-20"), rec("kostenrahmen", 600000, "2026-05-15")];
    assert.deepEqual(kostenstandFuerExpose(r), { stufe: "kostenschaetzung", label: "Kostenschätzung", betrag: 540000.4, datum: "2026-04-20" });
    assert.equal(kostenstandFuerExpose([...r, rec("kostenberechnung", 550000, "2026-04-01")]).label, "Kostenberechnung");
    assert.deepEqual(kostenstandFuerExpose([], { estimated_cost: 500000 }), { stufe: "kostenschaetzung", label: "Kostenschätzung", betrag: 500000, datum: null });
    assert.equal(kostenstandFuerExpose([rec("unbekannt", 1, "x"), rec("kostenschaetzung", 0, "2026-01-01")]), null);
  });
  it("cost stage row replaces the rough value, with date", () => {
    const z = kennzahlZeilen({ bgf_m2: 200, grobkosten: { netto: 400000, eur_m2: 2000 }, kostenstand: { label: "Kostenschätzung", betrag: 540000.4, datum: "2026-04-20" } }, { anzahl: 0, flaeche_m2: 0 }, (s) => s);
    assert.deepEqual(z.at(-1), ["Kostenschätzung 20.04.2026", "540.000 € netto"]);
    assert.ok(!z.some(([l]) => l.startsWith("Grobkosten")));
  });
  it("house without apartment zones: living area from the rooms from the ground floor up, shafts and basement left out", () => {
    const r = (name, level, a) => ({ name, level, points: [{ x: 0, z: 0 }, { x: a, z: 0 }, { x: a, z: 1 }, { x: 0, z: 1 }] });
    assert.equal(raumflaecheOberirdisch([r("Wohnen", 0, 60), r("Kind", 1, 20), r("Kaminschacht", 0, 0.2), r("Keller", -1, 30)]), 80);
    const z = kennzahlZeilen({ raumflaeche_m2: 80 }, { anzahl: 0, flaeche_m2: 0 }, (s) => s);
    assert.deepEqual(z, [["Wohnfläche (Raumflächen ab EG, ohne WoFlV-Abzüge)", "80 m²"]]);
    // with apartments the apartment rows stay and the house row is not added
    assert.ok(!kennzahlZeilen({ raumflaeche_m2: 80 }, { anzahl: 2, flaeche_m2: 100 }, (s) => s).some(([l]) => l.startsWith("Wohnfläche (")));
  });
});
