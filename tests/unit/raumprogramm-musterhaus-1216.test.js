// Musterhaus review 15.12.2026, item 10: the space programme showed a city-quarter example for a single-family house. Now it starts
// empty and offers the rooms of the building model, summed per kind of room (cellar, plant / HAR, living rooms, ancillary rooms).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { programmAusModell, raumartFuerProgramm, USES, itemArea, flaechenNachDin277, autoStack, floorLabel, programmStartwerte } from "@designer/lib/spaceProgram";
import { programmFuerVarianten, uebernahmeSperre, variantenRahmen, NUF_STANDARD_M2 } from "@designer/lib/generativeVarianten";
import { programMetrics } from "@core/lib/useBuildingProgram";
import { lichteHoeheMindest } from "@designer/lib/raumbuch";

const rechteck = (name, level, x, z, b, t) => ({ name, level, points: [{ x, z }, { x: x + b, z }, { x: x + b, z: z + t }, { x, z: z + t }] });

describe("raumartFuerProgramm — German room names of a house", () => {
  const faelle = {
    "Wohnen/Essen/Küche": "wohnraum", "Kind 1": "wohnraum", "Schlafen (Master)": "wohnraum", "Arbeitszimmer": "wohnraum",
    "Gäste-Bad": "neben", "Bad DG": "neben", "Gäste-WC": "neben", "Flur": "verkehr", "Diele": "verkehr", "Treppenraum": "verkehr", "Flur/Treppe DG": "verkehr", "Garderobe": "neben", "Speisekammer": "neben", "Ankleide (offen)": "neben",
    "Abstellkammer": "neben", "Lagerkeller 1": "keller", "Hobbykeller": "keller",
    "Raumverbund Ost – Technikzentrale": "har", "Raumverbund Ost – Waschen und Abstellen": "neben", "HAR": "har", "Garage": "parken",
  };
  for (const [name, use] of Object.entries(faelle)) it(name, () => assert.equal(raumartFuerProgramm({ name, level: 0 }).use, use));
  it("no name rule: below ground cellar, else living room — and marked", () => {
    assert.deepEqual(raumartFuerProgramm({ name: "Raum 7", level: -1 }), { use: "keller", nachName: false });
    assert.deepEqual(raumartFuerProgramm({ name: "Raum 7", level: 1 }), { use: "wohnraum", nachName: false });
    assert.equal(raumartFuerProgramm({ name: "Fitness", level: 0 }).use, "wohnraum", "'ess' only at a word start");
  });
  it("every kind is a use of the catalogue", () => {
    for (const k of ["keller", "har", "wohnraum", "neben", "verkehr", "parken"]) assert.ok(USES[k], k);
  });
});

describe("programmAusModell — rooms summed per kind", () => {
  const zonen = [
    rechteck("Wohnen/Essen/Küche", 0, 0, 0, 8, 5),     // 40
    rechteck("Gäste-Bad", 0, 8, 0, 2, 2),              // 4
    rechteck("Kind 1", 1, 0, 0, 4, 3.5),               // 14
    rechteck("Schlafen (Master)", 1, 4, 0, 4, 4),      // 16
    rechteck("Bad DG", 1, 8, 0, 3, 2),                 // 6
    rechteck("Lagerkeller 1", -1, 0, 0, 5, 4),         // 20
    rechteck("Technikzentrale", -1, 5, 0, 3, 3),       // 9
    rechteck("WE 1", 1, -0.1, -0.1, 11.2, 4.2),        // apartment zone around the DG rooms: left out
    { name: "kaputt", level: 0, points: [{ x: 0, z: 0 }] },
  ];
  const p = programmAusModell(zonen);
  it("one row per kind, NUF = summed room area, in stacking order", () => {
    assert.deepEqual(p.items.map((i) => i.use), ["keller", "har", "wohnraum", "neben"]);
    const nach = Object.fromEntries(p.items.map((i) => [i.use, i]));
    assert.deepEqual([nach.wohnraum.count, Math.round(itemArea(nach.wohnraum))], [3, 70]);
    assert.deepEqual([nach.neben.count, Math.round(itemArea(nach.neben))], [2, 10]);
    assert.equal(nach.keller.count, 1);
    assert.equal(nach.har.area, 9);
  });
  it("key figures; the enclosing apartment zone and broken outlines are not counted", () => {
    assert.equal(p.kennzahlen.raeume, 7);
    assert.equal(p.kennzahlen.flaeche, 109);
    assert.deepEqual(p.kennzahlen.geschosse, [-1, 0, 1]);
    assert.equal(p.umschliessend, 1);
    assert.equal(p.gruppen.find((g) => g.use === "wohnraum").beispiele.length, 3);
  });
  it("no rooms: empty programme", () => {
    assert.equal(programmAusModell([]).kennzahlen.raeume, 0);
    assert.deepEqual(programmAusModell(null).items, []);
  });
});

