// Work plan 2.8 (block 2, small items): W-1118-07 chimney, W-1118-08 low wall in plan, W-1118-09 passage, W-1118-12 underfloor heating,
// W-1118-26 window-area proof. Hand calculations in the comments of each case; all lengths in m, areas in m².
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { kaminElement, kaminImGeschoss, kaminGrundriss, kaminImSchnitt, kaminPruefung, KAMIN_STANDARD } from "@core/lib/bauteil/kamin.js";
import { istDurchgang, durchgangLinien } from "@core/lib/bauteil/durchgang.js";
import { wandUnterSchnitt, wandOberkanteRelativ_m, PLAN_SCHNITTHOEHE_M } from "@core/lib/bauteil/vorwand.js";
import { fensterFuerNachweis, fensterImRaum, fensterflaechenNachweis, aufenthaltsraumVon } from "@core/lib/bauteil/fensterNachweis.js";
import { hatFussbodenheizung, fussbodenheizungUebersicht } from "@core/lib/bauteil/fussbodenheizung.js";

// model with a basement (−1), ground floor, upper floor; 3 m storeys; totalHeight 6 m above ±0.00
const model = { storeys: [{ level: -1 }, { level: 0 }, { level: 1 }], totalHeight: 6 };
// a gable roof: eaves 6.00 + rise 2.50 → ridge 8.50
const dach = { ok: true, form: "sattel", traufhoehe_m: 6, anstieg_m: 2.5 };

describe("W-1118-07 chimney", () => {
  it("runs from the basement to 0.80 m above the ridge by default", () => {
    const k = kaminElement({ x: 1, z: 2 }, { model, geschosse: 3, dach });
    assert.ok(k);
    assert.equal(k.von_level, -1);
    assert.equal(k.unterkante_m, -3); // level −1 at −3 m
    assert.equal(k.oberkante_m, 8.5 + KAMIN_STANDARD.ueber_first_m); // 9.30
    assert.deepEqual(k.ebenen, [-1, 0, 1]);
    assert.ok(kaminImGeschoss(k, 1) && !kaminImGeschoss(k, 2));
  });
  it("starts on the stated storey and without a pitched roof refers to the building height", () => {
    const k = kaminElement({ x: 0, z: 0, von_level: 0, ueber_first_m: 1 }, { model, geschosse: 3, dach: null });
    assert.equal(k?.unterkante_m, 0);
    assert.equal(k?.oberkante_m, 7); // 6 + 1
    assert.equal(k?.first_m, null);
    assert.deepEqual(k?.ebenen, [0, 1]);
  });
  it("no record or no position → no element", () => {
    assert.equal(kaminElement(null), null);
    assert.equal(kaminElement({ x: "a", z: 0 }), null);
  });
  it("plan: body 0.40 × 0.40 around the centre, one 0.20 flue in the middle; two flues spread evenly", () => {
    const k = /** @type {any} */ (kaminElement({ x: 1, z: 2 }, { model, geschosse: 3, dach }));
    const g = kaminGrundriss(k);
    assert.deepEqual(g.koerper[0], { x: 0.8, z: 1.8 });
    assert.equal(g.zuege.length, 1);
    assert.ok(Math.abs(g.zuege[0][0].x - 0.9) < 1e-9 && Math.abs(g.zuege[0][2].x - 1.1) < 1e-9);
    // b 0.60, two flues 0.15: webs (0.60 − 0.30) / 3 = 0.10 → flue 1 at x0+0.10…0.25, flue 2 at x0+0.35…0.50
    const k2 = /** @type {any} */ (kaminElement({ x: 0, z: 0, b_m: 0.6, zuege: 2, zug_m: 0.15 }, { model, geschosse: 3, dach }));
    const g2 = kaminGrundriss(k2);
    assert.ok(Math.abs(g2.zuege[0][0].x - (-0.2)) < 1e-9 && Math.abs(g2.zuege[1][1].x - 0.2) < 1e-9);
  });
  it("section: cut when the plane crosses it, flues only when cut; B-B uses s = z", () => {
    const k = /** @type {any} */ (kaminElement({ x: 1, z: 0.1 }, { model, geschosse: 3, dach }));
    const a = kaminImSchnitt(k, "x"); // plane z = 0 crosses z −0.10 … 0.30
    assert.equal(a?.geschnitten, true);
    assert.equal(a?.zuege.length, 1);
    assert.ok(Math.abs(/** @type {number} */ (a?.s_von_m) - 0.8) < 1e-9);
    const b = kaminImSchnitt(k, "z"); // plane x = 0 misses x 0.80 … 1.20
    assert.equal(b?.geschnitten, false);
    assert.equal(b?.zuege.length, 0);
    assert.ok(Math.abs(/** @type {number} */ (b?.s_bis_m) - 0.3) < 1e-9);
  });
  it("check: warn below 0.40 m over the ridge (MFeuV § 9), open without a pitched roof", () => {
    assert.equal(kaminPruefung(kaminElement({ x: 0, z: 0, ueber_first_m: 0.3 }, { model, geschosse: 3, dach })).status, "warn");
    assert.equal(kaminPruefung(kaminElement({ x: 0, z: 0 }, { model, geschosse: 3, dach })).status, "pass");
    assert.equal(kaminPruefung(kaminElement({ x: 0, z: 0 }, { model, geschosse: 3 })).status, "offen");
  });
});

