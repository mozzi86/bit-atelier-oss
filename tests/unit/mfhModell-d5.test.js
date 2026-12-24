// Plan 2030 D5: massing body → multi-family proposal and furnished variants per flat. Invented footprint.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mfhMitMoebel, mfhVorschlag, programmStand, moebelVarianten, moeblierungMitVarianten, treppeImKern, zonenNachUebernahme } from "@designer/lib/mfhModell";
import { zoneKey } from "@designer/lib/moebel";
import { treppeUBerechnen } from "@core/lib/bauteil/treppeU.js";
import { createBuildingModel } from "@core/lib/buildingModel";
import { punktImPolygon } from "@core/lib/formGeometrie";

const programm = { footprintM: [{ x: -12, z: -7 }, { x: 12, z: -7 }, { x: 12, z: 7 }, { x: -12, z: 7 }], storeys: 3, storeyHeight: 3, geschosse: null };

describe("mfhVorschlag", () => {
  it("lays out flats, rule windows, roof and one stair per storey below the top", () => {
    const v = mfhVorschlag({ programm, satz: null, dachform: "sattel", dachneigung: 35 });
    assert.equal(v.ok, true);
    assert.ok(v.kennzahlen.wohnungen >= 3);
    assert.ok(v.kennzahlen.fenster > 0);
    assert.equal(v.kennzahlen.treppen, 2);
    assert.deepEqual(v.patch.customStairs[0].start, v.patch.customStairs[1].start);
    assert.equal(v.patch.werkstatt_layer.typ, "mfh");
    assert.equal(v.patch.werkstatt_layer.angewendet, true);
    assert.equal(v.patch.autoFenster.aus, true);
    assert.equal(v.patch.dachform, "sattel");
    const idx = [...v.patch.envOpenings, ...v.patch.customStairs].map((e) => e._idx);
    assert.equal(new Set(idx).size, idx.length);
  });

  it("keeps openings and stairs the person placed", () => {
    const satz = { envOpenings: [{ level: 0, edge: 0, kind: "window", u: 3, width: 1, height: 1, sill: 1, _idx: 4 }], customStairs: [{ level: 0, _idx: 9, start: { x: -0.7, z: -4 } }] };
    const v = mfhVorschlag({ programm, satz });
    assert.deepEqual(v.patch.envOpenings[0], satz.envOpenings[0]);
    assert.equal(v.patch.customStairs.filter((t) => t.level === 0).length, 1);
    assert.ok(Math.min(...v.patch.envOpenings.slice(1).map((o) => o._idx)) > 9);
  });

  it("says so without a footprint", () => {
    assert.equal(mfhVorschlag({ programm: { footprintM: null }, satz: null }).ok, false);
  });
});

describe("treppeImKern", () => {
  it("keeps the whole stair inside a rotated core and refuses a small one", () => {
    const d = (x, z) => ({ x: x * 0.8 - z * 0.6, z: x * 0.6 + z * 0.8 });
    const kern = { level: 0, points: [d(0, 0), d(2.5, 0), d(2.5, 5), d(0, 5)] };
    const t = treppeImKern(kern, 3, 1);
    assert.ok(t);
    for (const p of treppeUBerechnen(t, 3).umriss) assert.equal(punktImPolygon(kern.points, p.x, p.z), true);
    assert.equal(treppeImKern({ level: 0, points: [d(0, 0), d(2, 0), d(2, 3), d(0, 3)] }, 3, 1), null);
  });
});

describe("rooms of the building programme after the takeover", () => {
  it("the flats appear, old workshop rooms go, hand-drawn rooms and the cellar stay", () => {
    const v = mfhVorschlag({ programm, satz: null });
    const hand = { name: "Lager", level: 0, points: [] }, keller = { name: "Keller 1 ·WT", level: -1, keller: true, points: [] };
    const alt = { name: "Wohnen (WE 0-9) ·WT", level: 0, points: [] };
    assert.deepEqual(zonenNachUebernahme([hand, alt, keller], v.zonen), [hand, keller, ...v.zonen]);
    assert.ok(v.zonen.length > 0);
    assert.deepEqual(zonenNachUebernahme(null, v.zonen), v.zonen);
  });
});

