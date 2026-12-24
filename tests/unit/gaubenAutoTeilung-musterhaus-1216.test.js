// Musterhaus 16.12.2026 ("Automatik: Wand trifft Fenster"): an inner wall of the top storey that meets a dormer window gets a casement post
// there, unless the record gives its own division (teilung_u_m / felder) or switches the automatic off. Test house as
// gaubenTeilung-musterhaus-1216.test.js (placeholder house, no data of the real project).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gaubeBerechnen, gaubenAutoTeilung, gaubenHuellOeffnungen, fensterTeilungen, huellKante, GAUBE_WAND_REICHWEITE_M } from "@core/lib/bauteil/gauben.js";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { planGrafik } from "@designer/lib/vektorPlan";
import { exposeSzeneBauen } from "@designer/lib/exposeSzene.js";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const model = efhModellMitKniestock(1);
const dach = globalesDach(model, "sattel", 45, gs);
const gaube = (/** @type {any} */ fenster = {}, /** @type {any} */ extra = {}) => ({ _idx: 3, edge: 0, u_von_m: 2, u_bis_m: 5.8, neigung_grad: 20, ruecksprung_m: 0, front_hoehe_m: 2.6, fenster: { b: 3.4, h: 1.1, bruestung_m: 0, bodentief: true, ...fenster }, ...extra });
const erg0 = /** @type {any} */ (gaubeBerechnen(gaube(), model, dach, gs));
const oben = erg0.level;
const [w0, w1] = erg0.fenster.punkte3d;
const e = { x: (w1.x - w0.x) / erg0.fenster.b, z: (w1.z - w0.z) / erg0.fenster.b };
const kante = /** @type {any} */ (huellKante(model.footprint, 0));
const n = { x: -kante.aussen.x, z: -kante.aussen.z };
/** an inner wall across the window line at `t` m from the window start, from `von` to `bis` m behind the line (negative = in front) */
const wand = (t, von, bis, extra = {}) => {
  const p = (s) => ({ x: w0.x + e.x * t + n.x * s, z: w0.z + e.z * t + n.z * s });
  return { a: p(von), b: p(bis), level: oben, thickness: 0.115, _idx: 9, ...extra };
};
const posten = (gauben) => /** @type {any} */ (gaubeBerechnen(gauben[0], model, dach, gs)).fenster;

describe("gaubenAutoTeilung — a post where an inner wall meets the window", () => {
  it("a wall ending at the inner face of the knee wall (0,30 m behind the window) gives a post there", () => {
    const g = gaubenAutoTeilung([gaube()], model, dach, gs, [wand(1.7, 0.3, 4)]);
    const f = posten(g);
    assert.deepEqual(f.teilungen_m, [1.7]);
    assert.equal(f.teilung_quelle, "auto");
    assert.deepEqual(g[0].fenster.teilung_wand_m, [1.7]);
  });
  it("a wall crossing the window line counts too; two walls give two posts", () => {
    const g = gaubenAutoTeilung([gaube()], model, dach, gs, [wand(1.1, -0.5, 3), wand(2.4, 0.2, 3, { _idx: 10 })]);
    assert.deepEqual(posten(g).teilungen_m, [1.1, 2.4]);
  });
  it("no post: wall too far inside, parallel, on another storey, or leaving a field under 0,20 m", () => {
    const leer = (w) => gaubenAutoTeilung([gaube()], model, dach, gs, [w]);
    assert.equal(posten(leer(wand(1.7, GAUBE_WAND_REICHWEITE_M + 0.2, 4))).teilungen_m.length, 0);
    const parallel = { a: { x: w0.x + n.x * 0.4, z: w0.z + n.z * 0.4 }, b: { x: w1.x + n.x * 0.4, z: w1.z + n.z * 0.4 }, level: oben, thickness: 0.115 };
    assert.equal(posten(leer(parallel)).teilungen_m.length, 0);
    assert.equal(posten(leer(wand(1.7, 0.3, 4, { level: oben - 1 }))).teilungen_m.length, 0);
    assert.equal(posten(leer(wand(0.1, 0.3, 4))).teilungen_m.length, 0);
  });
  it("no walls / no dormers: the same list comes back (nothing to redraw)", () => {
    const liste = [gaube()];
    assert.equal(gaubenAutoTeilung(liste, model, dach, gs, []), liste);
    assert.equal(gaubenAutoTeilung(liste, model, dach, gs, [wand(1.7, 3, 6)]), liste);
  });
});