describe("W-1118-09 passage", () => {
  it("an opening without a filling on the floor is a passage, a higher one is not, a door is not", () => {
    assert.equal(istDurchgang({ kind: "oeffnung" }, { sill: 0 }), true);
    assert.equal(istDurchgang({ kind: "oeffnung" }, { sill: 0.9 }), false);
    assert.equal(istDurchgang({ kind: "door" }, { sill: 0 }), false);
  });
  it("two reveals across the wall, two dashed lintel lines; no lintel when the opening reaches the wall top", () => {
    const P = (/** @type {number} */ u, /** @type {number} */ q) => ({ x: u, z: q }); // wall along x, centre at 0
    const l = durchgangLinien(P, { breite_m: 1, dicke_m: 0.2, hoehe_m: 2.1, wandHoehe_m: 2.75 });
    assert.deepEqual(l.laibungen[0], [{ x: -0.5, z: -0.1 }, { x: -0.5, z: 0.1 }]);
    assert.deepEqual(l.sturz[1], [{ x: -0.5, z: 0.1 }, { x: 0.5, z: 0.1 }]);
    assert.equal(durchgangLinien(P, { breite_m: 1, dicke_m: 0.2, hoehe_m: 2.75, wandHoehe_m: 2.75 }).sturz.length, 0);
  });
});

describe("W-1118-08 low wall", () => {
  it("a 1.20 m pre-wall lies above a 1.10 cut, a 0.70 m shelf wall below it; a storey-linked wall never", () => {
    assert.equal(PLAN_SCHNITTHOEHE_M, 1.1);
    assert.equal(wandUnterSchnitt({ level: 0, height: 1.2, oberkante_bezug: "absolut" }, 3), false);
    assert.equal(wandUnterSchnitt({ level: 0, height: 0.7, oberkante_bezug: "absolut" }, 3), true);
    assert.equal(wandUnterSchnitt({ level: 0, height: 1.2 }, 3, 1.5), true); // higher cut plane
    assert.equal(wandUnterSchnitt({ level: 0, oberkante_bezug: "geschoss" }, 3), false);
    assert.ok(Math.abs(wandOberkanteRelativ_m({ level: 0, height: 0.7, unterkante_versatz_m: 0.2 }, 3) - 0.9) < 1e-9);
  });
});

