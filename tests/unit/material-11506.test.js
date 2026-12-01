// 115-06 (W-1115-06): material assignment of roof, dormer, envelope, plinth and window frames — one source (material_layer, dormer
// fields, huelle_erscheinung) for the lists, the elevation, the IFC, the quantities; new catalogue entries of the test project.
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import {
  normalisiereMaterialLayer, huellMaterial, gaubeMaterial, rahmenMaterial, exposeStil, ansichtSchraffur, ansichtTon, parallelSchraffur,
  altMaterialSchluessel, MATERIAL_ROLLEN,
} from "@core/lib/bauteil/materialZuweisung.js";
import { materialWahl, baustoff, bodenBelaege } from "@core/lib/bauteil/erscheinung.js";
import { ladeKatalog, katalogTyp, katalogMaterial } from "@core/lib/bauteil/katalog/index.js";
import { createBuildingModel } from "@core/lib/buildingModel";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { classifiedElements } from "@core/lib/bimClassification.js";
import { ansichtGrafik } from "@designer/lib/ansichtGrafik";
import { exportIFCMitKatalog } from "@designer/lib/ifcExport";
import { ifcKombiSzenario } from "./fixtures/ifcKatalogKombi-11402.js";

const LAYER = { dach: "tondachziegel-anthrazit-matt-780", sockel: "zementputz-370", fenster_rahmen: "aluminium-760", gaube_front: "titanzink-760", gaube_wangen: "titanzink-760", gaube_dach: "titanzink-760" };

describe("115-06 Katalog: fehlende Einträge des Testprojekts", () => {
  before(async () => { await ladeKatalog(); });
  it("Tondachziegel anthrazit matt / rotbraun, Titanzink, HLZ dämmgefüllt, Lärchenschalung — in beiden Sichten des einen Katalogs", () => {
    for (const k of ["tondachziegel-anthrazit-matt-780", "tondachziegel-rotbraun-780", "titanzink-760", "hochlochziegel-daemmgefuellt-640", "holzschalung-laerche-350"]) {
      assert.ok(baustoff(k), `erscheinung: ${k}`);
      assert.ok(katalogMaterial(`kat:${k}`), `katalog.json: ${k}`);
    }
    assert.ok(katalogMaterial("kat:hochlochziegel-daemmgefuellt-640").lambda < 0.1);
  });
  it("Wandtyp HLZ dämmgefüllt 36,5 cm mit Kalkzementputz", () => {
    const t = katalogTyp("hlz-gefuellt-36-5-cm-kalkzementputz");
    assert.ok(t && t.klasse === "IfcWall");
    assert.deepEqual(t.schichten.map((s) => s.baustoff), ["kalkzementputz-370", "hochlochziegel-daemmgefuellt-640", "gipsputz-360"]);
    assert.ok(Math.abs(t.dicke_m - 0.4) < 1e-9);
  });
});

