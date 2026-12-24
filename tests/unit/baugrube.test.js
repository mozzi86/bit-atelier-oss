// Unit tests for the building pit (Baugrube): checked against the results of the raster computation the code was ported from
// (5 cm grid, Python/NumPy; the same method, so agreement proves the port, not the method). Case: house
// with basement on a slope — 11,40 (x) × 10,20 (z), OKFF basement −2,85, existing ground −1,30 west / −0,62 east (6 %), working space 1,20, topsoil 0,45,
// rock from 2,0 m. Python, variant 60°: pit 522,9 m³, topsoil incl. 1-m strip 140,1, soil 330,3, rock 81,4, footings 10,7,
// excavation solid 562,6; variant 45°: pit 603,3, excavation 646,3. Tolerance 2 % (cell 0,10 here against 0,05 there).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rasterAusPunkten } from "@core/lib/massing/gelaendeEcken.js";
import { gelaendeEbenen as ebenenFuerTest } from "@core/lib/massing/gelaendeEbenen.js";
import { elevationOf as koteFuerTest } from "@core/lib/bauteil/hoehen.js";
import {
  baugrubeBerechnen, baugrubeParameter, baugrubeHoehen, baugrubeFundamente, baugrubeSchnitt, umrissBox, BAUGRUBE_STANDARD, baugrubeAusModell,
  terrassenAusModell, terrassenKanten,
} from "@core/lib/massing/baugrube.js";

const UMRISS = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const bestand = /** @type {any} */ (rasterAusPunkten([
  { x: 5.7, z: -5.1, bestand_m: -0.62 }, { x: 5.7, z: 5.1, bestand_m: -0.62 },
  { x: -5.7, z: -5.1, bestand_m: -1.30 }, { x: -5.7, z: 5.1, bestand_m: -1.30 },
].map((p) => ({ x: p.x, z: p.z, h: p.bestand_m })), UMRISS));
const nahe = (/** @type {number} */ ist, /** @type {number} */ soll, tol = 0.02) =>
  assert.ok(Math.abs(ist - soll) <= tol * soll, `${ist} statt ${soll} (± ${tol * 100} %)`);

describe("Baugrube: parameters and levels", () => {
  it("defaults fill missing or invalid values", () => {
    const p = baugrubeParameter({ boeschung_grad: 45, arbeitsraum_m: "x", auflockerung: 0.5, verfuellung: "irgendwas" });
    assert.equal(p.boeschung_grad, 45);
    assert.equal(p.arbeitsraum_m, BAUGRUBE_STANDARD.arbeitsraum_m);
    assert.equal(p.auflockerung, BAUGRUBE_STANDARD.auflockerung);
    assert.equal(p.verfuellung, "kies");
  });
  it("slab underside −3,25 and formation level −3,40 below OKFF −2,85", () => {
    assert.deepEqual(baugrubeHoehen(-2.85, baugrubeParameter(null)), { ukPlatte_m: -3.25, sohle_m: -3.4 });
  });
  it("footings: strip 41,6 m, 9 pads, 10,7 m³ trench below the formation level, 16,5 m³ concrete", () => {
    const f = baugrubeFundamente(/** @type {any} */ (umrissBox(UMRISS)), baugrubeParameter(null));
    assert.equal(f.streifen_m, 41.6);
    assert.equal(f.pads.length, 9);
    nahe(f.aushub_m3, 10.7, 0.01);
    nahe(f.beton_m3, 16.5, 0.01);
  });
});

