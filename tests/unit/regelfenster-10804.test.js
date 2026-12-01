// 108-04: rule windows and the entrance from ONE source (@core/lib/bauteil/regelOeffnungen.js) for 3D, plan, section, elevations,
// IFC, quantities and the exposé; the section shows every hull opening (incl. the 124-10 floor-to-ceiling window with its transom);
// 124-10 × 108-10b: the fall height of that window comes from the terrain in front of it. Neutral box house, no project data.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBuildingModel } from "@core/lib/buildingModel";
import {
  autoEnvOpenings, regelOeffnungenFuerPlan, kanteSetzen, kantenWahl, entranceOpening, eingangDesDatensatzes, AUTO_WINDOW,
} from "@core/lib/bauteil/regelOeffnungen.js";
import * as altPfad from "@designer/lib/autoOpenings";
import { huellOeffnungenListe, oeffnungenImSchnitt } from "@core/lib/bauteil/huellOeffnungen.js";
import { fallhoeheVorOeffnung } from "@core/lib/massing/gelaendePruefung.js";
import { classifiedElements } from "@core/lib/bimClassification.js";
import { schnittGrafik, planGrafik } from "@designer/lib/vektorPlan";
import { ansichtGrafik } from "@designer/lib/ansichtGrafik";
import { exportIFC } from "@designer/lib/ifcExport";

const FP = [{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }];
const haus = (/** @type {Record<string, any>} */ anders = {}) => createBuildingModel({ footprintM: FP.map((p) => ({ ...p })), storeys: 2, storeyHeight: 3, ...anders });
const fenster = (/** @type {any[]} */ l, /** @type {number} */ level, /** @type {number} */ edge) => l.filter((o) => o.kind === "window" && o.level === level && o.edge === edge);
/** flat terrain raster (gelaendeEbenen format) at height h (m relative to ±0,00) */
const flach = (/** @type {number} */ h) => ({ nx: 21, ny: 21, zelle: 2, x0: -20, y0: -20, h: Array(21 * 21).fill(h) });
const ANSICHT = { strukturdarstellung: "gesamt", optionen: null, regeln: null };

