// 115-08 (W-1115-08): section line in the floor plan (DIN 1356-1), movable section — the frame of schnittRahmen.js and that the
// section, the sheet, the floor-plan sheet and the tracing underlay all read the stored field `schnittLinien`.
//
// Hand values (footprint 11.40 × 10.20 m centred, EFH fixture of phase 108):
//   A-A moved to z = +2: plan point (x, z) → s = x, q = z − 2; turned round: s = −x, q = −(z − 2).
//   B-B moved to x = −1: s = z, q = −x − 1 (= −(x + 1)); turned round: s = −z, q = x + 1.
//   Standard view: A-A looks towards −z (the first hull wall at z = −5.10 is the back wall), B-B towards +x.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  schnittRahmen, schnittRahmenAus, schnittLinieAus, schnittLinieSetzen, schnittLageKlemmen, schnittLageBereich,
  schnittLinieImGrundriss, schnittLinieFormen, schnittFlaechenImRahmen, istSchnittRahmen,
} from "@core/lib/bauteil/schnittRahmen.js";
import { modellImSchnitt } from "@core/lib/bauteil/referenz.js";
import { treppenImSchnitt } from "@core/lib/plan/treppeSchnitt.js";
import { dachSchnittLinie, dachSchnittLinieImRahmen, globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { schnittGrafik, planGrafik } from "@designer/lib/vektorPlan";
import { transparenzPausen, planAusDatensatz } from "@designer/lib/skizzePause";
import { studioWerteAusDatensatz, studioPatch } from "@designer/lib/studioLaden";
import { STUDIO_WERTE } from "@core/lib/abgleich/modellAbgleich.js";
import { EFH_108, efhModell } from "./fixtures/efh-108.js";

const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];

describe("115-08 section frame (schnittRahmen.js)", () => {
  it("standard frame = the functions of before; a frame passes through", () => {
    const a = schnittRahmen("x"), b = schnittRahmen("z", { lage_m: 0, umgekehrt: false });
    assert.equal(a.standard, true);
    assert.equal(b.standard, true);
    assert.equal(a.s({ x: 3, z: 4 }), 3);
    assert.equal(a.q({ x: 3, z: 4 }), 4);
    assert.equal(b.s({ x: 3, z: 4 }), 4);
    assert.equal(b.q({ x: 3, z: 4 }), -3);
    assert.equal(schnittRahmen(a), a);
    assert.equal(istSchnittRahmen(a), true);
    assert.equal(istSchnittRahmen("x"), false);
  });
  it("moved and turned-round frames (hand values in the file head)", () => {
    const a = schnittRahmen("x", { lage_m: 2 });
    nah(a.s({ x: 3, z: 4 }), 3);
    nah(a.q({ x: 3, z: 4 }), 2);
    const au = schnittRahmen("x", { lage_m: 2, umgekehrt: true });
    nah(au.s({ x: 3, z: 4 }), -3);
    nah(au.q({ x: 3, z: 4 }), -2);
    const b = schnittRahmen("z", { lage_m: -1 });
    nah(b.s({ x: 3, z: 4 }), 4);
    nah(b.q({ x: 3, z: 4 }), -4);
    const bu = schnittRahmen("z", { lage_m: -1, umgekehrt: true });
    nah(bu.s({ x: 3, z: 4 }), -4);
    nah(bu.q({ x: 3, z: 4 }), 4);
    // punkt(s) is the inverse along the line
    for (const R of [a, au, b, bu]) { const p = R.punkt(1.25); nah(R.s(p), 1.25); nah(R.q(p), 0); }
  });
  it("stored field: cleaned, set immutably on a mm grid, one axis at a time", () => {
    assert.deepEqual(schnittLinieAus(null, "x"), { lage_m: 0, umgekehrt: false });
    assert.deepEqual(schnittLinieAus({ x: { lage_m: "kaputt" } }, "x"), { lage_m: 0, umgekehrt: false });
    assert.deepEqual(schnittLinieAus({ z: { lage_m: 1e9, umgekehrt: true } }, "z"), { lage_m: 0, umgekehrt: true });
    const alt = { z: { lage_m: 1, umgekehrt: true } };
    const neu = schnittLinieSetzen(alt, "x", { lage_m: 1.23456 });
    assert.deepEqual(neu, { z: { lage_m: 1, umgekehrt: true }, x: { lage_m: 1.235, umgekehrt: false } });
    assert.deepEqual(alt, { z: { lage_m: 1, umgekehrt: true } });
    assert.deepEqual(schnittLinieSetzen(neu, "x", { umgekehrt: true }).x, { lage_m: 1.235, umgekehrt: true });
    assert.equal(schnittRahmenAus("z", alt).umgekehrt, true);
  });
  it("the line stays inside the footprint (5 cm margin)", () => {
    assert.deepEqual(schnittLageBereich("x", FP), { von_m: -5.05, bis_m: 5.05 });
    nah(schnittLageKlemmen("x", 9, FP), 5.05);
    nah(schnittLageKlemmen("z", -9, FP), -5.65);
    nah(schnittLageKlemmen("z", 1.5, FP), 1.5);
  });
  it("plan line after DIN 1356-1: overhang, view direction, letters, arrows", () => {
    const g = schnittLinieImGrundriss(schnittRahmen("x"), FP, 1);
    assert.deepEqual(g?.a, { x: -6.7, z: 0 });
    assert.deepEqual(g?.b, { x: 6.7, z: 0 });
    assert.deepEqual(g?.blick, { x: 0, z: -1 }); // towards the back wall at z = −5.10
    assert.equal(g?.name, "A-A");
    assert.deepEqual(schnittLinieImGrundriss(schnittRahmen("x", { umgekehrt: true }), FP)?.blick, { x: 0, z: 1 });
    const gb = schnittLinieImGrundriss(schnittRahmen("z", { lage_m: -1 }), FP, 1);
    assert.deepEqual(gb?.a, { x: -1, z: -6.1 });
    assert.deepEqual(gb?.blick, { x: 1, z: 0 });
    const f = schnittLinieFormen(schnittRahmen("z", { lage_m: -1, umgekehrt: true }), FP);
    assert.ok(f);
    assert.equal(f.enden.length, 2);
    assert.equal(f.pfeile.length, 2);
    assert.deepEqual(f.texte.map((t) => t.text), ["B", "B"]);
    // arrow tip lies 0.6 m from the line end in the view direction (−x for a turned-round B-B)
    nah(f.pfeile[0][3].x, -1.6);
    nah(f.pfeile[0][3].z, -6.1);
    assert.equal(schnittLinieImGrundriss(schnittRahmen("x"), []), null);
  });
  it("cut layers of the solid (world x) are read as s of the frame", () => {
    const f = [{ schluessel: "env:0:1", schicht: 0, ringe: [[{ x: 5, h: 0 }, { x: 6, h: 0 }, { x: 6, h: 3 }]] }];
    assert.equal(schnittFlaechenImRahmen(f, schnittRahmen("x")), f);
    assert.deepEqual(schnittFlaechenImRahmen(f, schnittRahmen("x", { lage_m: 1, umgekehrt: true }))?.[0].ringe[0].map((p) => p.x), [-5, -6, -6]);
  });
});

