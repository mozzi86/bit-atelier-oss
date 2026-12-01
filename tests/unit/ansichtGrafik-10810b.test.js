// W-1118-23 (108-10b): the elevation graphic — facades and roof facing the viewer, terrain line, plinth, stair, level marks.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBuildingModel } from "@core/lib/buildingModel";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { flaecheDurchPunkte } from "@core/lib/massing/gelaendeEcken.js";
import { aussentreppeBedarf } from "@core/lib/massing/gelaendeSockel.js";
import { ansichtGrafik, ANSICHT_NAMEN } from "@designer/lib/ansichtGrafik";

const FP = [{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }];
const model = createBuildingModel({ footprintM: FP, storeys: 2, storeyHeight: 3, untergeschosse: 1, dachform: "sattel", dachneigung: 35 });
const dach = globalesDach(model, "sattel", 35);
/** Ground falling to the south: north wall at ±0,00, south wall 1,20 m lower. */
const hang = flaecheDurchPunkte([{ x: -6, z: -5, h: 0 }, { x: 6, z: -5, h: 0 }, { x: 6, z: 5, h: -1.2 }, { x: -6, z: 5, h: -1.2 }]);
const ebenen = (/** @type {any} */ g, /** @type {string} */ e) => g.elemente.filter((/** @type {any} */ x) => x.ebene === e);

describe("W-1118-23 Ansichten mit Gelände", () => {
  it("Südansicht: Fassade, Dach, Sockel bis zum Gelände, Geländelinie 3 m über das Haus, Name", () => {
    const g = ansichtGrafik({ model, dach, richtung: "sued", gelaende: { bestand: hang } });
    assert.ok(g.bbox);
    assert.ok(ebenen(g, "fassade").length >= 1);
    assert.ok(ebenen(g, "dach").length >= 1, "eaves side: the roof face is seen");
    const sockel = ebenen(g, "sockel");
    assert.ok(sockel.length === 2, "tinted plinth + its top line at ±0,00");
    const tiefster = Math.max(...sockel[0].pts.map((/** @type {any} */ p) => p.z));
    assert.ok(tiefster > 1.15 && tiefster < 1.3, `plinth reaches the ground at about −1,20 m (z = ${tiefster})`);
    const linie = ebenen(g, "gelaende_bestand").find((/** @type {any} */ e) => e.offen);
    assert.ok(linie);
    assert.equal(linie.pts[0].x, -9); assert.equal(linie.pts[linie.pts.length - 1].x, 9);
    const texte = g.elemente.filter((/** @type {any} */ e) => e.art === "text").map((/** @type {any} */ e) => e.text);
    assert.ok(texte.includes(ANSICHT_NAMEN.sued));
    assert.ok(texte.some((t) => t.startsWith("±0,00")));
    assert.ok(texte.some((t) => t.includes("Traufe")) && texte.some((t) => t.includes("First")));
  });

  it("Giebelseite zeigt das Giebeldreieck statt der Dachfläche; Nordansicht ohne Sockel", () => {
    const ost = ansichtGrafik({ model, dach, richtung: "ost", gelaende: { bestand: hang } });
    assert.equal(ebenen(ost, "dach").length, 0);
    assert.ok(ebenen(ost, "fassade").some((/** @type {any} */ e) => e.pts.length === 3), "gable triangle");
    const nord = ansichtGrafik({ model, dach, richtung: "nord", gelaende: { bestand: hang } });
    assert.equal(ebenen(nord, "sockel").length, 0);
  });

  it("neues Gelände: dick durchgezogen, Bestand gestrichelt, Abtrag/Auftrag markiert", () => {
    const neu = flaecheDurchPunkte([{ x: -6, z: -5, h: 0 }, { x: 6, z: -5, h: 0 }, { x: 6, z: 5, h: -0.3 }, { x: -6, z: 5, h: -0.3 }]);
    const g = ansichtGrafik({ model, dach, richtung: "sued", gelaende: { bestand: hang, neu } });
    assert.ok(ebenen(g, "gelaende_bestand").some((/** @type {any} */ e) => e.dash === "4 2"));
    assert.ok(ebenen(g, "gelaende_neu").length === 1);
    assert.ok(ebenen(g, "erdbau_auftrag").length > 0);
  });

  it("Außentreppe vor dem Südeingang: Blöcke von vorn und von der Seite, nicht von hinten; Öffnungen nur auf sichtbaren Wänden", () => {
    const wand = { a: { x: 6, z: 5 }, b: { x: -6, z: 5 } };
    const treppe = aussentreppeBedarf({ ...wand, u: 6, breite_m: 1.1, schwelle_m: 0, umriss: FP, hoeheFn: hang });
    assert.ok(treppe && treppe.noetig);
    const tuer = { ...wand, u: 6, breite_m: 1.1, unten_m: 0, oben_m: 2.1, art: "door" };
    const sued = ansichtGrafik({ model, dach, richtung: "sued", gelaende: { bestand: hang }, treppe, treppeWand: wand, oeffnungen: [tuer] });
    assert.equal(ebenen(sued, "treppe").filter((/** @type {any} */ e) => e.art === "poly").length, treppe.stufen);
    assert.equal(ebenen(sued, "oeffnung").length, 1);
    const ost = ansichtGrafik({ model, dach, richtung: "ost", gelaende: { bestand: hang }, treppe, treppeWand: wand, oeffnungen: [tuer] });
    assert.ok(ebenen(ost, "treppe").length > 0);
    assert.equal(ebenen(ost, "oeffnung").length, 0);
    const nord = ansichtGrafik({ model, dach, richtung: "nord", gelaende: { bestand: hang }, treppe, treppeWand: wand });
    assert.equal(ebenen(nord, "treppe").length, 0);
  });

  it("ohne Gelände: Linie auf ±0,00; ohne Umriss: leer", () => {
    const g = ansichtGrafik({ model, dach, richtung: "west" });
    const l = ebenen(g, "gelaende").find((/** @type {any} */ e) => e.offen);
    assert.ok(l.pts.every((/** @type {any} */ p) => p.z === 0));
    assert.deepEqual(ansichtGrafik({ model: { footprint: [] }, richtung: "sued" }), { elemente: [], bbox: null, markiert: [] });
  });
});
