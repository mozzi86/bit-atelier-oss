// Unit tests for W-1118-11 / work plan 3.2: movement areas per furniture type (@core/lib/bewegungsflaeche.js) — norm values
// (DIN 18022 / DIN 18011 / Blatt 07 / ASR A1.2 / DIN 18040-2, all [ASSUMED] guide values), the item frame (front = +y at rot 0,
// quarter turns clockwise like exposeMoebel.moebelPunkt) and the collision rules: areas may overlap each other, never a body,
// a wall or a door swing. All lengths in metres.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  bewegungsflaecheBerechnen, bewegungsTeile, koerperBox, normFuer, tuerAufschlagFlaeche, BEWEGUNG_NORM, QUELLEN,
} from "../../packages/nova-core/src/lib/bewegungsflaeche.js";
import { alleKatalogTypen, moebelById } from "../../packages/nova-designer/src/lib/moebel.js";
import {
  bewegungsPruefung, bewegungsRechtecke, raumTueren, innenWaende, blattMoebel, modellTuerFlaechen, BEWEGUNG_TEXTE,
} from "../../packages/nova-designer/src/lib/moebelBewegung.js";
import { planGrafik } from "../../packages/nova-designer/src/lib/vektorPlan.js";
import { grundrissDxfDaten } from "../../packages/nova-designer/src/lib/dxfPlaene.js";
import { EN as EN_BEWEGUNG } from "../../packages/nova-core/src/lib/i18nTeile/bewegung-w111811.js";

const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
/** bounding box of a polygon */
const bb = (/** @type {Array<{x:number,y:number}>} */ p) => ({
  x0: Math.min(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), x1: Math.max(...p.map((q) => q.x)), y1: Math.max(...p.map((q) => q.y)),
});
/** a piece of the catalogue at a place */
const stueck = (/** @type {string} */ typ, /** @type {number} */ x, /** @type {number} */ y, rot = 0, id = typ) => {
  const t = moebelById(typ);
  return { id, typ, b: t.b, t: t.t, x, y, rot };
};
// a bath 2,40 × 2,00 (x 0…2.4, y 0…2.0); back wall at y = 0, front of objects towards +y
const BAD = { id: "bad", umriss: [{ x: 0, y: 0 }, { x: 2.4, y: 0 }, { x: 2.4, y: 2.0 }, { x: 0, y: 2.0 }] };

describe("W-1118-11 norm table", () => {
  it("has an entry for every catalogue type except the two doors, every entry names a known source", () => {
    const ohne = alleKatalogTypen([]).map((t) => t.id).filter((id) => !BEWEGUNG_NORM[id]);
    assert.deepEqual(ohne.sort(), ["tuer_1010", "tuer_885"]);
    for (const [id, n] of Object.entries(BEWEGUNG_NORM)) assert.ok(QUELLEN[n.quelle], `${id}: ${n.quelle}`);
  });

  it("an own type without entry gets the ASR band only with a user side", () => {
    assert.equal(normFuer({ typ: "eigen-1" }), null);
    assert.equal(normFuer({ typ: "eigen-1", benutzerseite: true })?.seiten[0].tiefe, 1.0);
  });
});

