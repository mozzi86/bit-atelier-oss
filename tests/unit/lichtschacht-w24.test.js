// W-1118-24 (work plan 2.5): light well of a basement window (bauteil/lichtschacht.js) and its outputs — plan and section on the
// sheet, elevation, IFC; W-1118-27: clear height per storey (bauteil/lichteGeschosshoehe.js).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lichtschachtVon, lichtschachtKoerper, lichtschachtGrundriss, lichtschachtImSchnitt, kellerfensterPruefung, LICHTSCHACHT_STANDARD, LICHTSCHACHT_TIEF_M } from "@core/lib/bauteil/lichtschacht.js";
import { lichteHoehenJeGeschoss, geschosshoeheFuerLichteHoehe } from "@core/lib/bauteil/lichteGeschosshoehe.js";
import { gelaendeEbenen, hoeheBei } from "@core/lib/massing/gelaendeEbenen.js";
import { planGrafik, schnittGrafik } from "@designer/lib/vektorPlan.js";
import { ansichtGrafik } from "@designer/lib/ansichtGrafik.js";
import { exportIFC } from "@designer/lib/ifcExport.js";
import { efhModell, EFH_108, EFH_FOOTPRINT } from "./fixtures/efh-108.js";

const nahe = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const haus = efhModell();
const gs = EFH_108.geschosse;
/** east hull wall of the basement (edge 1: (5.7, −5.1) → (5.7, 5.1)), the well in its middle lies on the section plane z = 0 */
const ostKG = haus.walls.find((/** @type {any} */ w) => w.level === -1 && w.edge === 1);
/** a basement window 1.00 × 0.75 m, sill 1.60 m above the basement floor (−2.75) → sill −1.15, head −0.40 */
const FENSTER = { u: 5.1, breite_m: 1.0, bruestung_m: -1.15, oben_m: -0.4 };
const wand = { a: ostKG.a, b: ostKG.b, dicke_m: ostKG.thickness, versatz_m: 0, level: -1 };