describe("115-06 Zuweisung (eine Quelle)", () => {
  it("Layer wird bereinigt: nur bekannte Felder, nur Schlüssel", () => {
    assert.deepEqual(normalisiereMaterialLayer({ dach: "titanzink-760", sockel: "  ", fremd: "x", gaube_front: 3 }), { dach: "titanzink-760" });
    assert.deepEqual(normalisiereMaterialLayer(null), {});
    assert.deepEqual(normalisiereMaterialLayer([1]), {});
  });
  it("Fassade bleibt huelle_erscheinung, die übrigen Rollen aus material_layer", () => {
    assert.equal(huellMaterial(LAYER, "fassade", { huelle_erscheinung: "kalkzementputz-370" }), "kalkzementputz-370");
    assert.equal(huellMaterial(LAYER, "fassade"), null);
    assert.equal(huellMaterial(LAYER, "dach"), "tondachziegel-anthrazit-matt-780");
    assert.equal(huellMaterial({}, "dach"), null);
    assert.equal(MATERIAL_ROLLEN.length, 7);
  });
  it("Gaube: eigenes Feld vor Modellvorgabe; altes dach_material bleibt gültig; Zwerchgiebel wie Hauptdach", () => {
    assert.equal(gaubeMaterial({ material_front: "holzschalung-laerche-350" }, "front", LAYER), "holzschalung-laerche-350");
    assert.equal(gaubeMaterial({}, "front", LAYER), "titanzink-760");
    assert.equal(gaubeMaterial({}, "wangen", {}), null);
    assert.equal(gaubeMaterial({ dach_material: "ziegel" }, "dach", LAYER), "tondachziegel-anthrazit-matt-780");
    assert.equal(gaubeMaterial({ dach_material: "zink" }, "dach", {}), "titanzink-760");
    assert.equal(gaubeMaterial({ typ: "zwerch" }, "dach", LAYER), "tondachziegel-anthrazit-matt-780");
    assert.equal(gaubeMaterial({ typ: "zwerch", material_dach: "schiefer-510" }, "dach", LAYER), "schiefer-510");
    assert.equal(gaubeMaterial({}, "dach", { gaube_dach: "kupfer-760" }), "kupfer-760");
    assert.equal(altMaterialSchluessel("blech"), "titanzink-760");
    assert.equal(altMaterialSchluessel("toString"), null);
  });
  it("Fensterrahmen: Öffnung vor Modellvorgabe", () => {
    assert.equal(rahmenMaterial({ rahmen: "vollholz-350" }, LAYER), "vollholz-350");
    assert.equal(rahmenMaterial({}, LAYER), "aluminium-760");
    assert.equal(rahmenMaterial({}, null), null);
  });
  it("Auswahllisten je Rolle aus dem Katalog (keine zweite Liste)", () => {
    const dach = materialWahl("dach").map((s) => s.schluessel);
    assert.ok(dach.includes("tondachziegel-anthrazit-matt-780") && dach.includes("titanzink-760") && dach.includes("schiefer-510"));
    assert.ok(!dach.includes("kalkzementputz-370"));
    const fassade = materialWahl("fassade").map((s) => s.schluessel);
    const boden = new Set(bodenBelaege().map((b) => b.sicht?.schluessel));
    assert.ok(fassade.includes("holzschalung-laerche-350") && fassade.includes("kalkzementputz-370"));
    assert.ok(fassade.every((k) => !boden.has(k)), "no floor finish on the facade");
    assert.ok(materialWahl("fenster_rahmen").every((s) => ["metall", "holz", "kunststoff"].includes(s.werkstoffklasse)));
    assert.deepEqual(materialWahl("unbekannt"), []);
  });
  it("Exposé-Look und Ansichtsschraffur folgen der Werkstoffklasse", () => {
    assert.equal(exposeStil(baustoff("tondachziegel-rotbraun-780")), "ziegel");
    assert.equal(exposeStil(baustoff("titanzink-760")), "zink");
    assert.equal(exposeStil(baustoff("holzschalung-laerche-350")), "holz");
    assert.equal(exposeStil(null), null);
    assert.equal(ansichtSchraffur(baustoff("tondachziegel-anthrazit-matt-780")), "waagerecht");
    assert.equal(ansichtSchraffur(baustoff("titanzink-760")), "senkrecht");
    assert.equal(ansichtSchraffur(baustoff("kalkzementputz-370")), null);
    assert.equal(ansichtTon("#000000"), "#8c8c8c");
    assert.equal(ansichtTon("rot"), null);
  });
  it("parallelSchraffur schneidet am konvexen Polygon", () => {
    const quadrat = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
    const w = parallelSchraffur(quadrat, "waagerecht", 0.25);
    assert.ok(w.length >= 3 && w.every(([a, b]) => Math.abs(a.z - b.z) < 1e-9));
    const s = parallelSchraffur(quadrat, "senkrecht", 0.25);
    assert.ok(s.every(([a, b]) => Math.abs(a.x - b.x) < 1e-9));
    assert.deepEqual(parallelSchraffur(quadrat, "waagerecht", 0), []);
  });
});