describe("second run after the body changed", () => {
  const ohne = (liste) => liste.map(({ _idx, ...r }) => r);
  const erster = mfhVorschlag({ programm, satz: null }).patch;
  const schmal = { ...programm, footprintM: programm.footprintM.map((p) => ({ x: p.x * (16 / 24), z: p.z })) };

  it("replaces its own windows and stairs: same result as a fresh run", () => {
    for (const p of [schmal, { ...programm, storeys: 2 }, { ...programm, storeys: 1 }]) {
      const zweiter = mfhVorschlag({ programm: p, satz: erster }), frisch = mfhVorschlag({ programm: p, satz: null });
      assert.deepEqual(ohne(zweiter.patch.envOpenings), ohne(frisch.patch.envOpenings));
      assert.deepEqual(ohne(zweiter.patch.customStairs), ohne(frisch.patch.customStairs || [])); // written also when stairs only go
      assert.ok(zweiter.hinweise.some((h) => h.includes("früheren Vorschlag")));
      const idx = [...zweiter.patch.envOpenings, ...zweiter.patch.customStairs].map((e) => e._idx);
      assert.equal(new Set(idx).size, idx.length);
    }
  });

  it("without a change every element keeps its number and nothing counts as new", () => {
    const mitGuid = { ...erster, customStairs: erster.customStairs.map((t, i) => ({ ...t, guid: `g${i}` })) }; // the studio adds GUIDs
    const v = mfhVorschlag({ programm, satz: mitGuid });
    assert.deepEqual(v.patch.envOpenings, erster.envOpenings);
    assert.deepEqual(v.patch.customStairs, mitGuid.customStairs);
    assert.equal(v.kennzahlen.fenster + v.kennzahlen.treppen, 0);
  });

  it("a window changed or copied by hand belongs to the person", () => {
    const [a, ...rest] = erster.envOpenings;
    const breiter = { ...a, width: a.width + 0.2 }, kopie = { ...a, u: a.u + 0.01, _idx: 900 };
    const v = mfhVorschlag({ programm, satz: { ...erster, envOpenings: [breiter, ...rest, kopie] } });
    assert.deepEqual(v.patch.envOpenings.slice(0, 2), [breiter, kopie]);
  });

  it("names unmarked leftovers of an older version instead of deleting them", () => {
    const alt = { envOpenings: erster.envOpenings.map(({ mfh_stand, ...o }) => o), customStairs: [{ level: 0, art: "podest_u", start: { x: -1.708, z: 0.75 }, richtung_grad: 0, breite_m: 1.2, auge_m: 0.3, wende: "links", _idx: 800 }] };
    const v = mfhVorschlag({ programm: schmal, satz: alt });
    assert.ok(v.patch.envOpenings.length >= alt.envOpenings.length);
    assert.ok(v.hinweise.some((h) => h.startsWith("Vorhandene Fenster")));
    const s = mfhVorschlag({ programm: { ...programm, storeys: 4 }, satz: { werkstatt_layer: { typ: "spaenner" }, customStairs: alt.customStairs } });
    assert.ok(s.hinweise.some((h) => h.startsWith("Eine vorhandene Treppe")));
    assert.ok(!mfhVorschlag({ programm, satz: null }).hinweise.some((h) => /Vorhandene Fenster|vorhandene Treppe|früheren Vorschlag/.test(h)));
  });
});

describe("stair beside the lift (Spänner)", () => {
  // every stair corner and a grid of points inside the stair must lie in the stair room of its storey and in no lift
  const punkteIn = (umriss) => {
    const xs = umriss.map((p) => p.x), zs = umriss.map((p) => p.z), out = [];
    for (let x = Math.min(...xs) + 0.03; x < Math.max(...xs); x += 0.1) for (let z = Math.min(...zs) + 0.03; z < Math.max(...zs); z += 0.1) if (punktImPolygon(umriss, x, z)) out.push({ x, z });
    return out;
  };
  for (const storeys of [4, 6]) {
    it(`${storeys} storeys: the stair stays in the L-shaped stair room`, () => {
      const v = mfhVorschlag({ programm: { ...programm, storeys }, satz: { werkstatt_layer: { typ: "spaenner" } } });
      const kern = v.zonen.find((z) => z.raumart === "treppenraum" && z.level === storeys - 1);
      assert.ok(kern.points.length > 4); // the lift takes a corner
      assert.equal(v.patch.customStairs.length, storeys - 1);
      for (const t of v.patch.customStairs) {
        const punkte = punkteIn(treppeUBerechnen(t, 3).umriss);
        assert.ok(punkte.length > 300);
        assert.equal(punkte.filter((p) => !punktImPolygon(kern.points, p.x, p.z)).length, 0);
      }
    });
  }
  it("refuses an L-shaped core whose legs are both too narrow", () => {
    const L = [{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 2 }, { x: 2, z: 2 }, { x: 2, z: 6 }, { x: 0, z: 6 }];
    assert.equal(treppeImKern({ level: 0, points: L }, 3, 1), null);
  });
});

describe("furnished variants", () => {
  it("furnishes every flat in three variants and never touches hand-placed furniture", () => {
    const v = mfhVorschlag({ programm, satz: null });
    const plan = { walls: createBuildingModel(programm).walls, envOpenings: v.patch.envOpenings, autoFenster: v.patch.autoFenster };
    const varianten = (moeblierung) => moebelVarianten({ zonen: v.zonen, wohnungen: v.wohnungen, layer: v.layer, moeblierung, plan });
    const liste = varianten({});
    assert.equal(liste.length, v.wohnungen.length);
    assert.ok(liste[0].varianten.standard.moebel > 0);
    const voll = moeblierungMitVarianten({}, liste, {});
    const key = Object.keys(voll)[0];
    const mitHand = { [key]: [{ id: "h1", typ: "sofa_3", x: 0, y: 0, rot: 0 }] };
    assert.deepEqual(moeblierungMitVarianten(mitHand, varianten(mitHand), {})[key], mitHand[key]);
  });
  it("a changed body outdates the proposal, and the furniture of the takeover belongs to the written rooms", () => {
    const schmal = { ...programm, footprintM: programm.footprintM.map((p) => ({ x: p.x * (16 / 24), z: p.z })) };
    const vorher = mfhMitMoebel({ programm, satz: null, moeblierung: {} }), r = mfhMitMoebel({ programm: schmal, satz: vorher.patch, moeblierung: {} });
    assert.notEqual(vorher.stand, programmStand(schmal));
    assert.notEqual(vorher.stand, programmStand({ ...programm, storeys: 2 }));
    assert.equal(r.stand, programmStand({ ...schmal, zones: r.zonen })); // writing the rooms does not outdate it
    const raeume = new Set(r.zonen.map((z) => zoneKey(z)));
    const moebel = Object.keys(moeblierungMitVarianten({}, r.moebel, {}));
    assert.ok(moebel.length > 0);
    assert.deepEqual(moebel.filter((k) => !raeume.has(k)), []);
    assert.equal(mfhMitMoebel({ programm: {}, satz: null }).ok, false);
  });
});
