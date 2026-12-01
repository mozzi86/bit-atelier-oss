// 2.3 / W-1118-05, W-1118-25 (108-13b): flush dormers, floor-length dormer window, limits from the main roof, knee-wall opening,
// dormer in the section. Test house as in gauben-10813.test.js: tests/unit/fixtures/efh-108.js, knee wall 1.00 m, gable roof 45°,
// ridge along x, eaves edge 0 at z = −5.1, eaves 4.15 m, DG floor 2.90 m.
// Hand calculation, flush dormer (setback 0) on edge 0, front top 2.50 m: roof on the eave line 4.15; y_front 5.40 → front 1.25 m;
// d* = 1.25 / (1 − tan 20°) = 1.25 / 0.63603 = 1.965 m; floor-length window: sill 0 (2.90), top 5.40 − 0.15 = 5.25 → h 2.35.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  gaubeBerechnen, gaubeBuendig, gaubeGrenzen, gaubenHuellOeffnungen, gaubeImSchnitt, GAUBE_FENSTER_STURZ_M, GAUBE_BUENDIG_M,
} from "@core/lib/bauteil/gauben.js";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { oeffnungPasst } from "@core/lib/bauteil/oeffnungen.js";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const model = efhModellMitKniestock(1);
const dach = globalesDach(model, "sattel", 45, gs);
const buendig = { _idx: 7, edge: 0, u_von_m: 2, u_bis_m: 4.3, neigung_grad: 20, ruecksprung_m: 0, front_hoehe_m: 2.5, fenster: { b: 1.4, h: 1.1, bruestung_m: 1.15, bodentief: true } };

describe("2.3 flush dormer", () => {
  it("gaubeBuendig: setback 0 … 5 cm is flush, more or missing is not", () => {
    assert.equal(gaubeBuendig({ ruecksprung_m: 0 }), true);
    assert.equal(gaubeBuendig({ ruecksprung_m: GAUBE_BUENDIG_M }), true);
    assert.equal(gaubeBuendig({ ruecksprung_m: 0.4 }), false);
    assert.equal(gaubeBuendig({}), false);
  });
  it("setback 0 computes without 'front-im-dach': front on the eave line, depth to the main roof", () => {
    const e = gaubeBerechnen(buendig, model, dach, gs);
    assert.equal(e.ok, true);
    if (!e.ok) return;
    assert.equal(e.buendig, true);
    assert.equal(e.kante, 0);
    assert.equal(e.y_dach_m, 4.15);
    assert.equal(e.front_m, 1.25);
    assert.equal(e.tiefe_m, 1.965);
    assert.equal(e.frontLinie[0].z, -5.1);
    // the plan outline runs from the facade to the line where the dormer roof meets the main roof
    assert.equal(e.grundriss[2].z, -3.135);
  });
  it("floor-length window: sill 0, height = front top − lintel, no 'fenster_im_dach' when flush, knee-wall part", () => {
    const e = gaubeBerechnen(buendig, model, dach, gs);
    assert.equal(e.ok, true);
    if (!e.ok || !e.fenster) return assert.fail("window expected");
    assert.equal(e.fenster.bodentief, true);
    assert.equal(e.fenster.bruestung_m, 0);
    assert.equal(e.fenster.h, 2.5 - GAUBE_FENSTER_STURZ_M);
    assert.deepEqual(e.warnungen, []);
    const k = e.fenster.kniestock;
    assert.ok(k);
    if (!k) return;
    assert.equal(k.u_m, 3.15);
    assert.equal(k.sill_m, 0);
    // knee-wall part ends on the wall crown of the built hull wall
    const wand = model.walls.find((w) => w.level === 1 && w.edge === 0);
    assert.equal(k.oben_m, Math.round((wand.elevation + wand.height) * 1000) / 1000);
    assert.equal(k.h_m, Math.round(wand.height * 1000) / 1000);
    // the floor-length window follows a changed front height
    const hoeher = gaubeBerechnen({ ...buendig, front_hoehe_m: 2.8 }, model, dach, gs);
    assert.ok(hoeher.ok && hoeher.fenster && Math.abs(hoeher.fenster.h - 2.65) < 1e-9);
  });
  it("the same floor-length window set back on the roof keeps the warning and has no knee-wall part", () => {
    const e = gaubeBerechnen({ ...buendig, ruecksprung_m: 1 }, model, dach, gs);
    assert.equal(e.ok, true);
    if (!e.ok) return;
    assert.ok(e.warnungen.some((w) => w.code === "fenster_im_dach"));
    assert.equal(e.fenster?.kniestock, null);
  });
  it("several dormers on one eave, one flush and one set back, both valid", () => {
    const zwei = [buendig, { ...buendig, _idx: 8, u_von_m: 6, u_bis_m: 8, ruecksprung_m: 0.8, front_hoehe_m: 2.8, fenster: { b: 1.2, h: 1.0, bruestung_m: 1.6 } }];
    const erg = zwei.map((g) => gaubeBerechnen(g, model, dach, gs));
    assert.deepEqual(erg.map((e) => e.ok), [true, true]);
    assert.deepEqual(erg.map((e) => e.ok && e.buendig), [true, false]);
  });
  it("a slope under 5° warns (flat roof), a slope as steep as the main roof is refused", () => {
    const flach = gaubeBerechnen({ ...buendig, neigung_grad: 3 }, model, dach, gs);
    assert.ok(flach.ok && flach.warnungen.some((w) => w.code === "neigung_flach"));
    const steil = gaubeBerechnen({ ...buendig, neigung_grad: 45 }, model, dach, gs);
    assert.equal(steil.ok, false);
    if (!steil.ok) assert.equal(steil.grund, "neigung");
    const funfzehn = gaubeBerechnen({ ...buendig, neigung_grad: 15 }, model, dach, gs);
    assert.equal(funfzehn.ok, true);
  });
});