describe("108-04 eine Quelle der Regelöffnungen", () => {
  it("der alte Pfad @designer/lib/autoOpenings liefert dieselben Funktionen (Umzug nach @core mit Re-Export)", () => {
    assert.equal(altPfad.autoEnvOpenings, autoEnvOpenings);
    assert.equal(altPfad.entranceOpening, entranceOpening);
    assert.equal(altPfad.AUTO_WINDOW, AUTO_WINDOW);
    assert.equal(typeof altPfad.fensterJeRaum, "function", "fensterJeRaum bleibt in @designer");
  });

  it("D-EFH-03: eine Kante mit eigener Öffnung bekommt keine Regelfenster, die anderen Kanten bleiben", () => {
    const m = haus();
    const ohne = autoEnvOpenings(m.walls, {}, []);
    assert.ok(fenster(ohne, 0, 2).length >= 3, "12-m-Kante: drei Regelfenster");
    const mit = autoEnvOpenings(m.walls, {}, [{ level: 0, edge: 2, u: 1, width: 0.8, kind: "door" }]);
    assert.equal(fenster(mit, 0, 2).length, 0);
    assert.equal(fenster(mit, 0, 1).length, fenster(ohne, 0, 1).length);
    assert.equal(fenster(mit, 1, 2).length, fenster(ohne, 1, 2).length, "anderes Geschoss unberührt");
  });

  it("Kantenschalter: an hebt D-EFH-03 auf (überlappende bleiben weg), aus schaltet ab, automatisch = Hausregel", () => {
    const m = haus();
    const placed = [{ level: 0, edge: 2, u: 6, width: 1.4 }];
    const an = kanteSetzen(null, { level: 0, edge: 2 }, true);
    assert.deepEqual(an, { kanten: { "0:2": true } });
    assert.equal(kantenWahl(an, { level: 0, edge: 2 }), true);
    const l = autoEnvOpenings(m.walls, { autoFenster: an }, placed);
    assert.equal(fenster(l, 0, 2).length, fenster(autoEnvOpenings(m.walls, {}, []), 0, 2).length - 1, "nur das überlappende entfällt");
    const aus = kanteSetzen(an, { level: 0, edge: 1 }, false);
    assert.equal(fenster(autoEnvOpenings(m.walls, { autoFenster: aus }, []), 0, 1).length, 0);
    assert.equal(kanteSetzen(kanteSetzen(an, { level: 0, edge: 2 }, undefined), { level: 0, edge: 1 }, undefined), null, "leer = kein Feld");
    assert.equal(autoEnvOpenings(m.walls, { autoFenster: { aus: true } }, []).filter((o) => o.kind === "window").length, 0);
  });

  it("Keller: ohne Freigabe keine Regelfenster; freigegeben nur über dem Gelände (108-10)", () => {
    const m = haus({ untergeschosse: 1 });
    const frei = kanteSetzen(null, { level: -1, edge: 0 }, true);
    assert.equal(fenster(autoEnvOpenings(m.walls, {}, []), -1, 0).length, 0);
    assert.ok(fenster(autoEnvOpenings(m.walls, { autoFenster: frei }, []), -1, 0).length > 0, "freigegeben ohne Gelände");
    const tief = autoEnvOpenings(m.walls, { autoFenster: frei, gelaendeFn: () => -3, umriss: m.footprint }, []);
    assert.ok(fenster(tief, -1, 0).length > 0, "Gelände unter der Brüstung");
    const hoch = autoEnvOpenings(m.walls, { autoFenster: frei, gelaendeFn: () => 0, umriss: m.footprint }, []);
    assert.equal(fenster(hoch, -1, 0).length, 0, "Brüstung unter dem Gelände");
  });

  it("Plan-Liste: die Liste des Studios gilt; eingang null ohne Tür; ein übergebener Eingang ersetzt die Vorgabe", () => {
    const m = haus();
    const liste = autoEnvOpenings(m.walls, {}, []);
    assert.equal(regelOeffnungenFuerPlan(m, [], liste, null, undefined), liste);
    assert.equal(regelOeffnungenFuerPlan(m, [], null, null, null).some((o) => o.kind === "door"), false);
    const tuer = entranceOpening(m.walls, { edge: 1, uRel: 0.25, width: 1.0 });
    const mitTuer = regelOeffnungenFuerPlan(m, [], null, null, tuer);
    assert.deepEqual(mitTuer.filter((o) => o.kind === "door"), [tuer]);
  });

  it("PDF-Grundriss: Eingang an Lage und Breite aus entranceCfg, Regelfenster wie 3D", () => {
    const m = haus();
    const tuer = entranceOpening(m.walls, { edge: 1, uRel: 0.25, width: 1.0 });
    const g = planGrafik({ model: m, level: 0, massstab: 100, ansicht: ANSICHT, eingang: tuer });
    const breiten = g.elemente.filter((e) => e.ebene === "oeffnung" && e.fill === "#ffffff").map((e) => Math.hypot(e.pts[1].x - e.pts[0].x, e.pts[1].z - e.pts[0].z));
    assert.ok(breiten.some((b) => Math.abs(b - 1.0) < 1e-9), breiten.join(", "));
    assert.ok(!breiten.some((b) => Math.abs(b - 1.2) < 1e-9), "keine Vorgabe-Tür 1,20 m");
    const regel = autoEnvOpenings(m.walls, { entrance: { edge: 1, uRel: 0.25, width: 1.0 } }, []).filter((o) => o.level === 0);
    assert.equal(breiten.length, regel.length, "ein Symbol je Listeneintrag des Erdgeschosses");
  });
});

