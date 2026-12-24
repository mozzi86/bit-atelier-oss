// 115-13 part 2 / 108-07 / 124-39: quarter-turn winder stair, railings of every stair type, stairs in the 2D section, the floor a stair
// stands on (B-115-13-2), the IFC of a winder stair with railings, quantities and import.
//
// Hand calculation of the winder stair (storey 2.80 m, b = 1.00 m, start 0/0, direction 0°, wende links):
//   n = round(2.80 / 0.175) = 16, s = 0.175, a = 0.63 − 0.35 = 0.28, walking line L = 15 · 0.28 = 4.20 m
//   quarter circle of the walking line: radius hb = 0.50, length π · 0.5 / 2 = 0.785398 m → straight legs L1 = L2 = (4.20 − 0.785398) / 2
//   = 1.707301 m; winding zone zA = zB = min(3 · 0.28, 1.707301) = 0.84 → u ∈ [0.867301, 3.332699] (2.465398 m of walking line) mapped
//   onto 1.68 m of inner edge: ratio 0.681431, inner going in the zone 0.28 · 0.681431 = 0.190801 m (≥ 0.10 m: no warning).
//   Risers strictly inside the zone: u = 1.12 … 3.08 (k = 5 … 12) → 8 winders. Symmetry: v(1.96) + v(2.24) = 1.611901 + 1.802694 = 2 · L1.
//   "links" turns towards (dir.z, −dir.x) = (0, −1): the second leg runs to −z; outline (0, 0.5) → (2.707, 0.5) → (2.707, −2.207) →
//   (1.707, −2.207) → (1.707, −0.5) → (0, −0.5); austritt at t = hb + L2 = 2.207 (z = −2.207).
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { treppeWBerechnen, treppeWLoch, treppeWKoerper, treppeWMengen, istWTreppe, TREPPE_W } from "@core/lib/bauteil/treppeW.js";
import { treppeBerechnen, mitTreppenLoechern } from "@core/lib/bauteil/treppe.js";
import { treppeUBerechnen, TREPPE_U } from "@core/lib/bauteil/treppeU.js";
import { treppenBezug } from "@core/lib/bauteil/treppeRegeln.js";
import { gelaenderLinien, gelaenderWarnungen, gelaenderStaebe, gelaenderLaenge, GELAENDER_EINZUG_M } from "@core/lib/bauteil/treppeGelaender.js";
import { elevationOf } from "@core/lib/bauteil/hoehen.js";
import { treppePlan, treppePrismen } from "@core/lib/plan/treppePlan.js";
import { treppenImSchnitt } from "@core/lib/plan/treppeSchnitt.js";
import { EFH_108, efhModell } from "./fixtures/efh-108.js";

const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const W = Object.freeze({ _idx: 5, level: 0, art: TREPPE_W, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1.0 });