describe("2.3 gaubeGrenzen", () => {
  it("slope up to main slope − 1°, position up to the edge length, setback until the front meets the roof", () => {
    const gr = gaubeGrenzen(model, dach, buendig, gs);
    assert.ok(gr);
    if (!gr) return;
    assert.equal(gr.neigung_min_grad, 5);
    assert.equal(gr.neigung_max_grad, 44);
    assert.equal(gr.lage_max_m, 11.4);
    // front top 5.40, roof on the eave line 4.15, tan 45° = 1 → (5.40 − 0.05 − 4.15) / 1 = 1.20 m
    assert.equal(gr.ruecksprung_max_m, 1.2);
    const knapp = gaubeBerechnen({ ...buendig, ruecksprung_m: 1.19 }, model, dach, gs);
    assert.equal(knapp.ok, true);
    const zuweit = gaubeBerechnen({ ...buendig, ruecksprung_m: 1.3 }, model, dach, gs);
    assert.equal(zuweit.ok, false);
  });
  it("gable edge and flat roof give no limits", () => {
    assert.equal(gaubeGrenzen(model, dach, { ...buendig, edge: 1 }, gs), null);
    assert.equal(gaubeGrenzen(model, null, buendig, gs), null);
  });
});

describe("2.3 gaubenHuellOeffnungen", () => {
  it("derives one hull opening per flush dormer with a window in the knee wall; it fits the wall", () => {
    const ops = gaubenHuellOeffnungen([buendig, { ...buendig, _idx: 9, ruecksprung_m: 1 }, { ...buendig, _idx: 10, fenster: null }], model, dach, gs);
    assert.equal(ops.length, 1);
    const o = ops[0];
    assert.equal(o.abgeleitet, "gaube");
    assert.equal(o.gaube_idx, 7);
    assert.equal(o.level, 1);
    assert.equal(o.edge, 0);
    assert.equal(o.kind, "window");
    assert.equal(o.typeId, "french");
    assert.equal(o.width, 1.4);
    assert.equal(o.sill, 0);
    const wand = model.walls.find((w) => w.level === 1 && w.edge === 0);
    const len = Math.hypot(wand.b.x - wand.a.x, wand.b.z - wand.a.z);
    assert.equal(oeffnungPasst({ w: o.width, h: o.height, sill: o.sill }, len, wand.height).ok, true);
  });
  it("takes the window's typeId (the hook for the floor-to-ceiling type of 124-10)", () => {
    const ops = gaubenHuellOeffnungen([{ ...buendig, fenster: { ...buendig.fenster, typeId: "double" } }], model, dach, gs);
    assert.equal(ops[0].typeId, "double");
  });
  it("a window on a sill above the wall crown leaves the knee wall closed", () => {
    assert.deepEqual(gaubenHuellOeffnungen([{ ...buendig, fenster: { b: 1.4, h: 1.0, bruestung_m: 1.4 } }], model, dach, gs), []);
    assert.deepEqual(gaubenHuellOeffnungen([buendig], model, null, gs), []);
  });
});

describe("2.3 gaubeImSchnitt", () => {
  it("B-B (plane x = 0) through a dormer at x −1…+1: front cut vertical, dormer roof cut along its slope", () => {
    const g = { ...buendig, u_von_m: 4.7, u_bis_m: 6.7 }; // edge 0 runs from x −5.7: u 4.7 … 6.7 → x −1 … +1
    const e = gaubeBerechnen(g, model, dach, gs);
    const s = gaubeImSchnitt(e, "z");
    const front = s.geschnitten.find((c) => c.teil === "front");
    const dachCut = s.geschnitten.find((c) => c.teil === "dach");
    assert.ok(front && dachCut);
    if (!front || !dachCut) return;
    assert.deepEqual(front.punkte.map((p) => p.s_m), [-5.1, -5.1]);
    assert.deepEqual(front.punkte.map((p) => p.h_m).sort(), [4.15, 5.4]);
    assert.deepEqual(dachCut.punkte.map((p) => p.h_m).sort(), [5.4, 6.115]);
    // the cheeks are parallel to the plane: seen in elevation, not cut
    assert.ok(s.ansicht.some((a) => a.teil === "wange-1"));
  });
  it("A-A (plane z = 0) misses the dormer on the north eave: front and window in elevation only", () => {
    const s = gaubeImSchnitt(gaubeBerechnen(buendig, model, dach, gs), "x");
    assert.equal(s.geschnitten.length, 0);
    assert.ok(s.ansicht.some((a) => a.teil === "front"));
    assert.ok(s.ansicht.some((a) => a.teil === "fenster"));
  });
  it("a refused dormer gives nothing", () => {
    assert.deepEqual(gaubeImSchnitt({ ok: false, grund: "kante", text: "" }, "x"), { geschnitten: [], ansicht: [] });
  });
});