describe("115-08 model in the moved / turned-round section (referenz.modellImSchnitt)", () => {
  const m = efhModell();
  it("standard frame: the model itself (A-A) / the turned one (B-B), as before", () => {
    assert.equal(modellImSchnitt(m, schnittRahmen("x")), m);
    assert.deepEqual(modellImSchnitt(m, schnittRahmen("z")), modellImSchnitt(m, "z"));
  });
  it("moved A-A: the plane goes to q = 0, the back wall stays the wall at z = −5.10", () => {
    const t = modellImSchnitt(m, schnittRahmen("x", { lage_m: 2 }));
    const zs = t.footprint.map((/** @type {any} */ p) => p.z);
    nah(Math.min(...zs), -5.1 - 2);
    nah(Math.max(...zs), 5.1 - 2);
    const erste = t.walls.find((/** @type {any} */ w) => w.level === 0);
    nah((erste.a.z + erste.b.z) / 2, -7.1);
  });
  it("turned-round A-A: the opposite wall (plan z = +5.10) is the back wall now", () => {
    const t = modellImSchnitt(m, schnittRahmen("x", { umgekehrt: true }));
    const erste = t.walls.find((/** @type {any} */ w) => w.level === 0);
    const roh = m.walls.find((/** @type {any} */ w) => w.level === 0 && w.edge === erste.edge);
    nah((roh.a.z + roh.b.z) / 2, 5.1);
    nah((erste.a.z + erste.b.z) / 2, -5.1);
  });
});