describe("115-13b winder stair geometry (treppeW.js)", () => {
  const e = treppeWBerechnen(W, 2.8);
  it("rule values and legs", () => {
    assert.equal(istWTreppe(W), true);
    assert.equal(istWTreppe({ ...W, art: TREPPE_U }), false);
    assert.equal(e.n, 16);
    nah(e.s_m, 0.175, 1e-9);
    nah(e.a_m, 0.28, 1e-9);
    nah(e.laufLaenge_m, 4.2, 1e-9);
    nah(e.lauf1_m, 1.707301, 1e-6);
    nah(e.lauf2_m, 1.707301, 1e-6);
  });
  it("winders: inner going 0.1908 m, 8 winders, symmetric about the corner, no warning", () => {
    nah(e.auftrittInnen_m, 0.190801, 1e-6);
    assert.equal(e.verzogen, 8);
    nah(e.stufen[7].innen_v_m + e.stufen[8].innen_v_m, 2 * e.lauf1_m, 1e-5);
    assert.deepEqual(e.warnungen, []);
  });
  it("outline, antritt and austritt (links turns to −z)", () => {
    assert.deepEqual(e.umriss, [{ x: 0, z: 0.5 }, { x: 2.707, z: 0.5 }, { x: 2.707, z: -2.207 }, { x: 1.707, z: -2.207 }, { x: 1.707, z: -0.5 }, { x: 0, z: -0.5 }]);
    assert.deepEqual(e.lauflinie[0], { x: 0, z: 0 });
    assert.deepEqual(e.lauflinie.at(-1), { x: 2.207, z: -2.207 });
    // the last riser lies on the end of leg 2, square to it
    assert.deepEqual(e.stufen.at(-1)?.vorne, [{ x: 1.707, z: -2.207 }, { x: 2.707, z: -2.207 }]);
    // "rechts" mirrors to +z
    assert.deepEqual(treppeWBerechnen({ ...W, wende: "rechts" }, 2.8).lauflinie.at(-1), { x: 2.207, z: 2.207 });
  });
  it("every riser crosses the walking line at (k − 1) · a", () => {
    e.stufen.forEach((st, k) => {
      const m = e.lauflinienPunkt(k * e.a_m), [p, q] = st.vorne;
      // m lies on the segment p–q (cross product ≈ 0, within the mm rounding)
      const kreuz = (q.x - p.x) * (m.z - p.z) - (q.z - p.z) * (m.x - p.x);
      assert.ok(Math.abs(kreuz) < 3e-3, `riser ${k + 1}: ${kreuz}`);
    });
  });
  it("lauf1_m override and a narrow inner going warn", () => {
    const k = treppeWBerechnen({ ...W, lauf1_m: 0 }, 2.8);
    nah(k.lauf1_m, 0, 1e-9);
    nah(k.lauf2_m, 3.414602, 1e-6);
    // zA = 0: the zone starts at the corner, ratio zB / (arc + zB) = 0.84 / 1.625398 → 0.1447 m inner going, still ≥ 0.10
    nah(k.auftrittInnen_m, 0.28 * 0.84 / 1.625398, 1e-5);
    // b = 2.40, no straight part before the turn: arc 1.885 m, zone 0.84 m → 0.28 · 0.84 / 2.725 = 0.086 m < 0.10 m
    const schmal = treppeWBerechnen({ ...W, breite_m: 2.4, lauf1_m: 0 }, 2.8);
    assert.ok(schmal.warnungen.some((w) => w.code === "auftritt_innen"), JSON.stringify(schmal.warnungen));
  });
  it("bodies: one per tread, the winders around the corners carry the corner points", () => {
    const k = treppeWKoerper(e);
    assert.equal(k.length, 15);
    nah(k[0].oben_m, 0.175, 1e-9);
    assert.equal(k[0].unten_m, 0);
    assert.ok(k.some((x) => x.ring.length >= 5), "a tread around the inner or outer corner");
    nah(treppeWMengen(e).laufFlaeche_m2, 2.707 * 2.707 - 1.707 * 1.707, 1e-3);
  });
  it("slab opening: L-shaped from the headroom point, UK 2.55", () => {
    // d_v = 0.28 · ((2.55 − 2.00) / 0.175 − 1) = 0.28 · 2.142857 = 0.6 m (≤ L1: hexagon)
    const l = treppeWLoch(W, e, 2.55);
    assert.ok(l);
    assert.equal(l.points.length, 6);
    assert.deepEqual(l.points[0], { x: 0.6, z: 0.5 });
    assert.equal(l.kopfhoehe_m, 2);
    assert.equal(l.warnung, null);
  });
});