describe("115-06 Ansicht, Mengen, IFC lesen das Modell", () => {
  const FP = [{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }];
  const model = createBuildingModel({ footprintM: FP, storeys: 2, storeyHeight: 3, dachform: "sattel", dachneigung: 35 });
  const dach = globalesDach(model, "sattel", 35);

  it("Ansicht: Dachfläche im Katalogton mit Ziegelreihen; S/W und ohne Zuweisung weiß wie bisher", () => {
    const mit = ansichtGrafik({ model, dach, richtung: "sued", materialien: { dach: "tondachziegel-anthrazit-matt-780", fassade: "kalkzementputz-370" } });
    const flaechen = mit.elemente.filter((e) => e.ebene === "dach" && e.fill);
    assert.ok(flaechen.length && flaechen.every((e) => e.fill === ansichtTon("#3b3e42")));
    assert.ok(mit.elemente.filter((e) => e.ebene === "dach" && e.offen).length > 3, "tile courses");
    const ohne = ansichtGrafik({ model, dach, richtung: "sued" });
    assert.ok(ohne.elemente.filter((e) => e.ebene === "dach" && e.fill).every((e) => e.fill === "#ffffff"));
    assert.equal(ohne.elemente.filter((e) => e.ebene === "dach" && e.offen).length, 0);
    const sw = ansichtGrafik({ model, dach, richtung: "sued", sw: true, materialien: { dach: "tondachziegel-anthrazit-matt-780" } });
    assert.ok(sw.elemente.filter((e) => e.ebene === "dach" && e.fill).every((e) => e.fill === "#ffffff"));
  });

  it("Mengen: Dach, Hülle und Gaube tragen den Materialschlüssel; ohne Zuweisung unverändert", () => {
    const rec = { footprintM: FP, storeys: 2, storeyHeight: 3, dachform: "sattel", dachneigung: 35, gauben: [{ _idx: 1, edge: 0, u_von_m: 3, u_bis_m: 5.3 }] };
    const ohne = classifiedElements(rec, null);
    assert.ok(ohne.every((e) => !("material_schluessel" in e) && !("materialien" in e)));
    const mit = classifiedElements({ ...rec, material_layer: LAYER, huelle_erscheinung: "kalkzementputz-370" }, null);
    assert.equal(mit.find((e) => e.id === "hull-roof")?.material_schluessel, "tondachziegel-anthrazit-matt-780");
    assert.equal(mit.find((e) => e.id === "hull-wall")?.material_schluessel, "kalkzementputz-370");
    const g = mit.find((e) => e.kind === "dormer");
    assert.equal(g?.material_schluessel, "titanzink-760");
    assert.deepEqual(g?.materialien, { front: "titanzink-760", wangen: "titanzink-760", dach: "titanzink-760" });
  });

  it("IFC: Dachdeckung als IfcMaterial, Gaube als Konstituenten, Fensterrahmen, Fassade als Pset; ohne Option byte-gleich", async () => {
    const sz0 = ifcKombiSzenario();
    const sz = { model: sz0.model, opts: { ...sz0.opts, envOpenings: [{ level: 0, edge: 0, u: 2, kind: "window", _idx: 1 }] } };
    const basis = await exportIFCMitKatalog(sz.model, sz.opts);
    const leer = await exportIFCMitKatalog(sz.model, { ...sz.opts, materialZuweisung: { layer: {}, huelle_erscheinung: null } });
    const norm = (/** @type {string} */ t) => t.replace(/'[0-9A-Za-z_$]{22}'/g, "'G'").replace(/\d{4}-\d{2}-\d{2}T[\d:]+/g, "T");
    assert.equal(norm(leer), norm(basis), "nothing assigned → the same file");
    const ifc = await exportIFCMitKatalog(sz.model, { ...sz.opts, materialZuweisung: { layer: LAYER, huelle_erscheinung: "kalkzementputz-370" } });
    assert.match(ifc, /IFCMATERIAL\('Tondachziegel anthrazit matt_780'/);
    assert.match(ifc, /IFCMATERIALCONSTITUENT\('Front',\$,#\d+,\$,'Finish'\)/);
    assert.match(ifc, /IFCMATERIALCONSTITUENT\('Deckung',\$,#\d+,\$,'Finish'\)/);
    assert.match(ifc, /IFCMATERIALCONSTITUENT\('Rahmen',\$,#\d+,\$,'Framing'\)/);
    assert.match(ifc, /'Pset_BIT_Oberflaeche'/);
    // every relating material of the new associations exists exactly once per name
    const namen = [...ifc.matchAll(/IFCMATERIAL\('([^']+)'/g)].map((m) => m[1]);
    assert.equal(new Set(namen).size, namen.length);
  });
});