describe("Baugrube: house on a slope against the raster computation it was ported from", () => {
  it("variant 60°", () => {
    const b = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: { boeschung_grad: 60 } }));
    assert.ok(b);
    nahe(b.volumen.grube, 522.9);
    nahe(b.volumen.mutterboden, 140.1);
    nahe(b.volumen.fels, 81.4, 0.03);
    nahe(b.volumen.boden, 330.3 + 10.7);
    nahe(b.volumen.aushub, 562.6);
    nahe(b.volumen.aushub_lose, 562.6 * 1.2);
    nahe(b.volumen.mutterboden_lose, 140.1 * 1.2);
    assert.ok(b.hinweise.includes("hang"));
    assert.ok(Math.abs(b.tiefe_max_m - 2.85) < 0.1);
  });
  it("variant 45° gives the larger pit", () => {
    const b = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: { boeschung_grad: 45 } }));
    nahe(b.volumen.grube, 603.3);
    nahe(b.volumen.aushub, 646.3);
  });
  it("own soil as backfill lowers the haulage; gravel backfill carts away everything but the topsoil", () => {
    const kies = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: {} }));
    const eigen = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: { verfuellung: "eigen" } }));
    nahe(kies.volumen.abfuhr_lose, (kies.volumen.boden + kies.volumen.fels) * 1.2, 0.01);
    assert.ok(eigen.volumen.abfuhr_lose < kies.volumen.abfuhr_lose);
    assert.equal(eigen.volumen.kies, 0);
    assert.ok(eigen.hinweise.includes("eigen_bindig"));
  });
  it("the slope top line lies outside the pit floor and is further out uphill (east, +x)", () => {
    const b = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: {} }));
    const xs = b.oberkante.map((/** @type {any} */ p) => p.x);
    assert.ok(Math.max(...xs) - b.sohle.x1 > b.sohle.x0 - Math.min(...xs), "uphill side opens wider");
    for (const p of b.oberkante) assert.ok(p.x <= b.sohle.x0 + 1e-6 || p.x >= b.sohle.x1 - 1e-6 || p.z <= b.sohle.z0 + 1e-6 || p.z >= b.sohle.z1 - 1e-6);
  });
  it("section: the pit surface never lies above the ground and reaches the formation level inside", () => {
    const b = /** @type {any} */ (baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand, parameter: {} }));
    const s = baugrubeSchnitt(bestand, b, "x", 0);
    assert.ok(s.every((q) => q.grube <= q.gok + 1e-9));
    assert.ok(s.some((q) => q.grube === -3.4));
  });
  it("without footprint or existing ground there is nothing to compute", () => {
    assert.equal(baugrubeBerechnen({ umriss: [], okffKeller_m: -2.85, bestand }), null);
    assert.equal(baugrubeBerechnen({ umriss: UMRISS, okffKeller_m: -2.85, bestand: null }), null);
  });
});

// --- baugrubeAusModell: the one way from a stored model to the pit (tab "Baugrube", "Gelände 3D", MCP baugrube_berechnen) ---

describe("baugrubeAusModell — model → pit, shared by tab, terrain study and MCP", () => {
  const umriss = [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }];
  const geschosse = [{ level: -1, hoehe_m: 2.6 }, { level: 0, hoehe_m: 2.8 }];
  const gelaende = { v: 1, punkte: umriss.map((q, i) => ({ ...q, bestand_m: i < 2 ? -0.3 : -0.9 })) };
  const modell = { id: "m1", footprintM: umriss, untergeschosse: 1, geschosse, gelaende_layer: gelaende, baugrube_layer: { boeschung_grad: 45 } };

  it("the reasons: no model, no footprint, no basement, no existing ground", () => {
    assert.equal(baugrubeAusModell({ modell: null }).grund, "kein_modell");
    assert.equal(baugrubeAusModell({ modell: { ...modell, footprintM: [] } }).grund, "kein_umriss");
    assert.equal(baugrubeAusModell({ modell: { ...modell, untergeschosse: 0 } }).grund, "kein_keller");
    const ohne = baugrubeAusModell({ modell: { ...modell, gelaende_layer: null } });
    assert.equal(ohne.grund, "kein_gelaende");
    assert.equal(ohne.ergebnis, null);
    assert.equal(ohne.okffKeller_m, -2.6);
  });

  it("same numbers as baugrubeBerechnen on the same inputs; the stored baugrube_layer is the default, parameter overrides it", () => {
    const aus = baugrubeAusModell({ modell });
    assert.equal(aus.grund, null);
    assert.equal(aus.ebenen?.quelleBestand, "ecken");
    const e = ebenenFuerTest({ massing: null, umriss, lageSite: { x: 0, y: 0 }, punkte: gelaende });
    const direkt = baugrubeBerechnen({ umriss, okffKeller_m: koteFuerTest(-1, geschosse), bestand: e.bestand, neu: e.neu, parameter: { boeschung_grad: 45 } });
    assert.deepEqual(aus.ergebnis?.volumen, direkt?.volumen);
    assert.equal(aus.ergebnis?.parameter.boeschung_grad, 45);
    const steil = baugrubeAusModell({ modell, parameter: { boeschung_grad: 60 } });
    assert.equal(steil.ergebnis?.parameter.boeschung_grad, 60);
    assert.ok(Number(steil.ergebnis?.volumen.grube) < Number(aus.ergebnis?.volumen.grube), "steeper slope, less excavation");
  });
});