describe("W-1118-11 movement area geometry", () => {
  it("WC: 0,80 wide × 0,75 deep in front (DIN 18022), centred", () => {
    const r = bewegungsflaecheBerechnen(stueck("wc_becken", 1.2, 0.3), BAD);
    const f = bb(r.flaeche);
    nah(f.x0, 0.8); nah(f.x1, 1.6); nah(f.y0, 0.6); nah(f.y1, 1.35);
    assert.equal(r.quelle, QUELLEN.din18022);
    assert.equal(r.stufe, "standard");
  });

  it("washbasin 0,90, double basin keeps its own 1,40 width; shower 0,80, tub 0,90 × 0,75; kitchen 1,20", () => {
    const breite = (/** @type {string} */ typ) => { const f = bb(bewegungsflaecheBerechnen(stueck(typ, 5, 5), null).flaeche); return [Math.round((f.x1 - f.x0) * 100) / 100, Math.round((f.y1 - f.y0) * 100) / 100]; };
    assert.deepEqual(breite("waschtisch"), [0.9, 0.75]);
    assert.deepEqual(breite("doppelwaschtisch"), [1.4, 0.75]);
    assert.deepEqual(breite("dusche_90"), [0.9, 0.75]);
    assert.deepEqual(breite("dusche_80"), [0.8, 0.75]);
    assert.deepEqual(breite("badewanne"), [1.7, 0.75]);
    assert.deepEqual(breite("kuechenzeile_300"), [3.0, 1.2]);
    assert.deepEqual(breite("schreibtisch"), [1.6, 1.0]); // ASR A1.2 as before
  });

  it("turns with the piece: rot 90 puts the front at −x, 180 at −y, 270 at +x", () => {
    const vorn = (/** @type {number} */ rot) => bb(bewegungsflaecheBerechnen(stueck("schrank_100", 0, 0, rot), null).flaeche);
    const r90 = vorn(90); nah(r90.x1, -0.3); nah(r90.x0, -1.2); nah(r90.y0, -0.5); nah(r90.y1, 0.5);
    const r180 = vorn(180); nah(r180.y1, -0.3); nah(r180.y0, -1.2);
    const r270 = vorn(270); nah(r270.x0, 0.3); nah(r270.x1, 1.2);
  });

  it("level B / R (DIN 18040-2): the main area of a sanitary object becomes 1,20 / 1,50 square; R adds 0,90 × 0,70 beside the WC", () => {
    const wc = stueck("wc_becken", 1.2, 0.3);
    const b = bb(bewegungsflaecheBerechnen(wc, BAD, { stufe: "B" }).flaeche);
    nah(b.x1 - b.x0, 1.2); nah(b.y1 - b.y0, 1.2);
    const r = bewegungsflaecheBerechnen(wc, BAD, { stufe: "R" });
    const f = bb(r.flaeche); nah(f.x1 - f.x0, 1.5); nah(f.y1 - f.y0, 1.5);
    assert.deepEqual(r.seiten, ["vorn", "links", "rechts"]);
    const links = bb(r.teile[1]); nah(links.x0, 0.1); nah(links.x1, 1.0); nah(links.y0, 0); nah(links.y1, 0.7);
    // a cupboard (not sanitary) only gets deeper, keeps its width
    const s = bb(bewegungsflaecheBerechnen(stueck("schrank_100", 0, 0), null, { stufe: "R" }).flaeche);
    nah(s.x1 - s.x0, 1.0); nah(s.y1 - s.y0, 1.5);
  });

  it("dining table: 0,80 all round as four parts; pieces without area return empty polygons", () => {
    const r = bewegungsflaecheBerechnen(stueck("esstisch_4", 0, 0), null);
    assert.equal(r.teile.length, 4);
    assert.deepEqual(r.seiten, ["vorn", "hinten", "links", "rechts"]);
    const leer = bewegungsflaecheBerechnen(stueck("nachttisch", 0, 0), null);
    assert.deepEqual(leer.flaeche, []); assert.deepEqual(leer.teile, []);
    assert.deepEqual(bewegungsflaecheBerechnen({ id: "x", typ: "wc_becken", x: 0, y: 0 }, null).flaeche, []); // no size → nothing
  });

  it("bewegungsTeile and koerperBox agree with the item frame", () => {
    const k = koerperBox({ b: 1.0, t: 0.6, x: 0, y: 0, rot: 90 });
    nah(k.x1 - k.x0, 0.6); nah(k.y1 - k.y0, 1.0);
    assert.equal(bewegungsTeile(stueck("couchtisch", 0, 0)).length, 0);
  });
});