describe("room book and the tab", () => {
  it("living rooms of a house need 2,40 m like flats", () => {
    assert.equal(lichteHoeheMindest("wohnraum", 18).min_m, 2.4);
  });
  it("the city-quarter example is gone from the tab", () => {
    const quelle = readFileSync(new URL("../../packages/nova-designer/src/components/SpaceProgram.jsx", import.meta.url), "utf8");
    assert.match(quelle, /const DEFAULT_ITEMS = \[\];/);
    assert.doesNotMatch(quelle, /count: 48|SITE_AREA_FALLBACK|useState\(900\)/);
  });
});

describe("Musterhaus review of item 10: DIN 277 groups and basements", () => {
  const prog = [{ use: "wohnraum", area: 20, count: 4 }, { use: "neben", area: 5, count: 3 }, { use: "verkehr", area: 9, count: 5 }, { use: "har", area: 12, count: 2 }];
  it("circulation (VF) and plant (TF) stay out of the NUF", () => {
    assert.deepEqual(flaechenNachDin277(prog), { nuf: 95, tf: 24, vf: 45 });
  });
  it("stacking and BGF use the NUF only", () => {
    const st = autoStack(prog, 100, 0.8);
    assert.equal(Math.round(st.totalBGF), Math.round(95 / 0.8));
    assert.ok(st.floors.every((f) => f.segments.every((x) => x.key !== "verkehr" && x.key !== "har")));
  });
  it("floor names start in the basement when the model has one", () => {
    assert.deepEqual([0, 1, 2].map((i) => floorLabel(i, 1)), ["1. UG", "EG", "1. OG"]);
    assert.deepEqual([0, 1].map((i) => floorLabel(i)), ["EG", "1. OG"]);
    assert.equal(floorLabel(0, 2), "2. UG");
  });
  it("a corridor from the model becomes a VF row", () => {
    const p = programmAusModell([rechteck("Flur EG", 0, 0, 0, 1.2, 5), rechteck("Wohnen", 0, 2, 0, 5, 5)]);
    assert.deepEqual(p.items.map((i) => i.use), ["wohnraum", "verkehr"]);
    assert.deepEqual(flaechenNachDin277(p.items), { nuf: 25, tf: 0, vf: 6 });
  });
});

describe("Musterhaus review of item 10, rest: shafts are no rooms", () => {
  it("chimney / installation shaft / void get no use and are not counted", () => {
    for (const n of ["Kaminschacht 1", "Installationsschacht", "Luftraum Galerie"]) assert.deepEqual(raumartFuerProgramm({ name: n, level: 0 }), { use: null, nachName: true }, n);
    const p = programmAusModell([rechteck("Kaminschacht", 0, 0, 0, 1, 1), rechteck("Wohnen", 0, 2, 0, 5, 5)]);
    assert.equal(p.kennzahlen.raeume, 1);
    assert.deepEqual(p.items.map((i) => i.use), ["wohnraum"]);
  });
  it("the stacking heading no longer says the ground floor is at the bottom", () => {
    const quelle = readFileSync(new URL("../../packages/nova-designer/src/components/SpaceProgram.jsx", import.meta.url), "utf8");
    assert.doesNotMatch(quelle, /Stacking \(EG unten\)/);
  });
});

