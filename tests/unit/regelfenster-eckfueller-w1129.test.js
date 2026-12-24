// User finding 29.11.2026 on a real single-family house (neutral test house here, fixtures/efh-108.js):
//  - 108-04 (part): the model field `autoFenster` switches the rule windows of the hull off (house or edge) — rule, load, save;
//  - the corner filler of drawn attic walls is cut at the global roof (giebel.js eckfuellerAmDach) instead of piercing it.
//
// In: nothing. Out: assertions only.

import { test } from "node:test";
import assert from "node:assert/strict";
import { autoEnvOpenings, regelfensterAn } from "@designer/lib/autoOpenings";
import { studioWerteAusDatensatz, studioPatch } from "@designer/lib/studioLaden.js";
import { eckfueller } from "@core/lib/bauteil/referenz.js";
import { eckfuellerAmDach, ECKFUELLER_MIN_HOEHE_M } from "@core/lib/bauteil/giebel.js";
import { globalesDach } from "@core/lib/bauteil/dachGeometrie.js";
import { efhModellMitKniestock, efhGeschosseMitKniestock } from "./fixtures/efh-108.js";

const gs = efhGeschosseMitKniestock(1);
const m = efhModellMitKniestock(1);
const fenster = (/** @type {any[]} */ l) => l.filter((o) => o.kind === "window");

test("regelfensterAn: no field = on; house off; edge off; edge on although the house is off", () => {
  const w = { level: 0, edge: 2 };
  assert.equal(regelfensterAn(null, w), true);
  assert.equal(regelfensterAn({}, w), true);
  assert.equal(regelfensterAn({ aus: true }, w), false);
  assert.equal(regelfensterAn({ aus: false }, w), true);
  assert.equal(regelfensterAn({ kanten: { "0:2": false } }, w), false);
  assert.equal(regelfensterAn({ kanten: { "0:2": false } }, { level: 0, edge: 1 }), true);
  assert.equal(regelfensterAn({ aus: true, kanten: { "0:2": true } }, w), true);
});

test("autoEnvOpenings: `aus` removes every rule window and keeps the entrance door; one edge off removes only its windows", () => {
  const alle = autoEnvOpenings(m.walls, {}, []);
  assert.ok(fenster(alle).length > 0, "the test house has rule windows");
  const aus = autoEnvOpenings(m.walls, { autoFenster: { aus: true } }, []);
  assert.equal(fenster(aus).length, 0);
  assert.equal(aus.filter((o) => o.kind === "door").length, alle.filter((o) => o.kind === "door").length, "the entrance is not a rule window");
  const kante = autoEnvOpenings(m.walls, { autoFenster: { kanten: { "0:0": false } } }, []);
  assert.equal(fenster(kante).filter((o) => o.level === 0 && o.edge === 0).length, 0);
  assert.equal(fenster(kante).length, fenster(alle).length - fenster(alle).filter((o) => o.level === 0 && o.edge === 0).length);
  assert.deepEqual(autoEnvOpenings(m.walls, { autoFenster: null }, []), alle, "without the field the rule of before");
});

test("load and save: null without the field, the object with it; written only once set (additive)", () => {
  assert.equal(studioWerteAusDatensatz({}).autoFenster, null);
  assert.deepEqual(studioWerteAusDatensatz({ autoFenster: { aus: true } }).autoFenster, { aus: true });
  const hatte = { verschneidung: false, dachIfc: false, treppen: false, gauben: false, notizen: false };
  const werte = studioWerteAusDatensatz({});
  assert.ok(!("autoFenster" in studioPatch(werte, "p", hatte).patch), "a record that never had the switch stays without the field");
  assert.deepEqual(studioPatch({ ...werte, autoFenster: { aus: false } }, "p", hatte).patch.autoFenster, { aus: false });
});

test("corner filler of the attic: cut at the roof near the eaves, unchanged near the ridge and on other storeys", () => {
  const dach = globalesDach(m, "sattel", 45, gs);
  assert.equal(dach.ok, true);
  const waende = [
    // storey-high partition ending at a low, thick knee-side wall close to the north eaves (z = -5.1); Musterhaus 06.12.2026: the low wall's
    // line end meets the partition's line (a joint), not its face — a butt against the face makes no filler since (eckfueller-stoss-musterhaus)
    { _idx: 1, level: 1, a: { x: -1.35, z: -4.7 }, b: { x: -1.35, z: 0.2 }, thickness: 0.115, oberkante_bezug: "geschoss" },
    { _idx: 2, level: 1, a: { x: -1.35, z: -4.5 }, b: { x: -5.25, z: -4.5 }, thickness: 0.4, height: 0.7 },
    // a corner close to the ridge (z = 0)
    { _idx: 3, level: 1, a: { x: 2, z: 0.2 }, b: { x: 2, z: 3 }, thickness: 0.115, oberkante_bezug: "geschoss" },
    { _idx: 4, level: 1, a: { x: 2, z: 0.2 }, b: { x: 4, z: 0.2 }, thickness: 0.115, oberkante_bezug: "geschoss" },
    // the same low corner on the ground floor: not under the roof
    { _idx: 5, level: 0, a: { x: -1.35, z: -4.7 }, b: { x: -1.35, z: 0.2 }, thickness: 0.115, oberkante_bezug: "geschoss" },
    { _idx: 6, level: 0, a: { x: -1.35, z: -4.5 }, b: { x: -5.25, z: -4.5 }, thickness: 0.4, height: 0.7 },
  ];
  const roh = eckfueller(waende, undefined, gs);
  assert.equal(roh.length, 3);
  const cut = eckfuellerAmDach(roh, dach, 1);
  const bei = (/** @type {any[]} */ l, /** @type {number} */ level, /** @type {number} */ z) => l.find((f) => f.level === level && Math.abs(f.z - z) < 0.5);
  const vorher = bei(roh, 1, -4.6), nachher = bei(cut, 1, -4.6);
  assert.ok(vorher.hoehe_m > 2.5 && vorher.dicke_m === 0.4, "before: thickest wall, tallest wall");
  // roof underside at 45°: knee wall 1.00 m at the eaves line, rising 1 m per metre; the filler spans about z = -4.8 … -4.4
  assert.ok(nachher.hoehe_m < 1.9 && nachher.hoehe_m > 0.9, `cut under the roof: ${nachher.hoehe_m}`);
  assert.equal(nachher.x, vorher.x); assert.equal(nachher.dicke_m, vorher.dicke_m); assert.equal(nachher.unterkante_m, vorher.unterkante_m);
  assert.equal(bei(cut, 1, 0.2).hoehe_m, bei(roh, 1, 0.2).hoehe_m, "near the ridge the storey-high filler fits");
  assert.equal(bei(cut, 0, -4.6).hoehe_m, bei(roh, 0, -4.6).hoehe_m, "ground floor untouched");
  assert.equal(eckfuellerAmDach(roh, globalesDach(m, "flach", 0, gs), 1), roh, "flat roof: same array");
  assert.equal(eckfuellerAmDach(roh, dach, 0).length, 3);
  assert.ok(ECKFUELLER_MIN_HOEHE_M > 0);
});
