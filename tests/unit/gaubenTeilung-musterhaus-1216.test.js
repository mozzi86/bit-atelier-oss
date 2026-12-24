// Musterhaus walkthrough 15.12.2026 (point 7): a dormer window divided by a casement post — the chains measure up to the post (1,70 | 1,70),
// the plan draws it as a post across the wall, the elevation and 3D show it. Test house: tests/unit/fixtures/efh-108.js with a 1.00 m
// knee wall, gable roof 45°, eaves edge 0 at z = −5.1 (as gauben-108-13b.test.js). The dormer below is shaped like the Musterhaus ones
// (flush, floor-length window 3.40 m) but placed in the placeholder house; no data of the real project.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  gaubeBerechnen, gaubenHuellOeffnungen, fensterTeilungen, gaubenPfosten, gaubenEinzelfenster, pfostenBreite, GAUBE_FELD_MIN_M,
} from "@core/lib/bauteil/gauben.js";
import { huellOeffnungenListe, pfostenListe } from "@core/lib/bauteil/huellOeffnungen.js";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { planGrafik } from "@designer/lib/vektorPlan";
import { planKetten } from "@designer/lib/planMassketten.js";
import { ansichtGrafik } from "@designer/lib/ansichtGrafik.js";
import { jsxUmgebung } from "./helpers/jsxRender.mjs";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const model = efhModellMitKniestock(1);
const dach = globalesDach(model, "sattel", 45, gs);
/** flush dormer 3.80 m wide, floor-length window 3.40 m, post 1.70 m from the window start */
const gaube = (/** @type {any} */ fenster = {}) => ({ _idx: 3, edge: 0, u_von_m: 2, u_bis_m: 5.8, neigung_grad: 20, ruecksprung_m: 0, front_hoehe_m: 2.6, fenster: { b: 3.4, h: 1.1, bruestung_m: 0, bodentief: true, ...fenster } });
const geteilt = gaube({ teilung_u_m: 1.7 });

describe("Musterhaus 15.12.2026: division of a dormer window (fensterTeilungen)", () => {
  it("teilung_u_m gives the post; felder 2 the middle; teilung_u_m wins over felder; nothing = no post", () => {
    assert.deepEqual(fensterTeilungen({ teilung_u_m: 1.7 }, 3.4), { teilungen_m: [1.7], verworfen: [], quelle: "eingabe" });
    assert.deepEqual(fensterTeilungen({ felder: 2 }, 3.4).teilungen_m, [1.7]);
    assert.deepEqual(fensterTeilungen({ felder: 3 }, 3.0).teilungen_m, [1, 2]);
    assert.deepEqual(fensterTeilungen({ teilung_u_m: 1.2, felder: 2 }, 3.4).teilungen_m, [1.2]);
    assert.deepEqual(fensterTeilungen({}, 3.4).teilungen_m, []);
    assert.deepEqual(fensterTeilungen({ teilung_u_m: "" }, 3.4).teilungen_m, []);
    assert.deepEqual(fensterTeilungen(null, 3.4).teilungen_m, []);
  });
  it("a list of posts is sorted; a post leaving a field under 0.20 m is dropped and named", () => {
    assert.deepEqual(fensterTeilungen({ teilung_u_m: [2.4, 1.0] }, 3.4), { teilungen_m: [1, 2.4], verworfen: [], quelle: "eingabe" });
    assert.deepEqual(fensterTeilungen({ teilung_u_m: 3.3 }, 3.4), { teilungen_m: [], verworfen: [3.3], quelle: null });
    assert.deepEqual(fensterTeilungen({ teilung_u_m: [1.0, 1.1] }, 3.4), { teilungen_m: [1], verworfen: [1.1], quelle: "eingabe" });
    assert.equal(fensterTeilungen({ teilung_u_m: "x" }, 3.4).verworfen.length, 1);
    // equal fields narrower than the minimum: no division at all
    assert.deepEqual(fensterTeilungen({ felder: 4 }, 4 * GAUBE_FELD_MIN_M - 0.01).teilungen_m, []);
  });
});