describe("108-04 Schnitt, Ansicht und Exposé aus der einen Hüllliste", () => {
  const RAUMHOCH = { level: 0, edge: 0, u: 3, kind: "window", typeId: "raumhochFest", _idx: 1 };

  it("Schnitt: alle Öffnungen der Rückwand mit echter Größe, raumhohes Fenster mit Riegel auf 0,90 m", () => {
    const m = haus();
    const regel = autoEnvOpenings(m.walls, {}, [RAUMHOCH]);
    const liste = huellOeffnungenListe({ walls: m.walls, placed: [RAUMHOCH], regel });
    const proj = oeffnungenImSchnitt(m, liste, -6, 6);
    const eigen = proj.filter((o) => o.quelle === "eigen");
    assert.equal(eigen.length, 1);
    assert.ok(Math.abs(eigen[0].oben_m - eigen[0].unten_m - 2.35) < 1e-9, "Typhöhe 2,35 m");
    assert.ok(Math.abs(/** @type {number} */ (eigen[0].riegel_h_m) - 0.9) < 1e-9);
    assert.equal(proj.filter((o) => o.quelle === "regel" && o.level === 0 && o.kind === "window").length, 0, "D-EFH-03 auf Kante 0");
    const g = schnittGrafik({ model: m, storeyHeight: 3, oeffnungen: liste });
    const oe = g.elemente.filter((e) => e.ebene === "oeffnung");
    assert.equal(oe.filter((e) => e.offen).length, 1, "eine Riegellinie");
    assert.ok(oe.some((e) => e.offen && e.pts.every((/** @type {any} */ p) => Math.abs(p.z + 0.9) < 1e-9)));
    // the entrance (default: edge 0, middle) is in the list and in the section as well
    assert.ok(proj.some((o) => o.kind === "door"));
  });

  it("ohne Liste zeichnet der Schnitt die Regelfenster wie vor 108-04 (ohne Eingang)", () => {
    const m = haus();
    const g = schnittGrafik({ model: m, storeyHeight: 3 });
    const n = g.elemente.filter((e) => e.ebene === "oeffnung").length;
    assert.equal(n, autoEnvOpenings(m.walls, { entrance: { enabled: false } }, []).filter((o) => o.edge === 0).length);
  });

  it("Ansicht: Riegel der Festverglasung als Linie in der Öffnung", () => {
    const m = haus();
    const liste = huellOeffnungenListe({ walls: m.walls, placed: [RAUMHOCH], regel: [] });
    const w = m.walls.find((x) => x.level === 0 && x.edge === 0);
    const o = liste[0];
    const oeffnungen = [{ a: w.a, b: w.b, u: o.u, breite_m: o.width, unten_m: o.unten_m, oben_m: o.unten_m + o.height, art: o.kind, riegel_m: o.unten_m + /** @type {number} */ (o.riegel_m) }];
    const richtungen = /** @type {const} */ (["sued", "nord", "ost", "west"]);
    const mitRiegel = richtungen.map((r) => ansichtGrafik({ model: m, richtung: r, oeffnungen }).elemente.filter((e) => e.ebene === "oeffnung" && e.offen).length);
    assert.equal(mitRiegel.reduce((s, x) => s + x, 0), 1, "genau eine Ansicht sieht die Wand mit dem Riegel");
  });
});

