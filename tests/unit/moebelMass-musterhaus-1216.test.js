// Musterhaus review 15.12.2026, item 9: a placed piece may carry its own width b and depth t (a shelf of 1,15 × 0,30 instead of the
// catalogue 1,00 × 0,40). Every reader of the size follows it: body rect, movement area, collision check, 3D / exposé bodies,
// sheet, plan symbol; the inspector writes it (masseSetzen keeps the back edge at the wall).
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { eigenesMass, masseMit, MOEBEL_MASS_MIN_M, MOEBEL_MASS_MAX_M } from "@core/lib/moebelMass.js";
import { moebelById, moebelMasse, masseSetzen, itemRect, varianteTauschen } from "@designer/lib/moebel";
import { bewegungsRechtecke, bewegungsPruefung, blattMoebel } from "@designer/lib/moebelBewegung";
import { moebelAufloesen, moebelKoerper } from "@designer/lib/exposeMoebel.js";
import { jsxUmgebung } from "./helpers/jsxRender.mjs";

const regal = (extra = {}) => ({ id: "r", typ: "regal", x: 2, y: 0.2, rot: 0, ...extra });
const raum = (name = "Abstellraum") => ({ name, points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] });

describe("moebelMass — own size of a placed piece", () => {
  it("usable values only; comma decimals; out of range is ignored", () => {
    assert.equal(eigenesMass(1.15), 1.15);
    assert.equal(eigenesMass("0,3"), 0.3);
    assert.equal(eigenesMass(MOEBEL_MASS_MIN_M), MOEBEL_MASS_MIN_M);
    assert.equal(eigenesMass(MOEBEL_MASS_MAX_M + 0.01), null);
    assert.equal(eigenesMass(0.05), null);
    assert.equal(eigenesMass(""), null);
    assert.equal(eigenesMass("abc"), null);
    assert.equal(eigenesMass(null), null);
  });
  it("own value wins, unusable value falls back to the type and is named", () => {
    const typ = moebelById("regal");
    assert.deepEqual(masseMit({ b: 1.15, t: 0.3 }, typ), { b: 1.15, t: 0.3, eigen: true, ungueltig: [] });
    assert.deepEqual(masseMit({}, typ), { b: 1, t: 0.4, eigen: false, ungueltig: [] });
    assert.deepEqual(masseMit({ b: -1, t: 0.3 }, typ), { b: 1, t: 0.3, eigen: true, ungueltig: ["b"] });
    assert.equal(moebelMasse({ typ: "gibtsnicht", b: 1 }), null);
  });
});

describe("every reader follows the size of the piece", () => {
  it("body rect, turned", () => {
    assert.deepEqual(itemRect(regal({ b: 1.15, t: 0.3 })), { x: 2 - 0.575, y: 0.2 - 0.15, w: 1.15, h: 0.3 });
    const r = itemRect(regal({ b: 1.15, t: 0.3, rot: 90 }));
    assert.equal(Math.round(r.w * 1000) / 1000, 0.3);
    assert.equal(Math.round(r.h * 1000) / 1000, 1.15);
  });
  it("movement area as wide as the piece, starting at its own front", () => {
    const [vorn] = bewegungsRechtecke(regal({ b: 1.15, t: 0.3 }), "standard", { nutzung: "wohnen", abstell: true });
    assert.equal(Math.round(vorn.w * 1000) / 1000, 1.15);
    assert.equal(Math.round(vorn.y * 1000) / 1000, 0.35);
  });
  it("collision check uses the own size: two 0,30-deep shelves facing across 0,65 m are fine, catalogue 0,40 would not be", () => {
    const paar = (t) => [regal({ id: "a", t, y: t / 2 }), regal({ id: "b", t, rot: 180, y: t + 0.65 + t / 2 })];
    assert.equal(bewegungsPruefung(paar(0.3), raum()).warnungen.length, 0);
    const katalog = [regal({ id: "a" }), regal({ id: "b", rot: 180, y: 0.4 + 0.55 + 0.2 })];
    assert.equal(bewegungsPruefung(katalog, raum()).warnungen.length, 1);
  });
  it("resolved furniture (3D / exposé / sheet) carries the size", () => {
    const zone = { ...raum(), level: 0, guid: "g1" };
    const [it0] = moebelAufloesen({ "guid:g1": [regal({ b: 1.15, t: 0.3 })] }, [zone], [moebelById("regal")]);
    assert.equal(it0.def.b, 1.15);
    assert.equal(it0.def.t, 0.3);
    assert.equal(moebelById("regal").b, 1, "the catalogue type stays untouched");
    const koerper = blattMoebel([it0], 0).koerper[0];
    assert.equal(Math.round((Math.max(...koerper.map((p) => p.x)) - Math.min(...koerper.map((p) => p.x))) * 1000) / 1000, 1.15);
    const boxen = [];
    moebelKoerper(it0.def, (b) => boxen.push(b));
    assert.ok(boxen.length > 0);
    const [ohne] = moebelAufloesen({ "guid:g1": [regal()] }, [zone], [moebelById("regal")]);
    assert.equal(ohne.def, moebelById("regal"), "without own size the type object itself");
  });
});