describe("Musterhaus 15.12.2026: dormer with a divided window", () => {
  it("gaubeBerechnen carries the posts on the window; a post outside the window is a warning, not a silent move", () => {
    const e = gaubeBerechnen(geteilt, model, dach, gs);
    assert.ok(e.ok && e.fenster);
    if (!e.ok || !e.fenster) return;
    assert.equal(e.fenster.b, 3.4);
    assert.deepEqual(e.fenster.teilungen_m, [1.7]);
    assert.ok(!e.warnungen.some((w) => w.code === "teilung_ausserhalb"));
    const falsch = gaubeBerechnen(gaube({ teilung_u_m: 3.3 }), model, dach, gs);
    assert.ok(falsch.ok && falsch.fenster);
    if (!falsch.ok || !falsch.fenster) return;
    assert.deepEqual(falsch.fenster.teilungen_m, []);
    assert.deepEqual(falsch.warnungen.filter((w) => w.code === "teilung_ausserhalb").map((w) => w.wert), [3.3]);
    const ohne = gaubeBerechnen(gaube(), model, dach, gs);
    assert.ok(ohne.ok && ohne.fenster && ohne.fenster.teilungen_m.length === 0);
  });
  it("the knee-wall opening of a flush dormer carries pfosten_m; the resolved hull list keeps it", () => {
    const [o] = gaubenHuellOeffnungen([geteilt], model, dach, gs);
    assert.ok(o);
    assert.deepEqual(o.pfosten_m, [1.7]);
    assert.equal(o.width, 3.4);
    const [ohne] = gaubenHuellOeffnungen([gaube()], model, dach, gs);
    assert.equal("pfosten_m" in ohne, false, "no field without a division");
    const [h] = huellOeffnungenListe({ walls: model.walls, placed: [o] });
    assert.deepEqual(h.pfosten_m, [1.7]);
    assert.deepEqual(huellOeffnungenListe({ walls: model.walls, placed: [ohne] })[0].pfosten_m, []);
  });
  it("pfostenListe keeps posts strictly inside the width, sorted", () => {
    assert.deepEqual(pfostenListe([2, 0, 1, 3.4, -1, "x"], 3.4), [1, 2]);
    assert.deepEqual(pfostenListe(1.7, 3.4), [1.7]);
    assert.deepEqual(pfostenListe(undefined, 3.4), []);
  });
});

describe("Musterhaus 15.12.2026: chains and plan symbol measure up to the post (1,70 | 1,70)", () => {
  const abgeleitet = gaubenHuellOeffnungen([geteilt], model, dach, gs);
  const oben = gaubeBerechnen(geteilt, model, dach, gs).level;
  const blatt = (/** @type {any[]} */ env, /** @type {any[]} */ gauben) => planGrafik({ model, level: oben, envOpenings: env, gauben, dach, geschosse: gs, massketten: true, ansicht: {} });
  const texte = (/** @type {any} */ g) => g.elemente.filter((e) => e.art === "text" && e.ebene === "bemassung").map((e) => e.text);

  it("planKetten: the post is a station of the opening row", () => {
    const w = model.walls.find((x) => x.level === oben && x.edge === 0);
    const k0 = `env:${w.level}:${w.edge}`;
    const mit = planKetten({ huellWaende: [w], oeffnungen: new Map([[k0, [{ mitte_u: 3.9, breite: 3.4, pfosten: [1.7] }]]]) });
    const ohne = planKetten({ huellWaende: [w], oeffnungen: new Map([[k0, [{ mitte_u: 3.9, breite: 3.4 }]]]) });
    const reihe = (/** @type {any[]} */ ks) => ks.find((k) => k.art === "oeffnungen");
    assert.equal(reihe(mit).punkte.length, reihe(ohne).punkte.length + 1);
    const stuecke = reihe(mit).punkte.slice(1).map((p, i) => Math.round(Math.hypot(p.x - reihe(mit).punkte[i].x, p.z - reihe(mit).punkte[i].z) * 100) / 100);
    assert.ok(stuecke.filter((s) => s === 1.7).length === 2, `two fields of 1.70 m in ${stuecke.join(" | ")}`);
  });
  it("sheet: the chain prints 1,70 twice and a post line crosses the wall in the opening", () => {
    const mit = blatt(abgeleitet, [geteilt]);
    const ohne = blatt(gaubenHuellOeffnungen([gaube()], model, dach, gs), [gaube()]);
    assert.ok(texte(mit).filter((t) => t === "1,70").length >= 2, texte(mit).join(" "));
    assert.ok(!texte(ohne).includes("1,70"));
    assert.ok(texte(ohne).includes("3,40"));
    const linien = (/** @type {any} */ g) => g.elemente.filter((e) => e.ebene === "oeffnung" && e.offen).length;
    assert.equal(linien(mit), linien(ohne) + 1);
  });
  it("sheet: a dormer set back on the roof marks the post across its window line", () => {
    const zurueck = { ...geteilt, ruecksprung_m: 1, front_hoehe_m: 2.6, fenster: { b: 1.4, h: 1.0, bruestung_m: 1.4, teilung_u_m: 0.7 } };
    const e = gaubeBerechnen(zurueck, model, dach, gs);
    assert.ok(e.ok && e.fenster && !e.fenster.kniestock);
    if (!e.ok || !e.fenster) return;
    const [m] = gaubenPfosten(e.fenster, 0.08);
    assert.ok(m);
    assert.ok(Math.abs(Math.hypot(m[1].x - m[0].x, m[1].z - m[0].z) - 0.16) < 1e-6);
    const mitte = { x: (m[0].x + m[1].x) / 2, z: (m[0].z + m[1].z) / 2 }, p0 = e.fenster.punkte3d[0];
    assert.ok(Math.abs(Math.hypot(mitte.x - p0.x, mitte.z - p0.z) - 0.7) < 1e-3);
    const g = (/** @type {any} */ x) => blatt([], [x]).elemente.filter((el) => el.ebene === "gaube").length;
    assert.equal(g(zurueck), g({ ...zurueck, fenster: { ...zurueck.fenster, teilung_u_m: undefined } }) + 1);
  });
  it("elevation: one post line over the full opening height", () => {
    const w = model.walls.find((x) => x.level === oben && x.edge === 0);
    const [h] = huellOeffnungenListe({ walls: model.walls, placed: abgeleitet });
    const o = { a: w.a, b: w.b, u: h.u, breite_m: h.width, unten_m: h.unten_m, oben_m: h.unten_m + h.height, art: "window" };
    for (const richtung of /** @type {const} */ (["sued", "nord", "ost", "west"])) {
      const n = (/** @type {any} */ x) => ansichtGrafik({ model, dach, richtung, oeffnungen: [x] }).elemente.filter((e) => e.ebene === "oeffnung").length;
      const plus = n({ ...o, pfosten_m: [1.7] }) - n(o);
      assert.ok(plus === 0 || plus === 1, richtung);
      if (plus) return;
    }
    assert.fail("no elevation shows the dormer facade");
  });
});

