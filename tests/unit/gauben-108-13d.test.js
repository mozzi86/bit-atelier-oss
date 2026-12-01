// 108-13d: ridge and valleys of a cross gable in the attic plan (screen, sheet/PDF, DXF), the inspector limits of a cross gable and the
// dormer roof covering in the building model. Test house as in gauben-10813.test.js: tests/unit/fixtures/efh-108.js, knee wall 1.00 m,
// gable roof 45°, eaves at z = ±5.10, eaves height 4.15 m, DG floor 2.90 m.
// Hand calculation (same cross gable as gauben-10813): edge 2, u 3.70 … 7.70, flush, eave 2.65 m over the DG floor → y_front 5.55,
//   ridge 7.55; eaves meet the main roof d1 = 1.40 behind the facade, the ridge d2 = 3.40. In plan: ridge from the facade point at
//   u 5.70 to the point 3.40 inwards; valleys from (u 3.70, d 1.40) and (u 7.70, d 1.40) to that ridge end.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gaubeBerechnen, gaubeDachLinien, gaubeGrenzen, huellKante, GAUBE_ZWERCH_NEIGUNG_MAX_GRAD } from "@core/lib/bauteil/gauben.js";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { planGrafik } from "@designer/lib/vektorPlan";
import { grundrissDxfDaten, dxfDatei } from "@designer/lib/dxfPlaene";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const model = efhModellMitKniestock(1);
const dach = globalesDach(model, "sattel", 45, gs);
const Z = { _idx: 9, edge: 2, u_von_m: 3.7, u_bis_m: 7.7, typ: /** @type {"zwerch"} */ ("zwerch"), ruecksprung_m: 0, front_hoehe_m: 2.65, fenster: null };
const S = { _idx: 1, edge: 0, u_von_m: 2, u_bis_m: 4.3, neigung_grad: 20, ruecksprung_m: 1, front_hoehe_m: 3 };
const k = /** @type {NonNullable<ReturnType<typeof huellKante>>} */ (huellKante(model.footprint, 2));
/** plan point at u along edge 2, d inwards, m */
const P = (/** @type {number} */ u, /** @type {number} */ d) => ({ x: k.a.x + k.e.x * u - k.aussen.x * d, z: k.a.z + k.e.z * u - k.aussen.z * d });
const gleich = (/** @type {{x: number, z: number}} */ a, /** @type {{x: number, z: number}} */ b, /** @type {string} */ was) =>
  assert.ok(Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.z - b.z) < 1e-3, `${was}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

describe("108-13d gaubeDachLinien", () => {
  it("cross gable: ridge facade → d2 = 3.40, two valleys d1 = 1.40 → ridge end, pentagon outline", () => {
    const dl = gaubeDachLinien(gaubeBerechnen(Z, model, dach, gs));
    assert.equal(dl.first.length, 1);
    gleich(dl.first[0][0], P(5.7, 0), "ridge start");
    gleich(dl.first[0][1], P(5.7, 3.4), "ridge end");
    assert.equal(dl.kehlen.length, 2);
    gleich(dl.kehlen[0][0], P(3.7, 1.4), "valley 1 start");
    gleich(dl.kehlen[1][0], P(7.7, 1.4), "valley 2 start");
    for (const kl of dl.kehlen) gleich(kl[1], P(5.7, 3.4), "valley end = ridge end");
    assert.equal(dl.umriss.length, 5);
    gleich(dl.umriss[3], P(5.7, 3.4), "outline tip");
  });
  it("shed dormer: no ridge, no valley, outline = grundriss; refused dormer: all empty", () => {
    const e = gaubeBerechnen(S, model, dach, gs);
    const dl = gaubeDachLinien(e);
    assert.deepEqual(dl.first, []);
    assert.deepEqual(dl.kehlen, []);
    assert.deepEqual(dl.umriss, e.ok ? e.grundriss : null);
    assert.deepEqual(gaubeDachLinien(gaubeBerechnen({ ...S, edge: 1 }, model, dach, gs)), { umriss: [], first: [], kehlen: [] });
    assert.deepEqual(gaubeDachLinien(null), { umriss: [], first: [], kehlen: [] });
  });
  it("grundriss of the cross gable stays the quad up to d1 (124-12 reads it)", () => {
    const e = gaubeBerechnen(Z, model, dach, gs);
    assert.equal(e.ok, true);
    if (!e.ok) return;
    assert.equal(e.grundriss.length, 4);
    gleich(e.grundriss[2], P(7.7, 1.4), "d1 corner");
  });
});

describe("108-13d inspector values", () => {
  it("cross gable without its own pitch reports the main pitch 45°; shed reports its 20°", () => {
    const e = gaubeBerechnen(Z, model, dach, gs);
    assert.equal(e.ok && e.dach_neigung_grad, 45);
    const s = gaubeBerechnen(S, model, dach, gs);
    assert.equal(s.ok && s.dach_neigung_grad, 20);
  });
  it("gaubeGrenzen: a cross gable may be steeper than the main roof, a shed dormer not", () => {
    assert.equal(gaubeGrenzen(model, dach, Z, gs)?.neigung_max_grad, GAUBE_ZWERCH_NEIGUNG_MAX_GRAD);
    assert.equal(gaubeGrenzen(model, dach, S, gs)?.neigung_max_grad, 44);
  });
});

describe("108-13d attic sheet (PDF/DXF)", () => {
  const blatt = (/** @type {any[]} */ gauben) => planGrafik({ model, level: 1, dach, geschosse: gs, gauben });
  it("cross gable: dashed ridge on gaube_first, two dashed valleys on gaube_kehle, outline on gaube", () => {
    const g = blatt([Z]);
    const first = g.elemente.filter((e) => e.ebene === "gaube_first");
    const kehlen = g.elemente.filter((e) => e.ebene === "gaube_kehle");
    assert.equal(first.length, 1);
    assert.equal(kehlen.length, 2);
    assert.ok([...first, ...kehlen].every((e) => /** @type {any} */ (e).dash && /** @type {any} */ (e).offen));
    const umriss = g.elemente.find((e) => e.ebene === "gaube" && !(/** @type {any} */ (e).offen));
    assert.equal(/** @type {any} */ (umriss)?.pts.length, 5);
  });
  it("shed dormer: no ridge/valley elements (sheet as before)", () => {
    const g = blatt([S]);
    assert.equal(g.elemente.some((e) => e.ebene === "gaube_first" || e.ebene === "gaube_kehle"), false);
  });
  it("DXF: own layers A_GAUBE_FIRST and A_GAUBE_KEHLE, dashed", () => {
    const daten = grundrissDxfDaten(blatt([Z]), { massstab: 100 });
    const ebenen = new Set(daten.elemente.map((e) => /** @type {any} */ (e).ebene));
    assert.ok(ebenen.has("A_GAUBE_FIRST"));
    assert.ok(ebenen.has("A_GAUBE_KEHLE"));
    const text = dxfDatei(daten).text;
    assert.match(text, /A_GAUBE_FIRST/);
    assert.match(text, /A_GAUBE_KEHLE/);
  });
});