describe("masseSetzen — the inspector", () => {
  it("depth change keeps the back edge at the wall, width changes about the centre", () => {
    const n = masseSetzen(regal(), { t: 0.3 });
    assert.equal(n.t, 0.3);
    assert.equal(n.y, 0.15); // back edge stays at y = 0
    assert.equal(n.x, 2);
    const w = masseSetzen(regal(), { b: 1.15 });
    assert.equal(w.b, 1.15);
    assert.deepEqual([w.x, w.y], [2, 0.2]);
    const gedreht = masseSetzen(regal({ rot: 90, x: 0.2, y: 2 }), { t: 0.3 });
    assert.deepEqual([gedreht.x, gedreht.y], [0.25, 2]); // rot 90: the front faces −x, the back edge stays at x = 0,40
  });
  it("empty removes the own value, an unusable one leaves it, nothing changed = same object", () => {
    const mit = masseSetzen(regal(), { b: 1.15, t: 0.3 });
    const zurueck = masseSetzen(mit, { b: "", t: null });
    assert.equal("b" in zurueck, false);
    assert.equal("t" in zurueck, false);
    assert.deepEqual([zurueck.x, zurueck.y], [2, 0.2]);
    assert.equal(masseSetzen(mit, { b: 0.01 }), mit);
    assert.equal(masseSetzen(mit, { b: 1.15 }), mit);
  });
  it("a size variant drops the own size and keeps the back edge of the own depth", () => {
    const wt = { id: "w", typ: "waschtisch", x: 1, y: 0.3, rot: 0, t: 0.5 };
    const v = moebelById("waschtisch_80") ? varianteTauschen(wt, "waschtisch_80") : null;
    if (!v) return;
    assert.equal("t" in v, false);
    const neuT = moebelById("waschtisch_80").t;
    assert.equal(v.y, Math.round((0.3 + (neuT - 0.5) / 2) * 1000) / 1000);
  });
});

describe("MoebelSymbolLinien — symbol at the size of the piece", () => {
  /** @type {Awaited<ReturnType<typeof jsxUmgebung>>} */
  let u;
  let Linien;
  before(async () => {
    u = await jsxUmgebung();
    Linien = (await u.laden("/packages/nova-designer/src/components/MoebelSymbolBild.jsx")).MoebelSymbolLinien;
  });
  after(() => u?.schliessen?.());
  it("the drawn symbol spans the own width", () => {
    const breite = (item) => {
      const svg = u.rendern(Linien, { item, X: (x) => x * 100, Z: (z) => z * 100, SCALE: 100 });
      const xs = [...svg.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => Number(m[1]));
      return xs.length ? Math.round(Math.max(...xs) - Math.min(...xs)) : 0;
    };
    const typ = "doppelbett";
    const item = { id: "d", typ, x: 3, y: 3, rot: 0 };
    assert.equal(breite(item), Math.round(moebelById(typ).b * 100));
    assert.equal(breite({ ...item, b: 2.2 }), 220);
  });
});