describe("finding A-2: enclosing zones by area, not by the mean corner point", () => {
  const lFlur = { name: "Diele", level: 0, points: [{ x: 0, z: 0 }, { x: 5.5, z: 0 }, { x: 5.5, z: 1 }, { x: 1.5, z: 1 }, { x: 1.5, z: 5 }, { x: 0, z: 5 }] };
  it("an L-shaped hall around the living room: both are counted", () => {
    const p = programmAusModell([lFlur, rechteck("Wohnen", 0, 1.5, 1, 4, 4)]);
    assert.deepEqual(p.items.map((i) => [i.use, i.area]), [["wohnraum", 16], ["verkehr", 11.5]]);
    assert.deepEqual([p.umschliessend, p.ausgelassen], [0, []]);
  });
  it("a shaft inside a room does not make the room an enclosing zone", () => {
    const p = programmAusModell([rechteck("Wohnen", 0, 0, 0, 6, 5), rechteck("Schacht", 0, 2, 2, 1, 1)]);
    assert.deepEqual([p.kennzahlen.raeume, p.kennzahlen.flaeche, p.umschliessend], [1, 30, 0]);
  });
  it("an apartment zone is still left out, also around an L-shaped hall, and named", () => {
    const p = programmAusModell([lFlur, rechteck("Wohnen", 0, 1.5, 1, 4, 4), rechteck("WE 1", 0, -0.1, -0.1, 5.7, 5.2)]);
    assert.deepEqual([p.kennzahlen.raeume, p.ausgelassen], [2, ["WE 1"]]);
  });
});

describe("finding A-4: after a project switch the areas of the previous project stay out", () => {
  const b = { items: [{ use: "wohnraum", area: 20, count: 3 }], footprint: 80, site_area: 420, efficiency: 0.75 };
  it("the store still holds project A: the stored values of B count", () => {
    assert.deepEqual(programmStartwerte(b, { modellGeladen: false, footArea: 612, siteArea: null }), { items: b.items, footprint: 80, siteArea: 420, efficiency: 0.75 });
    assert.deepEqual(programmStartwerte(null, { modellGeladen: false, footArea: 612 }), { items: [], footprint: 0, siteArea: null, efficiency: 0.8 });
  });
  it("the model and the plot of B are loaded: they win over the stored copy", () => {
    const w = programmStartwerte(b, { modellGeladen: true, footArea: 95.4, siteArea: 500 });
    assert.deepEqual([w.footprint, w.siteArea], [95, 500]);
    assert.equal(programmStartwerte(b, { modellGeladen: true, footArea: 0 }).footprint, 80, "no outline in B");
  });
  it("the three tabs of the programme are mounted per project and know when their project is loaded", () => {
    const seite = readFileSync(new URL("../../packages/nova-designer/src/pages/ComplexDesigner.jsx", import.meta.url), "utf8");
    assert.match(seite, /<SpaceProgram key=\{project\?\.id\} siteArea=\{siteAreaProjekt\} modellGeladen=\{bimGeladen\}/);
    assert.match(seite, /<UnitMixCompliance key=\{project\?\.id\} siteArea=\{siteAreaProjekt\}/);
    assert.match(seite, /<GenerativeLayout key=\{project\?\.id\} modellGeladen=\{bimGeladen\}/);
  });
  it("variants: no start value from the model of project A, no take-over before the model of B is loaded", () => {
    const a = { footprintM: [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 10 }, { x: 0, z: 10 }], storeys: 5, storeyHeight: 3 };
    const rahmen = (/** @type {boolean} */ geladen) => variantenRahmen({ metrics: programMetrics(programmFuerVarianten(a, geladen)) });
    assert.deepEqual([rahmen(false).residentialNUF, rahmen(false).zielGeschosse], [NUF_STANDARD_M2, null]);
    assert.deepEqual([rahmen(true).residentialNUF, rahmen(true).zielGeschosse], [800, 5]);
    assert.match(String(uebernahmeSperre({ programmGeladen: true, modellGeladen: false })), /Gebäudemodell/);
    assert.match(String(uebernahmeSperre({ programmGeladen: false, modellGeladen: true })), /Raumprogramm/);
    assert.equal(uebernahmeSperre({ programmGeladen: true, modellGeladen: true }), null);
    const reiter = readFileSync(new URL("../../packages/nova-designer/src/components/GenerativeLayout.jsx", import.meta.url), "utf8");
    assert.match(reiter, /programMetrics\(modell\)/);
    assert.match(reiter, /uebernahmeSperre\(\{ programmGeladen, modellGeladen \}\)/);
  });
});