describe("115-13b railings (treppeGelaender.js)", () => {
  it("absent fields: no lines, no warnings — stored stairs keep their output", () => {
    const G = { _idx: 1, level: 0, art: "gerade", start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1 };
    assert.deepEqual(gelaenderLinien(G, treppeBerechnen(G, 2.8)), []);
    assert.deepEqual(gelaenderWarnungen(G), []);
    assert.deepEqual(treppeBerechnen(G, 2.8).warnungen, []);
  });
  it("straight flight: left edge at −z for an ascent along +x, set in 5 cm, nosing heights s … n · s", () => {
    const G = { _idx: 1, level: 0, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, gelaender: "links" };
    const [g] = gelaenderLinien(G, treppeBerechnen(G, 2.8));
    assert.equal(g.seite, "links");
    assert.deepEqual(g.punkte, [{ x: 0, z: -(0.5 - GELAENDER_EINZUG_M), h: 0.175 }, { x: 4.2, z: -0.45, h: 2.8 }]);
    assert.equal(g.hoehe_m, 0.9);
    // bars: 4.2 m / 0.13 m → 33 gaps → 34 bars, clear gap 4.2 / 33 − 0.02 = 0.107 m < 0.12 m
    assert.equal(gelaenderStaebe(g).length, 34);
    assert.equal(gelaenderLinien({ ...G, gelaender: "beide" }, treppeBerechnen(G, 2.8)).length, 2);
  });
  it("U stair: the eye side runs along flight 1, across the landing at the eye and along flight 2", () => {
    const U = { _idx: 3, level: 0, art: TREPPE_U, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, gelaender: "links" };
    const ue = treppeUBerechnen(U, 2.8);
    const [g] = gelaenderLinien(U, ue);
    assert.equal(g.punkte.length, 6);
    nah(g.punkte[1].h, ue.podest.hoehe_m, 1e-9);
    nah(g.punkte.at(-1)?.h ?? 0, 2.8, 1e-9);
  });
  it("winder: the inner line passes the corner, the outer one is longer", () => {
    const [innen, aussen] = gelaenderLinien({ ...W, gelaender: "beide" }, treppeWBerechnen({ ...W, gelaender: "beide" }, 2.8));
    assert.equal(innen.seite, "links");
    assert.ok(gelaenderLaenge([aussen]) > gelaenderLaenge([innen]) + 1.5);
    nah(innen.punkte.at(-1)?.h ?? 0, 2.8, 1e-9);
  });
  it("warnings: none chosen, low, high, no infill", () => {
    const codes = (/** @type {any} */ t) => gelaenderWarnungen(t).map((w) => w.code);
    assert.deepEqual(codes({ gelaender: "keins" }), ["gelaender_fehlt"]);
    assert.deepEqual(codes({ gelaender: "links" }), []);
    assert.deepEqual(codes({ gelaender: "links", gelaender_hoehe_m: 0.85 }), ["gelaender_niedrig"]);
    assert.deepEqual(codes({ gelaender: "links", gelaender_hoehe_m: 0.9 }), []);
    assert.deepEqual(codes({ gelaender: "links", gelaender_hoehe_m: 1.2 }), ["handlauf_hoch"]);
    assert.deepEqual(codes({ gelaender: "rechts", gelaender_fuellung: "keine" }), ["fuellung_offen"]);
    // the warnings reach the stair result of every type
    assert.ok(treppeWBerechnen({ ...W, gelaender: "keins" }, 2.8).warnungen.some((w) => w.code === "gelaender_fehlt"));
  });
});

describe("124-39 the floor a stair stands on (B-115-13-2)", () => {
  it("test house: EG floor = top of the KG ceiling = level + 0.25 m; slab above 2.65 m over it", () => {
    const m = efhModell();
    const b = treppenBezug(m, 0, EFH_108.geschosse);
    nah(b.boden_m, elevationOf(0, EFH_108.geschosse) + 0.25, 1e-9);
    nah(/** @type {number} */ (b.uk_m), 2.65, 1e-9);
    // the top of the stair (floor + storey height) is the top of the slab above = the floor of the DG
    nah(b.boden_m + 2.9, treppenBezug(m, 1, EFH_108.geschosse).boden_m, 1e-9);
  });
  it("a model without slabs keeps the storey level", () => {
    assert.deepEqual(treppenBezug({ slabs: [] }, 0, undefined), { boden_m: 0, decke: null, uk_m: null });
  });
  it("the winder stair gets its derived opening in the hull slab", () => {
    const T = { ...W, start: { x: -4, z: 3 }, wende: "links" };
    const { loecher } = mitTreppenLoechern(efhModell(), [T], EFH_108.geschosse);
    assert.equal(loecher.length, 1);
    assert.equal(loecher[0].points.length, 6);
  });
});