describe("W-1118-11 collisions (warnings)", () => {
  it("a WC placed freely in the bath has no collision", () => {
    assert.deepEqual(bewegungsflaecheBerechnen(stueck("wc_becken", 1.2, 0.3), BAD).kollisionen, []);
  });

  it("area outside the room → wand/flaeche; body outside → wand/koerper", () => {
    const r = bewegungsflaecheBerechnen(stueck("wc_becken", 1.2, 1.6), BAD);
    assert.deepEqual(r.kollisionen, [{ art: "wand", id: "bad", grund: "flaeche" }]);
    const aus = bewegungsflaecheBerechnen(stueck("wc_becken", 2.4, 0.3), BAD).kollisionen;
    assert.ok(aus.some((k) => k.art === "wand" && k.grund === "koerper"));
  });

  it("DIN 18022 side distance: WC 0,20 from the side wall (< 0,25) → wand/abstand; 0,25 is fine", () => {
    const zuNah = bewegungsflaecheBerechnen(stueck("wc_becken", 0.4, 0.3), BAD).kollisionen;
    assert.deepEqual(zuNah, [{ art: "wand", id: "bad", grund: "abstand" }]);
    assert.deepEqual(bewegungsflaecheBerechnen(stueck("wc_becken", 0.45, 0.3), BAD).kollisionen, []);
  });

  it("WC beside a washbasin: 0,10 apart → moebel/abstand; the wider basin area then reaches the WC body", () => {
    const wc = stueck("wc_becken", 0.65, 0.3, 0, "wc");
    const wt = stueck("waschtisch", 1.25, 0.275, 0, "wt"); // WC right face 0.85, WT left face 0.95 → 0,10
    const r = bewegungsflaecheBerechnen(wc, BAD, { moebel: [wc, wt] });
    assert.ok(r.kollisionen.some((k) => k.art === "moebel" && k.id === "wt" && k.grund === "abstand"));
    // the basin area is 0,90 wide on a 0,60 basin: 0,15 beyond each face, so a WC 0,10 away stands in it
    assert.ok(r.kollisionen.some((k) => k.art === "flaeche" && k.id === "wt"));
    const wt2 = stueck("waschtisch", 1.5, 0.275, 0, "wt"); // 0,35 apart: fine
    assert.deepEqual(bewegungsflaecheBerechnen(wc, BAD, { moebel: [wc, wt2] }).kollisionen, []);
  });

  it("areas overlapping each other are allowed (DIN 18040-2 / DIN 18022): WC and a basin on the opposite wall", () => {
    const wc = stueck("wc_becken", 0.65, 0.3, 0, "wc"); // area y 0.60 … 1.35
    const wt = stueck("waschtisch", 0.65, 1.725, 180, "wt"); // body y 1.45 … 2.00, area y 0.70 … 1.45
    assert.deepEqual(bewegungsflaecheBerechnen(wc, BAD, { moebel: [wt] }).kollisionen, []);
    assert.deepEqual(bewegungsflaecheBerechnen(wt, BAD, { moebel: [wc] }).kollisionen, []);
  });

  it("another body inside the area → moebel/flaeche; this body inside another's area → flaeche/koerper", () => {
    const sofa = stueck("sofa_3", 2, 0.45, 0, "sofa");
    const sessel = stueck("sessel", 2, 1.4, 0, "sessel"); // body from 0,975: 0,075 in front of the sofa (body to 0,90)
    const r = bewegungsflaecheBerechnen(sofa, null, { moebel: [sessel] });
    assert.deepEqual(r.kollisionen, [{ art: "moebel", id: "sessel", grund: "flaeche" }]);
    const s = bewegungsflaecheBerechnen(sessel, null, { moebel: [sofa] });
    assert.deepEqual(s.kollisionen, [{ art: "flaeche", id: "sofa", grund: "koerper" }]);
  });

  it("chairs, bedside tables and coffee tables may stand in another area (frei); bodies on top of each other → moebel/koerper", () => {
    const tisch = stueck("schreibtisch", 1, 0.4, 0, "tisch");
    const stuhl = stueck("buerostuhl", 1, 1.1, 0, "stuhl");
    assert.deepEqual(bewegungsflaecheBerechnen(tisch, null, { moebel: [stuhl] }).kollisionen, []);
    assert.deepEqual(bewegungsflaecheBerechnen(stuhl, null, { moebel: [tisch] }).kollisionen, []);
    const ueber = bewegungsflaecheBerechnen(stuhl, null, { moebel: [{ ...tisch, y: 1.1 }] }).kollisionen;
    assert.deepEqual(ueber, [{ art: "moebel", id: "tisch", grund: "koerper" }]);
  });

  it("door swing into the area → tuer/flaeche; walls as axis + thickness", () => {
    const wc = stueck("wc_becken", 1.2, 0.3);
    // door hinge at (1.6, 2.0) on the front wall, leaf 0.8 swinging into the room
    const bogen = Array.from({ length: 9 }, (_, i) => { const w = (Math.PI / 2) * (i / 8); return { x: 1.6 - 0.8 * Math.cos(w), y: 2.0 - 0.8 * Math.sin(w) }; });
    const tuer = { id: "t1", scharnier: { x: 1.6, y: 2.0 }, bogen };
    assert.equal(tuerAufschlagFlaeche(tuer).length, 10);
    const r = bewegungsflaecheBerechnen(wc, BAD, { tueren: [tuer] });
    assert.deepEqual(r.kollisionen, [{ art: "tuer", id: "t1", grund: "flaeche" }]);
    const wand = { id: "w1", a: { x: 0, y: 1.0 }, b: { x: 1.0, y: 1.0 }, dicke_m: 0.1 };
    assert.deepEqual(bewegungsflaecheBerechnen(wc, BAD, { waende: [wand] }).kollisionen, [{ art: "wand", id: "w1", grund: "flaeche" }]);
  });

  it("a ceiling clothes line has no floor body", () => {
    const leine = stueck("waescheleine_decke", 1, 1, 0, "leine");
    const wm = stueck("waschmaschine", 1, 0.3, 0, "wm");
    assert.deepEqual(bewegungsflaecheBerechnen(wm, null, { moebel: [leine] }).kollisionen, []);
    assert.deepEqual(bewegungsflaecheBerechnen(leine, null, { moebel: [wm] }).kollisionen, []);
  });

  it("accepts the client projection shape (raum.points with z) and ignores junk neighbours", () => {
    const raum = { points: [{ x: 0, z: 0 }, { x: 2.4, z: 0 }, { x: 2.4, z: 2 }, { x: 0, z: 2 }] };
    const r = bewegungsflaecheBerechnen(stueck("wc_becken", 1.2, 0.3), raum, { moebel: [/** @type {any} */ ({ id: "x" }), null] });
    assert.deepEqual(r.kollisionen, []);
  });
});