describe("124-10 × 108-10b Absturzhöhe aus dem Gelände je Fenster", () => {
  const OG = { level: 1, edge: 0, u: 3, kind: "window", typeId: "raumhochFest", _idx: 1 };

  it("fallhoeheVorOeffnung: Boden minus tiefstes Gelände davor; Innenwand und ohne Gelände null", () => {
    const m = haus();
    const w = m.walls.find((x) => x.level === 1 && x.edge === 0);
    const r = fallhoeheVorOeffnung({ a: w.a, b: w.b, u: 3, breite_m: 1.25, boden_m: 3, umriss: m.footprint, hoeheFn: (p) => (p.x < -2 ? -10 : -1) });
    assert.deepEqual(r, { fallhoehe_m: 13, gelaende_m: -10 });
    assert.equal(fallhoeheVorOeffnung({ a: w.a, b: w.b, u: 3, breite_m: 1, boden_m: 3, umriss: m.footprint, hoeheFn: null }), null);
    const innen = fallhoeheVorOeffnung({ a: { x: 0, z: -5 }, b: { x: 0, z: 5 }, u: 5, breite_m: 1, boden_m: 3, umriss: m.footprint, hoeheFn: () => -10 });
    assert.equal(innen, null, "Innenwand: kein Gelände davor");
  });

  it("Hüllliste: Fallhöhe 13 m → Absturzsicherung 1,10 m (BayBO Art. 36 Abs. 4), ohne Gelände 0,90 m", () => {
    const m = haus();
    const fall = (/** @type {number} */ h) => (/** @type {any} */ o, /** @type {any} */ w, /** @type {any} */ ms, /** @type {number} */ u) =>
      fallhoeheVorOeffnung({ a: w.a, b: w.b, u, breite_m: ms.w, boden_m: w.elevation, umriss: m.footprint, hoeheFn: () => h })?.fallhoehe_m ?? null;
    const tief = huellOeffnungenListe({ walls: m.walls, placed: [OG], regel: [], fallhoehe: fall(-10) })[0];
    assert.equal(tief.fallhoehe_m, 13);
    assert.equal(tief.absturzhoehe_m, 1.1);
    assert.equal(tief.riegel_m, 1.1);
    const ohne = huellOeffnungenListe({ walls: m.walls, placed: [OG], regel: [] })[0];
    assert.equal(ohne.fallhoehe_m, 3, "Wandunterkante über ±0,00 wie bisher");
    assert.equal(ohne.absturzhoehe_m, 0.9);
  });

  it("IFC: Pset_BIT_Absturzsicherung liest das Gelände der Option gelaende; ohne Gelände wie bisher", () => {
    const m = haus();
    const ohne = exportIFC(m, { envOpenings: [OG] });
    const mit = exportIFC(m, { envOpenings: [OG], gelaende: { bestand: flach(-10), neu: null } });
    const wert = (/** @type {string} */ t, /** @type {string} */ name) => Number((t.match(new RegExp(`'${name}',\\$,IFC[A-Z]+\\(([-0-9.]+)\\)`)) || [])[1]);
    assert.equal(wert(ohne, "Absturzsicherung_Hoehe"), 0.9);
    assert.equal(wert(ohne, "Absturzhoehe"), 3);
    assert.equal(wert(mit, "Absturzsicherung_Hoehe"), 1.1);
    assert.equal(wert(mit, "Absturzhoehe"), 13);
  });
});

describe("108-04 Mengen: Regelfenster und Eingang als eigene Zeilen", () => {
  it("auto-window-* und auto-door wie die Liste von 3D/IFC; Kante mit eigener Öffnung ohne Regelfenster", () => {
    const satz = { footprintM: FP, storeys: 2, storeyHeight: 3, envOpenings: [{ level: 0, edge: 2, u: 2, kind: "window", typeId: "single", _idx: 1 }] };
    const els = classifiedElements(satz);
    const auto = els.filter((e) => String(e.id).startsWith("auto-"));
    const erwartet = autoEnvOpenings(haus().walls, { entrance: eingangDesDatensatzes(satz) || undefined }, [{ level: 0, edge: 2, u: 2, width: 1.0 }]);
    assert.equal(auto.length, erwartet.length);
    assert.equal(auto.filter((e) => e.kind === "door").length, 1);
    assert.ok(!auto.some((e) => String(e.id).startsWith("auto-window-0-2-")), "D-EFH-03");
    assert.ok(auto.every((e) => e.mengen.count === 1 && e.status === null));
    assert.equal(classifiedElements({ storeys: 2 }).filter((e) => String(e.id).startsWith("auto-")).length, 0, "ohne eigenen Umriss keine Zeilen");
  });
});