describe("115-13b plan and section", () => {
  const m = efhModell();
  it("plan: winder 'unten' with auf, label and railing; 'oben' dashed with ab and the opening", () => {
    const T = { ...W, start: { x: -4, z: 3 }, gelaender: "rechts" };
    const eg = treppePlan(T, m, 0, EFH_108.geschosse);
    const dg = treppePlan(T, m, 1, EFH_108.geschosse);
    assert.ok(eg && dg);
    assert.ok(eg.teile.some((s) => s.text === "auf"));
    assert.ok(eg.teile.some((s) => s.text === "17 Stg 17,1/28,9"));
    assert.equal(eg.teile.filter((s) => s.art === "linie" && s.strich === "voll").length >= 17, true);
    assert.ok(dg.teile.some((s) => s.text === "ab"));
    assert.ok(dg.teile.every((s) => s.art === "text" || s.strich === "gestrichelt"));
    assert.equal(treppePlan(T, m, -1, EFH_108.geschosse), null);
  });
  // Musterhaus review 15.12.2026: a flight is ONE silhouette (steps on top, the plate below) instead of a box per tread
  const sMin = (/** @type {any} */ f) => Math.min(...f.ring.map((/** @type {any} */ p) => p.s_m));
  const hMin = (/** @type {any} */ f) => Math.min(...f.ring.map((/** @type {any} */ p) => p.h_m));
  const hMax = (/** @type {any} */ f) => Math.max(...f.ring.map((/** @type {any} */ p) => p.h_m));
  it("section A-A: a straight stair across z = 0 is cut as one silhouette on its floor; one behind is seen; one in front is left out", () => {
    const quer = { _idx: 1, level: 0, start: { x: -4, z: 0 }, richtung_grad: 0, breite_m: 1, gelaender: "links" };
    const hinten = { _idx: 2, level: 0, start: { x: 1, z: -2 }, richtung_grad: 0, breite_m: 1 };
    const vorne = { _idx: 3, level: 0, start: { x: 1, z: 2 }, richtung_grad: 0, breite_m: 1 };
    const s = treppenImSchnitt([quer, hinten, vorne], m, EFH_108.geschosse, "x");
    const boden = treppenBezug(m, 0, EFH_108.geschosse).boden_m;
    const n = treppeBerechnen(quer, 2.9).n;
    assert.equal(s.geschnitten.length, 1);
    assert.equal(s.geschnitten[0].treppe, 1);
    nah(sMin(s.geschnitten[0]), -4, 1e-3);
    nah(hMin(s.geschnitten[0]), boden, 1e-3);
    nah(hMax(s.geschnitten[0]), boden + (n - 1) * (2.9 / n), 1e-3);
    // the stepped top: a rise and a going per tread
    assert.ok(s.geschnitten[0].ring.length >= 2 * (n - 1), `${s.geschnitten[0].ring.length} corners`);
    assert.equal(s.ansicht.length, 1);
    assert.equal(s.ansicht[0].treppe, 2);
    // the railing of the cut stair lies at z = −0.45 (behind the line): its handrail 0.90 m above the nosing line
    assert.equal(s.handlauf.length, 1);
    nah(s.handlauf[0].punkte[0].h_m, boden + 2.9 / n + 0.9, 1e-3);
  });
  it("section B-B reads s = z, q = −x", () => {
    const laengs = { _idx: 4, level: 0, start: { x: 0, z: -3 }, richtung_grad: 90, breite_m: 1 };
    const s = treppenImSchnitt([laengs], m, EFH_108.geschosse, "z");
    assert.equal(s.geschnitten.length, 1);
    nah(sMin(s.geschnitten[0]), -3, 1e-3);
  });
  it("U stair cut along its flight: one silhouette per flight with the sloped smooth underside of the plate (Musterhaus 15.12.2026)", () => {
    const U = { _idx: 5, level: 0, art: TREPPE_U, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1, steigungen: 16, steigungen_lauf1: 8, auftritt_m: 0.27, auge_m: 0.2, podest_tiefe_m: 1.05, wende: "rechts" };
    // section A-A at z = 0 runs along flight 1 (its centre line lies on z = 0)
    const s = treppenImSchnitt([U], m, EFH_108.geschosse, "x");
    assert.ok(s.geschnitten.length >= 1);
    const lauf = s.geschnitten[0];
    // a sloped edge (neither horizontal nor vertical) = the soffit of the flight plate; before, every tread was a box (only right angles)
    const schraeg = lauf.ring.some((p, i) => { const q = lauf.ring[(i + 1) % lauf.ring.length]; return Math.abs(q.s_m - p.s_m) > 1e-3 && Math.abs(q.h_m - p.h_m) > 1e-3; });
    assert.ok(schraeg, "sloped soffit");
  });
  it("prisms of the straight flight: rings of the tread boxes", () => {
    const G = { _idx: 1, level: 0, start: { x: 0, z: 0 }, richtung_grad: 0, breite_m: 1 };
    const p = treppePrismen(G, treppeBerechnen(G, 2.8));
    assert.equal(p.length, 15);
    assert.deepEqual(p[0].ring.map((q) => ({ x: Math.round(q.x * 1000) / 1000, z: Math.round(q.z * 1000) / 1000 })), [{ x: 0, z: -0.5 }, { x: 0.28, z: -0.5 }, { x: 0.28, z: 0.5 }, { x: 0, z: 0.5 }]);
  });
});