describe("W-1118-26 window-area proof", () => {
  // room 4 × 5 = 20 m² on level 0, corner at the origin; hull wall along z = 0 (from x 0 to 10), 0.30 thick, centred, normal +z
  // (into the room). Required 20 / 8 = 2.50 m².
  const raum = { level: 0, name: "Wohnen", points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 5 }, { x: 0, z: 5 }] };
  const huelle = [{ level: 0, edge: 0, a: { x: 0, z: 0 }, b: { x: 10, z: 0 }, thickness: 0.3 }];
  it("collects windows and glazed doors on the wall body, not plain doors or holes", () => {
    const f = fensterFuerNachweis({ huellWaende: huelle, huellOeffnungen: [
      { level: 0, edge: 0, u: 2, kind: "window", width: 1.5, height: 1.4 },
      { level: 0, edge: 0, u: 6, kind: "door", typeId: "single" },
      { level: 0, edge: 0, u: 8, kind: "oeffnung" },
      { level: 0, edge: 0, u: 3.2, kind: "door", typeId: "glassDoor" },
    ] });
    assert.equal(f.length, 2);
    assert.equal(f[0].x, 2);
    assert.equal(f[0].breite_m * f[0].hoehe_m, 1.5 * 1.4);
  });
  it("1.50 × 1.40 = 2.10 m² < 2.50 → warn; adding a glass door 1.00 × 2.10 → pass", () => {
    const eins = fensterFuerNachweis({ huellWaende: huelle, huellOeffnungen: [{ level: 0, edge: 0, u: 2, kind: "window", width: 1.5, height: 1.4 }] });
    const n1 = fensterflaechenNachweis(raum, { netto_m2: 20, fenster: eins });
    assert.equal(n1.status, "warn");
    assert.equal(n1.fenster_m2, 2.1);
    assert.equal(n1.bedarf_m2, 2.5);
    assert.equal(n1.norm, "BayBO Art. 45 Abs. 2");
    const zwei = fensterFuerNachweis({ huellWaende: huelle, huellOeffnungen: [{ level: 0, edge: 0, u: 2, kind: "window", width: 1.5, height: 1.4 }, { level: 0, edge: 0, u: 3.2, kind: "door", typeId: "glassDoor" }] });
    assert.equal(fensterflaechenNachweis(raum, { netto_m2: 20, fenster: zwei }).status, "pass");
  });
  it("a window of another storey or of the wall part beside the room does not count", () => {
    const f = fensterFuerNachweis({ huellWaende: [...huelle, { level: 1, edge: 0, a: { x: 0, z: 0 }, b: { x: 10, z: 0 }, thickness: 0.3 }], huellOeffnungen: [
      { level: 1, edge: 0, u: 2, kind: "window" }, { level: 0, edge: 0, u: 7, kind: "window" }] });
    assert.equal(fensterImRaum(raum, f, [raum]).length, 0);
  });
  it("a window in an inner wall between two rooms lights neither", () => {
    const nachbar = { level: 0, name: "Flur", points: [{ x: 4, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 5 }, { x: 4, z: 5 }] };
    const f = fensterFuerNachweis({ waende: [{ _idx: 7, level: 0, a: { x: 4, z: 0 }, b: { x: 4, z: 5 }, thickness: 0.12 }], oeffnungen: [{ wallIdx: 7, u: 2.5, kind: "window" }] });
    assert.equal(f.length, 1);
    assert.equal(fensterImRaum(raum, f, [raum, nachbar]).length, 0);
    assert.equal(fensterImRaum(raum, f, [raum]).length, 1); // nothing behind it: an outer wall drawn by hand
  });
  it("a bath is no habitable room unless stated; the stated field wins", () => {
    assert.equal(aufenthaltsraumVon({ name: "Bad" }).ja, false);
    assert.equal(aufenthaltsraumVon({ name: "Kind 1" }).ja, true);
    assert.deepEqual(aufenthaltsraumVon({ name: "Bad", aufenthaltsraum: true }), { ja: true, quelle: "gesetzt" });
    assert.equal(fensterflaechenNachweis({ ...raum, name: "Abstellraum" }, { netto_m2: 20, fenster: [] }).status, "entfaellt");
  });
});