describe("the record's own division wins; switching off; the check", () => {
  it("teilung_u_m wins — and a wall without a post is named", () => {
    const g = gaubenAutoTeilung([gaube({ teilung_u_m: 1.2 })], model, dach, gs, [wand(1.7, 0.3, 4)]);
    const erg = /** @type {any} */ (gaubeBerechnen(g[0], model, dach, gs));
    assert.deepEqual(erg.fenster.teilungen_m, [1.2]);
    assert.equal(erg.fenster.teilung_quelle, "eingabe");
    const w = erg.warnungen.find((x) => x.code === "wand_ohne_pfosten");
    assert.ok(w);
    assert.equal(w.wert, 1.7);
  });
  it("own post at the wall: no warning", () => {
    const g = gaubenAutoTeilung([gaube({ teilung_u_m: 1.7 })], model, dach, gs, [wand(1.7, 0.3, 4)]);
    assert.equal(/** @type {any} */ (gaubeBerechnen(g[0], model, dach, gs)).warnungen.some((x) => x.code === "wand_ohne_pfosten"), false);
  });
  it("teilung_auto false: no automatic post, the wall is named", () => {
    const g = gaubenAutoTeilung([gaube({ teilung_auto: false })], model, dach, gs, [wand(1.7, 0.3, 4)]);
    const erg = /** @type {any} */ (gaubeBerechnen(g[0], model, dach, gs));
    assert.deepEqual(erg.fenster.teilungen_m, []);
    assert.ok(erg.warnungen.some((x) => x.code === "wand_ohne_pfosten"));
  });
  it("the stored record is untouched", () => {
    const roh = gaube();
    gaubenAutoTeilung([roh], model, dach, gs, [wand(1.7, 0.3, 4)]);
    assert.equal("teilung_auto_m" in roh.fenster, false);
  });
  it("fensterTeilungen: automatic posts come last and are filtered against the window width", () => {
    assert.deepEqual(fensterTeilungen({ teilung_auto_m: [1.7, 3.3] }, 3.4), { teilungen_m: [1.7], verworfen: [], quelle: "auto" });
    assert.equal(fensterTeilungen({ felder: 2, teilung_auto_m: [1.0] }, 3.4).quelle, "felder");
  });
});

describe("the sheet draws the automatic post", () => {
  it("chain 1,70 | 1,70 from the wall alone", () => {
    const g = gaubenAutoTeilung([gaube()], model, dach, gs, [wand(1.7, 0.3, 4)]);
    const blatt = planGrafik({ model, level: oben, envOpenings: gaubenHuellOeffnungen(g, model, dach, gs), gauben: g, dach, geschosse: gs, massketten: true, ansicht: {} });
    const texte = blatt.elemente.filter((x) => x.art === "text" && x.ebene === "bemassung").map((x) => x.text);
    assert.ok(texte.filter((x) => x === "1,70").length >= 2, texte.join(" "));
  });
});

describe("the exposé picture draws the automatic post (finding A-9)", () => {
  const mat = new Proxy({}, { get: () => ({ map: null }) });
  /** all vertex positions of the picture for one dormer, rounded to mm */
  const punkte = (/** @type {any} */ g) => {
    const b = exposeSzeneBauen({ model, dach, gs, hoehe: () => -1.2, mat: /** @type {any} */ (mat), gauben: [g] });
    const p = b.gruppe.children.map((/** @type {any} */ m) => Array.from(m.geometry?.attributes?.position?.array || [], (/** @type {any} */ v) => Math.round(v * 1000)));
    b.frei();
    return JSON.stringify(p);
  };
  it("a wall at 1,20 m gives the same casement as the entered division 1,20 m, not four equal fields", () => {
    const auto = gaubenAutoTeilung([gaube()], model, dach, gs, [wand(1.2, 0.3, 4)])[0];
    assert.deepEqual(posten([auto]).teilungen_m, [1.2]);
    assert.equal(punkte(auto), punkte(gaube({ teilung_u_m: 1.2 })));
    assert.notEqual(punkte(auto), punkte(gaube()));
  });
  it("without a wall the picture keeps its own rule, `felder` too", () => {
    assert.equal(punkte(gaube()), punkte(gaube({ felder: 4 })));
  });
});