describe("115-13b quantities and import", () => {
  it("winder stair: one stair line, railing line KG 359 with count 0", async () => {
    const { classifiedElements } = await import("@core/lib/bimClassification.js");
    const els = classifiedElements({ footprintM: [{ x: -5, z: -5 }, { x: 5, z: -5 }, { x: 5, z: 5 }, { x: -5, z: 5 }], storeys: 2, storeyHeight: 2.8,
      customStairs: [{ ...W, start: { x: -3, z: 3 }, gelaender: "rechts" }, { _idx: 4, level: 0, art: "gerade", start: { x: 2, z: -3 }, richtung_grad: 90, breite_m: 1 }] });
    const st = (/** @type {string} */ id) => els.find((e) => e.id === id);
    nah(st("stair-5")?.mengen.length ?? 0, 4.2);
    nah(st("stair-5")?.mengen.area ?? 0, 2.707 * 2.707 - 1.707 * 1.707);
    assert.equal(st("stair-5")?.mengen.count, 1);
    assert.equal(st("stair-5-gelaender")?.kg, "359");
    assert.equal(st("stair-5-gelaender")?.mengen.count, 0);
    assert.ok((st("stair-5-gelaender")?.mengen.length ?? 0) > 4);
    assert.equal(st("stair-4-gelaender"), undefined, "no railing fields, no line");
  });
  it("import accepts the winder stair and railing fields, refuses wrong values", async () => {
    const { modellPruefen } = await import("../../packages/nova-core/src/lib/bauteil/modellImport.js");
    const fs = await import("node:fs");
    const lese = () => JSON.parse(fs.readFileSync(new URL("./fixtures/efh-108-import.json", import.meta.url), "utf8"));
    const j = lese();
    Object.assign(j.customStairs[0], { art: TREPPE_W, wende: "rechts", lauf1_m: 1.2, gelaender: "beide", gelaender_hoehe_m: 1.0, gelaender_fuellung: "glas" });
    const r = modellPruefen(j);
    assert.equal(r.ok, true, JSON.stringify(r.fehler));
    const t = r.normalisiert.customStairs[0];
    assert.equal(t.art, TREPPE_W);
    assert.equal(t.gelaender, "beide");
    for (const falsch of [{ gelaender: "oben" }, { gelaender_fuellung: "holz" }, { art: TREPPE_W, wende: "hoch" }, { gelaender_hoehe_m: -1 }]) {
      const k = lese();
      Object.assign(k.customStairs[0], falsch);
      assert.equal(modellPruefen(k).ok, false, JSON.stringify(falsch));
    }
  });
});

describe("115-13b IFC: winder stair with railings", () => {
  /** @type {string} */ let text;
  /** @type {string[]} */ const meldungen = [];
  before(async () => {
    const { exportIFCMitKatalog } = await import("@designer/lib/ifcExport");
    const { ladeKatalog } = await import("@core/lib/bauteil/katalog/index.js");
    const { ifcKombiSzenario } = await import("./fixtures/ifcKatalogKombi-11402.js");
    assert.equal(await ladeKatalog(), true);
    const sz = ifcKombiSzenario();
    const g = sz.opts.customStairs[0];
    text = await exportIFCMitKatalog(sz.model, { ...sz.opts, customStairs: [{ ...g, art: TREPPE_W, gelaender: "beide" }], onWarn: (/** @type {string} */ x) => meldungen.push(x) });
  });
  it("IfcStair QUARTER_WINDING_STAIR aggregates one WINDER flight and two IfcRailing", () => {
    assert.deepEqual(meldungen, []);
    const zeilen = text.split("\n");
    const stair = zeilen.filter((z) => z.includes("=IFCSTAIR("));
    assert.equal(stair.length, 1);
    assert.ok(stair[0].endsWith(".QUARTER_WINDING_STAIR.);"));
    const flights = zeilen.filter((z) => z.includes("=IFCSTAIRFLIGHT("));
    assert.equal(flights.length, 1);
    assert.ok(flights[0].endsWith(".WINDER.);"));
    const rails = zeilen.filter((z) => z.includes("=IFCRAILING("));
    assert.equal(rails.length, 2);
    assert.ok(rails.every((z) => z.endsWith(".GUARDRAIL.);")));
    const stairId = stair[0].split("=")[0];
    const agg = zeilen.find((z) => z.includes("=IFCRELAGGREGATES(") && z.includes(`,${stairId},(`));
    assert.ok(agg);
    for (const z of [...flights, ...rails]) assert.ok(agg.includes(z.split("=")[0]), z.split("=")[0]);
    assert.ok(text.includes("Pset_RailingCommon"));
  });
});