describe("Musterhaus 15.12.2026: studio floor plan (BimPlan2D, SSR) draws the post and measures to it", () => {
  /** @type {Awaited<ReturnType<typeof jsxUmgebung>>} */
  let u;
  /** @type {any} */
  let BimPlan2D;
  before(async () => {
    u = await jsxUmgebung();
    BimPlan2D = (await u.laden("/packages/nova-designer/src/components/BimPlan2D.jsx")).default;
  });
  after(async () => { await u?.schliessen(); });

  it("post line in the hull opening and the chain pieces 1,70 | 1,70", () => {
    const oben = gaubeBerechnen(geteilt, model, dach, gs).level;
    const env = gaubenHuellOeffnungen([geteilt], model, dach, gs);
    const svg = u.rendern(BimPlan2D, { model, mode: "grundriss", level: oben, storeyHeight: 2.9, height: 520, readOnly: true, envOpenings: env, gauben: [geteilt], dach, geschosse: gs });
    assert.equal((svg.match(/data-fenster-pfosten=""/g) || []).length, 1);
    assert.ok((svg.match(/>1,70</g) || []).length >= 2, "two chain pieces of 1,70");
    const ohne = u.rendern(BimPlan2D, { model, mode: "grundriss", level: oben, storeyHeight: 2.9, height: 520, readOnly: true, envOpenings: gaubenHuellOeffnungen([gaube()], model, dach, gs), gauben: [gaube()], dach, geschosse: gs });
    assert.equal((ohne.match(/data-fenster-pfosten=""/g) || []).length, 0);
  });
});

describe("Musterhaus 23.12.2026: width of the dormer window post (pfosten_breite_m)", () => {
  const breit = gaube({ teilung_u_m: 1.7, pfosten_breite_m: 0.2 });
  it("default 0.08 m without a value; the record's width otherwise", () => {
    assert.equal(gaubeBerechnen(geteilt, model, dach, gs).fenster.pfosten_breite_m, 0.08);
    assert.equal(gaubeBerechnen(breit, model, dach, gs).fenster.pfosten_breite_m, 0.2);
    assert.equal(pfostenBreite({ pfosten_breite_m: "x" }, [1.7], 3.4), 0.08);
    assert.equal(pfostenBreite({ pfosten_breite_m: 0.2 }, [], 3.4), 0.08);
  });
  it("never wider than 80 % of the narrowest field", () => {
    assert.equal(pfostenBreite({ pfosten_breite_m: 5 }, [1.0], 3.4), 0.8);
  });
  it("separate windows between wall posts, each with its share of felder_oben", () => {
    const f = gaubeBerechnen(breit, model, dach, gs).fenster;
    assert.deepEqual(gaubenEinzelfenster(f, { felder_oben: 4 }), [{ u0_m: 0, u1_m: 1.6, fluegel_m: [0.8] }, { u0_m: 1.8, u1_m: 3.4, fluegel_m: [2.6] }]);
    assert.deepEqual(gaubenEinzelfenster(f, {}).map((x) => x.fluegel_m), [[], []]);
    assert.deepEqual(gaubenEinzelfenster(gaubeBerechnen(geteilt, model, dach, gs).fenster, { felder_oben: 4 }), []);
  });
  it("a wall post shows both edges in the plan, the hull opening carries the width; a casement bar stays as before", () => {
    assert.equal(gaubenPfosten(gaubeBerechnen(breit, model, dach, gs).fenster, 0.1).length, 2);
    assert.equal(gaubenPfosten(gaubeBerechnen(geteilt, model, dach, gs).fenster, 0.1).length, 1);
    assert.equal(gaubenHuellOeffnungen([breit], model, dach, gs)[0]?.pfosten_breite_m, 0.2);
    assert.equal("pfosten_breite_m" in (gaubenHuellOeffnungen([geteilt], model, dach, gs)[0] || {}), false);
  });
});