describe("115-08 projections follow the stored line", () => {
  const m = efhModell();
  const gs = EFH_108.geschosse;
  const treppe = { _idx: 2, level: 0, start: { x: 1, z: -2 }, richtung_grad: 0, breite_m: 1 };
  it("a stair behind the standard line is seen; with A-A moved onto it, it is cut; turned round it is left out", () => {
    const std = treppenImSchnitt([treppe], m, gs, "x");
    assert.equal(std.geschnitten.length, 0);
    assert.ok(std.ansicht.length > 0);
    const durch = treppenImSchnitt([treppe], m, gs, schnittRahmen("x", { lage_m: -2 }));
    assert.ok(durch.geschnitten.length > 0);
    const vorn = treppenImSchnitt([treppe], m, gs, schnittRahmen("x", { umgekehrt: true }));
    assert.equal(vorn.geschnitten.length + vorn.ansicht.length, 0);
  });
  it("roof line in the frame: standard = dachSchnittLinie; turned round = mirrored s", () => {
    const dach = globalesDach(m, "sattel", 35, gs);
    assert.ok(dach && /** @type {any} */ (dach).ok);
    assert.deepEqual(dachSchnittLinieImRahmen(dach, schnittRahmen("x")), dachSchnittLinie(dach, "x", 0));
    const um = dachSchnittLinieImRahmen(dach, schnittRahmen("x", { lage_m: 1, umgekehrt: true }));
    const roh = dachSchnittLinie(dach, "x", 1);
    assert.ok(um && roh);
    assert.deepEqual(um.punkte.map((p) => p.s_m), roh.punkte.map((p) => -p.s_m).reverse());
  });
  it("schnittGrafik: standard field byte-identical; moved line changes the sheet (stair cut)", () => {
    const basis = { model: m, storeyHeight: 2.9, geschosse: gs, treppen: [treppe], achse: /** @type {"x"} */ ("x") };
    const ohne = JSON.stringify(schnittGrafik(basis));
    assert.equal(JSON.stringify(schnittGrafik({ ...basis, schnittLinie: { lage_m: 0, umgekehrt: false } })), ohne);
    const mit = schnittGrafik({ ...basis, schnittLinie: { lage_m: -2, umgekehrt: false } });
    // Musterhaus review 15.12.2026: seen stair parts carry a white covering fill (painted far to near), a cut part the poché
    const geschnitten = (/** @type {any} */ e) => e.ebene === "treppe" && e.fill && e.fill !== "#ffffff";
    assert.ok(mit.elemente.some(geschnitten));
    assert.ok(!schnittGrafik(basis).elemente.some(geschnitten));
  });
  it("planGrafik: section lines only with the field; at the stored position, own layers", () => {
    assert.equal(planGrafik({ model: m, level: 0 }).elemente.filter((e) => String(e.ebene).startsWith("schnittlinie")).length, 0);
    const p = planGrafik({ model: m, level: 0, schnittLinien: { x: { lage_m: 1.5 }, z: { lage_m: -2, umgekehrt: true } } });
    const linien = p.elemente.filter((e) => e.ebene === "schnittlinie");
    assert.equal(linien.length, 2);
    assert.ok(linien.every((e) => e.dash === "6 2 1 2"));
    assert.ok(linien.some((e) => e.pts.every((/** @type {any} */ q) => Math.abs(q.z - 1.5) < 1e-9)));
    assert.ok(linien.some((e) => e.pts.every((/** @type {any} */ q) => Math.abs(q.x + 2) < 1e-9)));
    assert.deepEqual(p.elemente.filter((e) => e.art === "text" && e.ebene === "schnittlinie_marke").map((e) => e.text).sort(), ["A", "A", "B", "B"]);
  });
  it("tracing underlay (115-07): plan underlay shows the lines, section underlay cuts at the stored position", () => {
    // L-shaped footprint: A-A at z = 0 spans x −5 … 5, moved to z = +2.5 only x −5 … 0 (the cut walls move)
    const L = [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 5 }, { x: -5, z: 5 }];
    const satz = { footprintM: L, storeys: 2, storeyHeight: 2.9 };
    const ohne = transparenzPausen(planAusDatensatz(satz));
    const mit = transparenzPausen(planAusDatensatz({ ...satz, schnittLinien: { x: { lage_m: 2.5 } } }));
    const aa = (/** @type {any[]} */ l) => l.find((p) => p.id === "schnitt");
    assert.notDeepEqual(aa(mit).linien, aa(ohne).linien);
    const eg = (/** @type {any[]} */ l) => l.find((p) => p.id === "grundriss:0");
    assert.ok(eg(mit).linien.some((/** @type {any} */ l) => l.dash === "6 2 1 2" && l.pts.every((/** @type {any} */ q) => Math.abs(q.y + 2.5) < 1e-9))); // sketch y = −model z
  });
});

describe("115-08 stored field in the studio (studioLaden, STUDIO_WERTE)", () => {
  it("load reads it (null = never set), the save writes it only once set", () => {
    assert.equal(studioWerteAusDatensatz({}).schnittLinien, null);
    const f = { x: { lage_m: 1, umgekehrt: false } };
    assert.deepEqual(studioWerteAusDatensatz({ schnittLinien: f }).schnittLinien, f);
    const hatte = { verschneidung: false, dachIfc: false, treppen: false, gauben: false, notizen: false };
    assert.equal("schnittLinien" in studioPatch({ ...studioWerteAusDatensatz({}), customZones: [] }, null, hatte).patch, false);
    assert.deepEqual(studioPatch({ ...studioWerteAusDatensatz({ schnittLinien: f }), customZones: [] }, null, hatte).patch.schnittLinien, f);
    assert.ok("schnittLinien" in STUDIO_WERTE);
  });
});