describe("W-1118-12 underfloor heating", () => {
  it("true / false / not stated, area share over the zones", () => {
    assert.equal(hatFussbodenheizung({ fussbodenheizung: true }), true);
    assert.equal(hatFussbodenheizung({}), null);
    const q = (/** @type {number} */ a) => [{ x: 0, z: 0 }, { x: a, z: 0 }, { x: a, z: 1 }, { x: 0, z: 1 }];
    const u = fussbodenheizungUebersicht([{ points: q(30), fussbodenheizung: true }, { points: q(10), fussbodenheizung: false }, { points: q(10) }]);
    assert.deepEqual(u, { mit: 1, ohne: 1, offen: 1, flaeche_mit_m2: 30, flaeche_gesamt_m2: 50, anteil: 0.6 });
  });
});

// ---- wiring: sheet plan (vektorPlan.planGrafik) and IFC export (ifcExport.exportIFC) on the neutral test house of phase 108 ----
import { planGrafik } from "@designer/lib/vektorPlan.js";
import { exportIFC } from "@designer/lib/ifcExport.js";
import { efhModell, EFH_108 } from "./fixtures/efh-108.js";

describe("2.8 wiring: sheet plan and IFC", () => {
  const haus = efhModell();
  const gs = EFH_108.geschosse;
  it("sheet: a 0.70 m shelf wall is a view line without fill, a full wall stays poché; the chimney is drawn in its storeys", () => {
    const waende = [{ _idx: 1, level: 0, a: { x: -3, z: 0 }, b: { x: -1, z: 0 }, thickness: 0.1, height: 0.7, oberkante_bezug: "absolut" },
      { _idx: 2, level: 0, a: { x: 1, z: 0 }, b: { x: 3, z: 0 }, thickness: 0.1 }];
    const kamin = kaminElement({ x: 2, z: 2 }, { model: haus, geschosse: gs });
    const g = planGrafik({ model: haus, level: 0, customWalls: waende, geschosse: gs, kamin });
    const wand = g.elemente.filter((e) => e.ebene === "wand" && e.pts.length === 4 && e.pts.every((p) => Math.abs(p.z) <= 0.06));
    assert.equal(wand.length, 2);
    assert.equal(wand.filter((e) => e.fill === null).length, 1); // the shelf wall
    assert.ok(g.elemente.some((e) => e.ebene === "kamin" && e.fill && e.fill !== "#ffffff"));
    const ohne = planGrafik({ model: haus, level: 0, customWalls: waende, geschosse: gs });
    assert.equal(ohne.elemente.some((e) => e.ebene === "kamin"), false);
  });
  it("IFC: one IfcChimney with flue voids and Pset_BIT_Kamin; underfloor heating as a space property; nothing without them", () => {
    const kamin = kaminElement({ x: 2, z: 2 }, { model: haus, geschosse: gs });
    const raum = { _idx: 1, level: 0, name: "Wohnen", points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], fussbodenheizung: true };
    const mit = exportIFC(haus, { geschosse: gs, kamin, customZones: [raum] });
    assert.equal((mit.match(/IFCCHIMNEY\(/g) || []).length, 1);
    assert.ok(mit.includes("IFCARBITRARYPROFILEDEFWITHVOIDS"));
    assert.ok(mit.includes("'Pset_BIT_Kamin'"));
    assert.ok(/'Fussbodenheizung',\$,IFCBOOLEAN\(\.T\.\)/.test(mit));
    const ohne = exportIFC(haus, { geschosse: gs, customZones: [{ ...raum, fussbodenheizung: undefined }] });
    assert.equal(ohne.includes("IFCCHIMNEY"), false);
    assert.equal(ohne.includes("Pset_BIT_Haustechnik"), false);
  });
});