describe("W-1118-24 Lichtschacht: Datensatz und Körper", () => {
  it("ohne Feld kein Schacht; leerer Datensatz / true = Standard; Werte begrenzt", () => {
    assert.equal(lichtschachtVon({}), null);
    assert.equal(lichtschachtVon({ lichtschacht: undefined }), null);
    assert.deepEqual(lichtschachtVon({ lichtschacht: {} }), { tiefe_m: 0.4, breite_m: null, rost: "maschen" });
    assert.deepEqual(lichtschachtVon({ lichtschacht: true }), { tiefe_m: 0.4, breite_m: null, rost: "maschen" });
    assert.deepEqual(lichtschachtVon({ lichtschacht: { tiefe_m: 0.6, breite_m: 1.5, rost: "befahrbar" } }), { tiefe_m: 0.6, breite_m: 1.5, rost: "befahrbar" });
    assert.equal(lichtschachtVon({ lichtschacht: { tiefe_m: 0.01 } })?.tiefe_m, 0.2);
  });

  it("Körper vor der Außenfläche, Breite = Fenster + 2 × 0,10 m, Boden 0,15 m unter der Brüstung, Rost auf dem Gelände", () => {
    const k = lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: () => -0.2, schacht: lichtschachtVon({ lichtschacht: {} }) });
    assert.ok(k);
    nahe(k.normale.x, 1); // out of the building = east
    nahe(k.innen[0].x, 5.7 + ostKG.thickness / 2); // starts at the outer face (centred wall)
    nahe(k.innen[2].x, 5.7 + ostKG.thickness / 2 + 0.4);
    nahe(k.breite_m, 1.0 + 2 * LICHTSCHACHT_STANDARD.seitlich_m);
    nahe(k.boden_m, -1.3);
    nahe(k.oben_m, -0.2);
    nahe(k.hoehe_m, 1.1);
    assert.equal(k.quelle, "gelaende");
    assert.equal(k.level, -1);
  });

  it("Gelände je Gebäudeecke (108-10b): die Rostoberkante folgt dem höchsten Punkt an der Außenkante", () => {
    // slope falling to the east and south: the corner heights of the layer gelaende_layer
    const punkte = { punkte: [{ x: -5.7, z: -5.1, neu_m: 0 }, { x: 5.7, z: -5.1, neu_m: -1.0 }, { x: 5.7, z: 5.1, neu_m: -1.6 }, { x: -5.7, z: 5.1, neu_m: -0.6 }] };
    const g = gelaendeEbenen({ umriss: EFH_FOOTPRINT, punkte });
    assert.equal(g.quelleNeu, "ecken");
    const fn = (/** @type {{x: number, z: number}} */ p) => hoeheBei(/** @type {any} */ (g.neu), p);
    // a deeper window (sill 0.75 m above the basement floor) so the well top is governed by the ground, not by its least height
    const k = lichtschachtKoerper({ wand, ...FENSTER, bruestung_m: -2.0, oben_m: -1.25, umriss: EFH_FOOTPRINT, hoeheFn: fn, schacht: lichtschachtVon({ lichtschacht: {} }) });
    assert.ok(k);
    const hoechster = Math.max(...k.aussen.map(fn));
    nahe(k.oben_m, Math.round(hoechster * 100) / 100, 0.006);
    assert.ok(k.oben_m < -1.0 && k.oben_m > -1.6, `oben ${k.oben_m}`); // between the two east corners
  });

  it("ohne Gelände: Oberkante = Sturz (Annahme), Quelle 'annahme'", () => {
    const k = lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: null, schacht: lichtschachtVon({ lichtschacht: { breite_m: 1.6 } }) });
    assert.ok(k);
    assert.equal(k.quelle, "annahme");
    nahe(k.oben_m, -0.4);
    nahe(k.breite_m, 1.6);
  });

  it("Grundriss: U-förmiger Körper (8 Punkte), Roststriche quer zur Wand", () => {
    const k = /** @type {any} */ (lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: () => 0, schacht: lichtschachtVon({ lichtschacht: {} }) }));
    const g = lichtschachtGrundriss(k);
    assert.equal(g.koerper.length, 8);
    assert.equal(g.rost.length, 11); // 1.20 m / 0.10 m − 1
    for (const [p, q] of g.rost) { nahe(p.z, q.z); nahe(q.x - p.x, 0.4); }
  });

  it("Schnitt A-A (z = 0): Körper und lichter Schacht geschnitten; B-B (x = 0) trifft ihn nicht", () => {
    const k = /** @type {any} */ (lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: () => -0.2, schacht: lichtschachtVon({ lichtschacht: {} }) }));
    const s = lichtschachtImSchnitt(k, "x");
    assert.ok(s && s.innen);
    nahe(s.aussen.s_von_m, 5.7 + ostKG.thickness / 2);
    nahe(s.aussen.s_bis_m, 5.7 + ostKG.thickness / 2 + 0.48);
    nahe(s.innen.s_bis_m, 5.7 + ostKG.thickness / 2 + 0.4);
    nahe(s.h_unten_m, -1.38);
    assert.equal(lichtschachtImSchnitt(k, "z"), null);
  });

  it("Prüfung: Brüstung unter Gelände ohne Schacht = Warnung; mit Schacht = erfüllt; tiefer Schacht = Hinweis", () => {
    assert.equal(kellerfensterPruefung({ unter_m: 0.4, schacht: null }).code, "ohne_schacht");
    assert.equal(kellerfensterPruefung({ unter_m: 0.4, schacht: null }).status, "warn");
    assert.equal(kellerfensterPruefung({ unter_m: -0.3, schacht: null }).status, "pass");
    const k = /** @type {any} */ (lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: () => -0.2, schacht: lichtschachtVon({ lichtschacht: {} }) }));
    assert.equal(kellerfensterPruefung({ unter_m: 0.95, schacht: k }).code, "mit_schacht");
    assert.equal(kellerfensterPruefung({ unter_m: 2, schacht: { ...k, hoehe_m: LICHTSCHACHT_TIEF_M + 0.2 } }).code, "schacht_tief");
  });
});

