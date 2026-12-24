// Plan 2030 A1 (life-cycle costs) and A2 (GWP from the build-up catalogue).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lebenszykluskosten, barwertFaktor } from "../../packages/nova-designer/src/lib/lebenszykluskosten.js";
import { gwpAufbau, gwpVariante, gwpJeAufbau, gwpWandaufbau } from "../../packages/nova-core/src/lib/bauteil/oekobilanz.js";
import { gibProjektAufbautenFrei, setzeProjektAufbauten } from "../../packages/nova-core/src/lib/bauteil/aufbauten.js";
import { EN } from "../../packages/nova-core/src/lib/i18nTeile/plan-2030-d.js";
import { erzeugeVarianten } from "../../packages/nova-designer/src/lib/generativeVarianten.js";
import { variantenRaster } from "../../packages/nova-designer/src/lib/variantenRaum.js";
import { bewertungsWerte, co2AufbauText, projektWandaufbau, DIMENSIONEN, BUERO_STANDARD } from "../../packages/nova-designer/src/lib/variantenBewertung.js";

describe("lebenszykluskosten", () => {
  it("present value factor is 1 when interest equals escalation", () => assert.equal(barwertFaktor(10, 0.02, 0.02), 1));
  it("adds running costs and replacements to construction", () => {
    const r = lebenszykluskosten({ bgf_m2: 1000, wohnflaeche_m2: 750, huelle_m2: 1500, jahre: 50, zins_pct: 2, steigerung_pct: 2 });
    assert.equal(r.herstellung, 2_600_000);
    // 310: (750*25 + 1500*12)*0.12 = 4410; 330: 4000; 350: 6000
    assert.deepEqual(r.kg300_jahr, { 310: 4410, 330: 4000, 350: 6000 });
    assert.equal(r.barwert_betrieb, 14410 * 50);
    assert.ok(r.barwert_ersatz > 0);
    assert.equal(r.lcc, r.herstellung + r.barwert_betrieb + r.barwert_ersatz);
  });
  it("30 years cost less than 50", () => {
    const a = lebenszykluskosten({ bgf_m2: 500, wohnflaeche_m2: 400, jahre: 30 });
    const b = lebenszykluskosten({ bgf_m2: 500, wohnflaeche_m2: 400, jahre: 50 });
    assert.ok(a.lcc < b.lcc);
  });
  it("no area, no result", () => assert.equal(lebenszykluskosten({ bgf_m2: 0, wohnflaeche_m2: 10 }), null));
});

describe("oekobilanz", () => {
  it("concrete 24 cm: 0.24 m × 2400 kg/m³ × 0.14", () => assert.equal(gwpAufbau([{ material: "beton", thickness: 240 }]).gesamt, 80.6));
  it("air layers count nothing", () => assert.equal(gwpAufbau([{ material: "luftbel", thickness: 50 }]).gesamt, 0));
  it("every catalogue build-up has a value", () => { for (const a of gwpJeAufbau()) assert.ok(a.gesamt > 0, a.id); });
  it("timber frame wall below the concrete wall", () => {
    const m = Object.fromEntries(gwpJeAufbau().map((a) => [a.id, a.gesamt]));
    assert.ok(m.timber < m.single24);
  });
  it("variant per m² living area", () => {
    const v = gwpVariante({ bgf_m2: 1000, aussenwand_m2: 0, wohnflaeche_m2: 500 });
    assert.equal(v.je_m2_wf, 460);
  });
});

describe("variantenBewertung carries lcc and co2", () => {
  it("dimensions present with weight 0", () => {
    assert.equal(BUERO_STANDARD.lcc, 0);
    assert.equal(BUERO_STANDARD.co2, 0);
    assert.ok(DIMENSIONEN.some((d) => d.key === "lcc"));
  });
  it("values computed from a card", () => {
    const karte = { kennzahlen: { bgf_m2: 600, wohnflaeche_m2: 450 }, rechteckUmriss: [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 10 }, { x: 0, z: 10 }] };
    const { werte } = bewertungsWerte(karte, { storeys: 3, storeyHeight_m: 3 });
    assert.ok(werte.lcc > 2600 && werte.co2 > 0);
  });
});

describe("CO₂ follows the hull build-up of the project (finding A-9)", () => {
  const karte = { kennzahlen: { bgf_m2: 600, wohnflaeche_m2: 450 }, rechteckUmriss: [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 10 }, { x: 0, z: 10 }] };
  const co2 = (/** @type {string|null} */ aufbauId) => bewertungsWerte(karte, { storeys: 3, storeyHeight_m: 3, aufbauId }).werte.co2;
  const p = { siteArea: 6000, residentialNUF: 4500, efficiency: 0.8, parkKey: 1, gfzLimit: 1.2, grzLimit: 0.4, maxFloors: 8 };
  const raster = (/** @type {string|null} */ aufbauId) => variantenRaster(erzeugeVarianten(p), { ...p, aufbauId })[0].werte.co2;
  const t = (/** @type {string} */ k) => k;
  it("evaluation and variant space use it, without one the standard wall", () => {
    assert.ok(co2("timber") < co2(null) && raster("timber") < raster(null));
    assert.equal(co2(null), co2("cavity"));
    assert.ok(co2AufbauText("timber", t).includes("Holzrahmen") && !co2AufbauText("timber", t).includes("Standardwand"));
    assert.ok(co2AufbauText(null, t).includes("Standardwand"));
  });
  it("says 'none chosen' only when the record is there and names none", () => {
    const text = (/** @type {any} */ plan) => { const { aufbauId, stand } = projektWandaufbau(plan); return co2AufbauText(aufbauId, t, stand); };
    const keiner = "kein Wandaufbau gewählt";
    assert.ok(text({ laedt: false, ladeFehler: false, envComposite: null }).includes(keiner));
    assert.ok(text({ envComposite: "timber" }).includes("Holzrahmen"));
    // the hook may still hold the record of the project before: neither its build-up nor "none chosen"
    for (const [plan, soll] of [[{ laedt: true, envComposite: "timber" }, "wird geladen"], [{ ladeFehler: true, envComposite: "timber" }, "nicht geladen"], [{ envComposite: "p-geloescht" }, "nicht mehr vorhanden"]]) {
      const s = text(plan);
      assert.ok(s.includes(String(soll)) && s.includes("Standardwand") && !s.includes(keiner) && !s.includes("Holzrahmen"), s);
      assert.ok(Object.keys(EN).some((k) => k.includes(String(soll)) && k.includes("Standardwand") && EN[k].includes("{name}")), String(soll));
    }
    assert.equal(projektWandaufbau({ ladeFehler: true, envComposite: "timber" }).aufbauId, null);
  });
  it("a build-up of the project itself counts too, layers without a value are named", () => {
    const layer = { aufbauten: { "p-1": { name: "Pruefwand A", skins: [{ name: "Beton", material: "beton", thickness: 240 }, { name: "Sonderplatte", material: "", thickness: 20 }] } } };
    setzeProjektAufbauten(layer);
    try {
      assert.equal(gwpWandaufbau("p-1").standard, false);
      assert.equal(gwpWandaufbau("p-1").gesamt, 80.6);
      assert.notEqual(co2("p-1"), co2(null));
      assert.ok(co2AufbauText("p-1", t).endsWith("Sonderplatte."));
    } finally { gibProjektAufbautenFrei(layer); setzeProjektAufbauten(null); }
    assert.equal(gwpWandaufbau("p-1").standard, true);
  });
});
