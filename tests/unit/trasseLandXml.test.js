// Plan 2030 D3: IFC 4.3 axis through the real web-ifc reader, axis maths against closed formulas, LandXML read back.
import { it } from "node:test";
import assert from "node:assert/strict";
import { achsBefund, achsPunkte, hoeheBeiStation, lagePunkt } from "@core/lib/plan/achsgeometrie.js";
import { epsgAus, landXml, rasterFlaeche } from "@core/lib/plan/landXml.js";
import { xmlBaum, kind, kinder } from "@core/lib/xmlMini.js";
import { parseIfcModel } from "@ifc/lib/ifcGeometry.js";
import { achseGeoreferenziert, gelaendeFlaeche, georefAbbild } from "@ifc/lib/ifcTrasse.js";
import { loadIfcApiEnv } from "@ifc/lib/ifcImport.js";
import { IFC43 } from "../fixtures/trasse-ifc43.js";

const nah = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`);

it("arc: quarter circle to the left and to the right; clothoid against the series of Fresnel", () => {
  const q = lagePunkt({ typ: "CIRCULARARC", x: 0, y: 0, richtung: 0, r0: 100, r1: 100, laenge: 50 * Math.PI }, 50 * Math.PI);
  nah(q.x, 100); nah(q.y, 100); nah(q.richtung, Math.PI / 2);
  nah(lagePunkt({ typ: "CIRCULARARC", x: 0, y: 0, richtung: 0, r0: -100, r1: -100, laenge: 50 * Math.PI }, 50 * Math.PI).y, -100);
  const L = 60, R = 200, k = lagePunkt({ typ: "CLOTHOID", x: 0, y: 0, richtung: 0, r0: 0, r1: R, laenge: L }, L);
  nah(k.x, L - L ** 3 / (40 * R ** 2) + L ** 5 / (3456 * R ** 4)); nah(k.y, L ** 2 / (6 * R) - L ** 4 / (336 * R ** 3)); nah(k.richtung, L / (2 * R));
});

it("gradient: parabola and arc end on their tangent gradients", () => {
  const h = (typ) => [{ typ, s: 0, laenge: 100, h: 10, g0: 0.04, g1: -0.02 }];
  nah(hoeheBeiStation(h("PARABOLICARC"), 100), 11);
  nah(hoeheBeiStation(h("CIRCULARARC"), 100), 11, 5e-3);
  const d = 0.01; nah((hoeheBeiStation(h("CIRCULARARC"), d) - 10) / d, 0.04, 1e-4);
  assert.equal(hoeheBeiStation(h("PARABOLICARC"), 101), null);
});

it("IFC 4.3: axis in mm and degrees with placement, end segment of length 0 dropped, terrain back in file coordinates", async () => {
  const m = await parseIfcModel(new TextEncoder().encode(IFC43), { api: await loadIfcApiEnv() });
  assert.equal(m.infra.achsen.length, 1);
  const a = m.infra.achsen[0];
  assert.deepEqual([a.name, a.lage.map((e) => e.typ), a.hoehe.length], ["Achse 1", ["LINE", "CLOTHOID", "CIRCULARARC"], 2]);
  nah(a.lage[0].x, 10); nah(a.lage[0].y, 20); nah(a.lage[0].richtung, 0); nah(a.lage[2].r0, 200);
  const b = achsBefund(a);
  nah(b.laenge, 210); nah(b.minRadius, 200); nah(b.maxNeigung, 3); assert.deepEqual(b.hinweise, []);
  nah(achsPunkte(a)[0].h, 100);
  const f = gelaendeFlaeche(m.merged, m.infra.gelaende.find((g) => g.name === "DGM"), m.infra.nachWelt, georefAbbild(null));
  assert.equal(f.punkte.length, 4); assert.equal(f.dreiecke.length, 2);
  assert.deepEqual(f.punkte.map((p) => [p.e, p.n, p.h].map((v) => Math.round(v * 1000) / 1000 + 0)).sort((x, y) => x[0] - y[0] || x[1] - y[1]), [[0, 0, 99], [0, 50, 99.5], [100, 0, 100], [100, 50, 101]]);
});

it("LandXML read back: northing first, TIN complete, spiral and vertical curve; georeference turns the axis", async () => {
  const a = { name: "A & B", lage: [{ typ: "LINE", x: 0, y: 0, richtung: 0, r0: 0, r1: 0, laenge: 100 }, { typ: "CLOTHOID", x: 100, y: 0, richtung: 0, r0: 0, r1: 200, laenge: 60 }],
    hoehe: [{ typ: "CONSTANTGRADIENT", s: 0, laenge: 60, h: 5, g0: 0.01, g1: 0.01 }, { typ: "PARABOLICARC", s: 60, laenge: 100, h: 5.6, g0: 0.01, g1: 0.03 }] };
  const geo = { art: "mapconversion", ost: 1000, nord: 2000, hoehe: 300, drehung_grad: 90 };
  const g = achseGeoreferenziert(a, geo);
  const flaeche = rasterFlaeche({ nx: 3, ny: 2, zelle: 10, x0: 0, y0: 0, h: [1, 2, 3, 4, 5, 6] }, { name: "DGM", beschreibung: "Test", kanten: [{ name: "K", punkte: [[0, 1, 0], [10, 2, 0]] }], abbild: ([x, y, z]) => ({ e: x, n: -z, h: y }) });
  const w = xmlBaum(landXml({ projekt: "P", crs: "EPSG:25832", achsen: [g], flaechen: [flaeche] }));
  assert.equal(kind(w, "CoordinateSystem").attrs.epsgCode, "25832");
  const al = kind(kind(w, "Alignments"), "Alignment");
  assert.equal(al.attrs.name, "A & B");
  const linie = kind(kind(al, "CoordGeom"), "Line");
  assert.deepEqual([kind(linie, "Start").text, kind(linie, "End").text], ["2000 1000", "2100 1000"], "northing easting; plan x turned to north");
  const sp = kind(kind(al, "CoordGeom"), "Spiral");
  assert.deepEqual([sp.attrs.radiusStart, sp.attrs.radiusEnd, sp.attrs.rot], ["INF", "200", "ccw"]);
  nah(Number(kind(sp, "PI").text.split(" ")[1]), 1000, 1e-3);
  const pr = kind(kind(al, "Profile"), "ProfAlign");
  assert.deepEqual([pr.kinder.map((k) => k.name), kind(pr, "ParaCurve").text, kinder(pr, "PVI")[1].text], [["PVI", "ParaCurve", "PVI"], "110 306.1", "160 307.6"]);
  const def = kind(kind(kind(w, "Surfaces"), "Surface"), "Definition");
  assert.deepEqual([kind(def, "Pnts").kinder.length, kind(def, "Faces").kinder.length, kind(def, "Pnts").kinder[5].text], [6, 4, "-10 20 6"]);
});

it("IFC with route axes only, or terrain only on the IfcSite, opens; a file with neither is still refused (finding D-1)", async () => {
  const api = await loadIfcApiEnv(), lies = (/** @type {string} */ text) => parseIfcModel(new TextEncoder().encode(text), { api });
  const ohneGelaende = IFC43.replace(/^#7\d=.*\n/gm, "");
  const achse = await lies(ohneGelaende.replace("(10000.,20000.,0.)", "(500000000.,5400000000.,0.)"));
  assert.deepEqual([achse.elements.length, achse.infra.achsen.length, achse.infra.gelaende.length, achse.stats.triangles], [0, 1, 0, 0]);
  nah(achse.infra.achsen[0].lage[0].x, 500000); nah(achse.infra.achsen[0].lage[0].y, 5400000);
  assert.ok([...achse.merged.bbox.min, ...achse.merged.bbox.max].every((v) => Number.isFinite(v) && Math.abs(v) < 1000), "camera box finite and near the origin");

  const site = ohneGelaende.replace("'Baufeld',$,$,#11,$,", "'Baufeld',$,$,#11,#73,").replace("#13=", `${/** @type {string[]} */ (IFC43.match(/^#7[0-3]=.*\n/gm)).join("")}#13=`).replace(/^#(?:3|4|5|6)\d=.*\n/gm, "");
  const nur = await lies(site);
  assert.deepEqual([nur.elements.length, nur.infra.achsen.length, nur.infra.gelaende.map((g) => g.name), nur.stats.triangles], [0, 0, ["Baufeld"], 2]);
  assert.equal(gelaendeFlaeche(nur.merged, nur.infra.gelaende[0], nur.infra.nachWelt, georefAbbild(null)).dreiecke.length, 2);

  await assert.rejects(lies(ohneGelaende.replace(/^#(?:3|4|5|6)\d=.*\n/gm, "")), /Keine Bauteile/);
});

it("the EPSG code is read, never guessed from another number; without one the name of the system stays (finding D-11)", () => {
  for (const text of ["EPSG:25832", "epsg 25832", "25832", "ETRS89 / UTM 32N (EPSG:25832), DHHN2016", "urn:ogc:def:crs:EPSG::25832",
    "EPSG-Code 25832", "EPSG-Code: 25832", "EPSG Nr. 25832", "EPSG-Code Nr. 25832", "EPSG=25832", "EPSG_25832", "EPSG-25832"]) assert.equal(epsgAus(text), "25832", text);
  for (const text of ["ETRS89/UTM 32N, DHHN2016", "WGS 1984 UTM 32N", "Nummer 1234567", "EPSG:1234567", "EPSG-Code 1234567", "EPSG unbekannt, DHHN2016", "", null]) assert.equal(epsgAus(text), null, String(text));
  const sys = (/** @type {string} */ crs) => kind(xmlBaum(landXml({ projekt: "P", crs })), "CoordinateSystem");
  assert.deepEqual(sys("ETRS89/UTM 32N, DHHN2016").attrs, { name: "ETRS89/UTM 32N, DHHN2016" });
  assert.equal(sys(""), null);
});