// --- terrace on driven piles, house on a slope with an L-shaped terrace: areas of the exposé surroundings, free outer edges, piles ---
describe("terrace strip footing on driven piles", () => {
  const haus = { x0: -5.7, x1: 5.7, z0: -5.1, z1: 5.1 };
  // L-shaped terrace: east terrace beside the house and south terrace in front of it, 3 m deep, top −0,17
  const flaechen = [
    { art: "terrasse", x0: 5.7, x1: 8.7, z0: -0.3, z1: 8.1, oberkante_m: -0.17 },
    { art: "terrasse", x0: -2, x1: 5.7, z0: 5.1, z1: 8.1, oberkante_m: -0.17 },
    { art: "kies", x0: -5.7, x1: 6.05, z0: -5.45, z1: -5.1 },
  ];

  it("terrace areas come from expose_layer.umfeld.flaechen of kind terrasse only", () => {
    const t = terrassenAusModell({ expose_layer: { umfeld: { flaechen } } });
    assert.equal(t.length, 2);
    assert.equal(t[0].ok_m, -0.17);
    assert.deepEqual(terrassenAusModell({}), []);
  });

  it("free outer edges of the union: not against the house, not between the two areas, collinear pieces joined", () => {
    const l = terrassenKanten(terrassenAusModell({ expose_layer: { umfeld: { flaechen } } }), haus);
    const laengen = l.map((q) => Math.round(Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) * 100) / 100).sort((a, b) => a - b);
    assert.deepEqual(laengen, [3, 3, 8.4, 10.7], "south edge −2…8,7 joined across both areas; the house side and the shared edge carry none");
  });

  it("piles ≤ spacing apart; over the pit through the backfill to the pit surface + embedment, outside the pit only the embedment", () => {
    const modell = { footprintM: [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }], untergeschosse: 1,
      geschosse: [{ level: -1, hoehe_m: 2.85 }, { level: 0, hoehe_m: 2.9 }],
      gelaende_layer: { v: 1, punkte: [{ x: -5.7, z: -5.1, bestand_m: -1.3 }, { x: 5.7, z: -5.1, bestand_m: -0.62 }, { x: 5.7, z: 5.1, bestand_m: -0.62 }, { x: -5.7, z: 5.1, bestand_m: -1.3 }] },
      expose_layer: { umfeld: { flaechen } } };
    const t = baugrubeAusModell({ modell }).terrasse;
    assert.ok(t);
    assert.equal(t.streifen_m, 25.1);
    // 3 m → 2 spans, 8,4 m → 5, 3 m → 2, 10,7 m → 6: 2+5+2+6 = 15 spans, 4 lines with 19 points, 3 corners shared
    assert.equal(t.anzahl, 16);
    const ueber = t.pfaehle.filter((q) => q.ueber_baugrube);
    assert.ok(ueber.length >= 2);
    const amHaus = t.pfaehle.find((q) => q.x === 5.7 && q.z === -0.3);
    // at the house wall the pile stands on the pit floor: UK strip (−0,17 − 0,80) − sohle (−3,40) + 1,50 embedment
    assert.equal(amHaus?.laenge_m, Math.round((-0.97 + 3.4 + 1.5) * 100) / 100);
    assert.ok(t.pfaehle.filter((q) => !q.ueber_baugrube).every((q) => q.laenge_m >= 1.5));
    const enger = baugrubeAusModell({ modell, parameter: { terr_pfahl_abstand_m: 1 } }).terrasse;
    assert.ok(Number(enger?.anzahl) > t.anzahl);
    assert.equal(baugrubeAusModell({ modell: { ...modell, expose_layer: null } }).terrasse, null);
  });
});