describe("W-1118-11 office adapter (moebelBewegung.js)", () => {
  const zone = { name: "Bad", points: [{ x: 0, z: 0 }, { x: 2.4, z: 0 }, { x: 2.4, z: 2.0 }, { x: 0, z: 2.0 }] };

  it("rectangles for the furniture layer carry side and depth; doors have none", () => {
    const r = bewegungsRechtecke({ id: "a", typ: "wc_becken", x: 1.2, y: 0.3, rot: 0 });
    assert.equal(r.length, 1);
    nah(r[0].x, 0.8); nah(r[0].y, 0.6); nah(r[0].w, 0.8); nah(r[0].h, 0.75);
    assert.equal(r[0].seite, "vorn"); nah(r[0].tiefe, 0.75);
    const g = bewegungsRechtecke({ id: "a", typ: "schrank_100", x: 0, y: 0, rot: 90 });
    nah(g[0].tiefe, 0.9);
    assert.deepEqual(bewegungsRechtecke({ id: "t", typ: "tuer_885", x: 0, y: 0, rot: 0 }), []);
  });

  it("room check: warning rows with text keys, ids to colour; a furniture door is an obstacle", () => {
    const items = [
      { id: "wc", typ: "wc_becken", x: 0.4, y: 0.3, rot: 0 }, // 0,20 to the side wall
      { id: "tuer", typ: "tuer_885", x: 1.5, y: 1.95, rot: 180 }, // swings into the room (front = −y at 180°)
    ];
    const tueren = raumTueren(zone, items);
    assert.equal(tueren.length, 1);
    const r = bewegungsPruefung(items, zone, { tueren });
    assert.ok(r.kollisionIds.has("wc"));
    assert.ok(r.warnungen.some((w) => w.schluessel === BEWEGUNG_TEXTE.wand_abstand && w.werte.name === "WC-Becken"));
    for (const w of r.warnungen) assert.equal(w.status, "warn");
  });

  it("every text key and every source has an English entry", () => {
    for (const k of Object.values(BEWEGUNG_TEXTE)) assert.ok(EN_BEWEGUNG[k], k);
    for (const k of Object.values(QUELLEN)) assert.ok(EN_BEWEGUNG[k], k);
  });

  it("walls along the outline are left out, a wall inside the room counts", () => {
    const rand = { _idx: 1, a: { x: 0, z: 0 }, b: { x: 2.4, z: 0 }, dicke_m: 0.2, level: 0 };
    const innen = { _idx: 2, a: { x: 1.2, z: 0.6 }, b: { x: 1.2, z: 1.4 }, dicke_m: 0.1, level: 0 };
    assert.deepEqual(innenWaende(zone, [rand, innen]).map((w) => w.id), ["cw:2"]);
  });

  it("model doors of drawn walls become swing polygons; sliding doors none", () => {
    const wand = { _idx: 3, a: { x: 0, z: 2 }, b: { x: 2.4, z: 2 }, dicke_m: 0.12, level: 0 };
    const t = modellTuerFlaechen({ customWalls: [wand], customWindows: [{ kind: "door", wallIdx: 3, u: 1.2, w: 0.885 }, { kind: "door", typeId: "sliding", wallIdx: 3, u: 0.5 }], level: 0 });
    assert.equal(t.length, 1);
    assert.equal(t[0].flaeche.length, 10);
  });

  it("sheet: bodies and areas of the storey only; planGrafik puts them on own layers, DXF A_MOEBEL / A_BEWEGUNGSFLAECHE", () => {
    const liste = [
      { id: "wc", typ: "wc_becken", x: 1.2, z: 0.3, rot: 0, level: 0, def: moebelById("wc_becken") },
      { id: "og", typ: "wc_becken", x: 1.2, z: 0.3, rot: 0, level: 1, def: moebelById("wc_becken") },
      { id: "leine", typ: "waescheleine_decke", x: 1, z: 1, rot: 0, level: 0, def: moebelById("waescheleine_decke") },
    ];
    const bm = blattMoebel(liste, 0);
    assert.equal(bm.koerper.length, 1);
    assert.equal(bm.flaechen.length, 1);
    const model = { walls: [], storeys: [{ level: 0 }] };
    const ohne = planGrafik({ model, level: 0 });
    const mit = planGrafik({ model, level: 0, moebel: bm });
    assert.equal(ohne.elemente.filter((e) => e.ebene === "moebel" || e.ebene === "bewegungsflaeche").length, 0);
    assert.deepEqual(mit.elemente.map((e) => e.ebene).sort(), ["bewegungsflaeche", "moebel"]);
    const aus = planGrafik({ model, level: 0, moebel: bm, layerVis: { bewegung: false } });
    assert.deepEqual(aus.elemente.map((e) => e.ebene), ["moebel"]);
    const dxf = grundrissDxfDaten(mit, { massstab: 50 });
    const namen = dxf.ebenen.map((e) => e.name);
    assert.ok(namen.includes("A_MOEBEL") && namen.includes("A_BEWEGUNGSFLAECHE"));
    assert.equal(dxf.ebenen.find((e) => e.name === "A_BEWEGUNGSFLAECHE")?.linientyp, "STRICH");
  });
});