describe("finding A-7: basements hold cellar uses only, the GFZ counts above ground", () => {
  const haus = [{ use: "keller", area: 40, count: 1 }, { use: "wohnraum", area: 20, count: 6 }, { use: "neben", area: 5, count: 4 }];
  const je = (/** @type {ReturnType<typeof autoStack>} */ st) => st.floors.map((f) => Object.fromEntries(f.segments.map((s) => [s.key, Math.round(s.area)])));
  it("living rooms start on the ground floor", () => {
    const st = autoStack(haus, 100, 0.8, 1);
    assert.deepEqual(je(st), [{ keller: 50 }, { wohnraum: 100 }, { wohnraum: 50, neben: 25 }]);
    assert.deepEqual([Math.round(st.totalBGF), Math.round(st.bgfOberirdisch), st.floorsNeeded], [225, 175, 3]);
  });
  it("cellar larger than the basements goes on above ground; a basement without a cellar use stays empty", () => {
    const gross = autoStack([{ use: "keller", area: 120, count: 1 }, { use: "wohnraum", area: 40, count: 1 }], 100, 0.8, 1);
    assert.deepEqual(je(gross), [{ keller: 100 }, { keller: 50, wohnraum: 50 }]);
    assert.equal(Math.round(gross.bgfOberirdisch), 100);
    const leer = autoStack([{ use: "wohnraum", area: 80, count: 1 }], 100, 0.8, 1);
    assert.deepEqual([je(leer), leer.floorsNeeded], [[{}, { wohnraum: 100 }], 1]);
  });
  it("rooms of the model stay in their storey: laundry and guest room below, garage above ground", () => {
    const p = programmAusModell([rechteck("Keller", -1, 0, 0, 8, 5), rechteck("Waschküche", -1, 8, 0, 4, 5), rechteck("Gästezimmer", -1, 0, 5, 4, 5),
      rechteck("Wohnen", 0, 0, 0, 13, 6), rechteck("Abstellraum", 0, 0, 6, 2, 1)]);
    assert.deepEqual(p.items.map((i) => [i.use, i.ug, i.area]), [["keller", true, 40], ["wohnraum", true, 20], ["wohnraum", false, 78], ["neben", true, 20], ["neben", false, 2]]);
    const st = autoStack(p.items, 100, 0.8, 1);
    assert.deepEqual(je(st), [{ keller: 50, wohnraum: 25, neben: 25 }, { wohnraum: 98, neben: 3 }]);
    assert.deepEqual([st.floorsNeeded, Math.round(st.bgfOberirdisch)], [2, 100]);
    const garage = programmAusModell([rechteck("Garage", 0, 0, 0, 6, 4), rechteck("Hobbykeller", -1, 0, 0, 4, 4), rechteck("Flur", -1, 4, 0, 1, 4), rechteck("Flur", 0, 6, 0, 1, 4)]);
    assert.deepEqual(je(autoStack(garage.items, 100, 0.8, 1)), [{ keller: 20 }, { parken: 30 }]);
    assert.deepEqual(garage.items.filter((i) => i.use === "verkehr"), [{ use: "verkehr", area: 4, count: 2 }], "circulation is never stacked: one row");
  });
  it("without a basement in the model the stack is the one of before", () => {
    const st = autoStack(haus, 100, 0.8);
    assert.deepEqual(je(st)[0], { keller: 50, wohnraum: 50 });
    assert.equal(st.bgfOberirdisch, st.totalBGF);
  });
});