describe("W-1118-24 Lichtschacht in Plan, Schnitt, Ansicht und IFC", () => {
  const k = /** @type {any} */ ({ ...lichtschachtKoerper({ wand, ...FENSTER, umriss: EFH_FOOTPRINT, hoeheFn: () => -0.2, schacht: lichtschachtVon({ lichtschacht: {} }) }), schluessel: "env:-1:1:0" });
  it("Planblatt: im Kellergeschoss gezeichnet (Körper geschnitten, Rost), nicht im EG, ohne Liste nichts", () => {
    const kg = planGrafik({ model: haus, level: -1, geschosse: gs, lichtschaechte: [k] });
    const ls = kg.elemente.filter((e) => e.ebene === "lichtschacht");
    assert.ok(ls.some((e) => e.pts.length === 8 && e.fill && e.fill !== "#ffffff"));
    assert.ok(ls.filter((e) => e.offen).length >= 10);
    assert.equal(planGrafik({ model: haus, level: 0, geschosse: gs, lichtschaechte: [k] }).elemente.some((e) => e.ebene === "lichtschacht"), false);
    assert.equal(planGrafik({ model: haus, level: -1, geschosse: gs }).elemente.some((e) => e.ebene === "lichtschacht"), false);
  });
  it("Schnitt A-A: Schacht geschnitten mit Rostlinie; ohne Liste unverändert", () => {
    const mit = schnittGrafik({ model: haus, geschosse: gs, achse: "x", lichtschaechte: [k] });
    const ohne = schnittGrafik({ model: haus, geschosse: gs, achse: "x" });
    assert.ok(mit.elemente.filter((e) => e.ebene === "lichtschacht").length >= 3);
    assert.deepEqual(ohne.elemente, schnittGrafik({ model: haus, geschosse: gs, achse: "x", lichtschaechte: [] }).elemente);
  });
  it("Ansicht Ost zeigt den Rost auf dem Gelände, Ansicht West nicht", () => {
    const ost = ansichtGrafik({ model: haus, richtung: "ost", lichtschaechte: [k] });
    const rost = ost.elemente.filter((e) => e.ebene === "lichtschacht" && e.offen);
    assert.equal(rost.length, 1);
    nahe(rost[0].pts[0].z, 0.2);
    assert.equal(ansichtGrafik({ model: haus, richtung: "west", lichtschaechte: [k] }).elemente.some((e) => e.ebene === "lichtschacht"), false);
  });
  it("IFC: ein IfcBuildingElementProxy 'Lichtschacht' mit Pset, stabile GUID; ohne Liste nichts", () => {
    const mit = exportIFC(haus, { geschosse: gs, lichtschaechte: [k] });
    assert.equal((mit.match(/IFCBUILDINGELEMENTPROXY\('[^']+',\$,'Lichtschacht'/g) || []).length, 1);
    assert.ok(mit.includes("'Pset_BIT_Lichtschacht'"));
    assert.equal(exportIFC(haus, { geschosse: gs, lichtschaechte: [k] }).match(/IFCBUILDINGELEMENTPROXY\('([^']+)'/)?.[1], mit.match(/IFCBUILDINGELEMENTPROXY\('([^']+)'/)?.[1]);
    const ohne = exportIFC(haus, { geschosse: gs });
    assert.equal(ohne.includes("Lichtschacht"), false);
  });
});

describe("W-1118-27 lichte Höhe je Geschoss", () => {
  it("lichte Höhe = Geschosshöhe − Hüllplatte (0,25 m) für KG, EG und DG ohne Kniestock", () => {
    const z = new Map(lichteHoehenJeGeschoss({ model: haus, geschosse: gs }).map((r) => [r.level, r]));
    nahe(/** @type {number} */ (z.get(-1)?.lichte_m), 2.5);
    nahe(/** @type {number} */ (z.get(0)?.lichte_m), 2.65);
    nahe(/** @type {number} */ (z.get(1)?.lichte_m), 2.35);
    nahe(/** @type {number} */ (z.get(0)?.deckenDicke_m), 0.25);
  });
  it("dickere Hüllplatten verkleinern die lichte Höhe; eine Eingabe setzt die Geschosshöhe um die Differenz", () => {
    const dick = efhModell({ deckenDicke: 0.3 });
    const eg = /** @type {any} */ (lichteHoehenJeGeschoss({ model: dick, geschosse: gs }).find((r) => r.level === 0));
    nahe(eg.lichte_m, 2.6);
    nahe(/** @type {number} */ (geschosshoeheFuerLichteHoehe(eg, 2.5)), 2.8);
    assert.equal(geschosshoeheFuerLichteHoehe(eg, 0), null);
    // the new storey height really gives the wanted clear height
    const neu = gs.map((g) => (g.level === 0 ? { ...g, hoehe_m: 2.8 } : g));
    const eg2 = /** @type {any} */ (lichteHoehenJeGeschoss({ model: efhModell({ deckenDicke: 0.3, geschosse: neu }), geschosse: neu }).find((r) => r.level === 0));
    nahe(eg2.lichte_m, 2.5);
  });
  it("Dachgeschoss mit Kniestock: keine lichte Höhe hier (124-12 rechnet sie unter dem Dach)", () => {
    const z = lichteHoehenJeGeschoss({ model: { ...haus, kniestock_m: 1 }, geschosse: gs });
    assert.equal(z.find((r) => r.level === 1)?.lichte_m, null);
    assert.ok(z.find((r) => r.level === 0)?.lichte_m != null);
  });
});
