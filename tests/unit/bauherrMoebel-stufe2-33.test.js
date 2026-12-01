// Work plan 3.3 (W-1118-22 stage 2): the client swaps furniture sizes through the bar at the piece, snaps to neighbouring
// furniture, and sees the furniture in 3D. Pure core (bauherrMoeblierung.js) plus the 3D body list; the real catalogue variants
// (moebel.js) are used for the projection so a change of the catalogue shows here. Placeholder rooms only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  moeblierungProjektion, variantenText, variantenLesen, varianteWaehlen, platzieren, kollisionenVon, aenderungenAus,
  vorschlagText, vorschlagLesen, vorschlagPruefen, vorschlagAnwenden, moebelBox,
} from "@core/lib/bauherrMoeblierung.js";
import { bereinigen } from "@core/lib/bauherrProjektion";
import { moebelById, variantenVon, varianteTauschen } from "@designer/lib/moebel";
import { quaderAusProjektion } from "@designer/lib/bauherrMoebel3d";

const RK = "guid:0123456789abcdefghijkl";
const UMRISS = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }];
const RAUM = { name: "Bad", level: 1, guid: "0123456789abcdefghijkl", points: UMRISS.map((p) => ({ x: p.x, z: p.y })) };
const MOEBLIERUNG = { [RK]: [{ id: "w1", typ: "waschtisch", x: 1, y: 0.3, rot: 0 }, { id: "x1", typ: "wc", x: 3, y: 2, rot: 0 }] };

const projektion = () => moeblierungProjektion({ raeume: [RAUM], moeblierung: MOEBLIERUNG, schluessel: () => RK,
  moebelVon: () => MOEBLIERUNG[RK], typ: moebelById, varianten: variantenVon, bodenHoehe: (r) => 2.75 * r.level, aenderbar: true });

test("projection: a piece of a family carries its sizes, a single type none; the room carries its floor height", () => {
  const p = projektion();
  assert.equal(p.raeume[0].hoehe, 2.75);
  const wt = p.moebel.find((m) => m.id === "w1");
  assert.ok(wt);
  assert.deepEqual(variantenLesen(wt.varianten).map((v) => v.typ), variantenVon("waschtisch").map((v) => v.id));
  const wc = p.moebel.find((m) => m.id === "x1");
  assert.equal(wc?.varianten, undefined, "a type without a family gets no size bar");
  // both new keys pass the client whitelist
  const z = { project_id: "p1", ...p };
  assert.deepEqual(bereinigen("BauherrMoeblierung", z), z);
});

test("variant text round trip; separators and bad sizes are dropped", () => {
  const t = variantenText([{ typ: "a", name: "A 60", b: 0.6, t: 0.5 }, { typ: "b|x", name: "B", b: 1, t: 1 }, { typ: "c", name: "C", b: 0, t: 1 }]);
  assert.equal(t, "a|A 60|0.6|0.5");
  assert.deepEqual(variantenLesen(t), [{ typ: "a", name: "A 60", b: 0.6, t: 0.5 }]);
  assert.deepEqual(variantenLesen("kaputt;|x|1|1;y|Y|-1|2"), []);
  assert.deepEqual(variantenLesen(42), []);
});

test("size swap keeps id and rotation, the back edge stays at the wall — same result as the office's varianteTauschen", () => {
  const p = projektion();
  for (const rot of [0, 90, 180, 270]) {
    const m = { ...p.moebel.find((q) => q.id === "w1"), x: 2.5, y: 2, rot };
    const neu = varianteWaehlen(m, "waschtisch_100", UMRISS);
    assert.equal(neu.typ, "waschtisch_100");
    assert.equal(neu.id, "w1");
    assert.equal(neu.rot, rot);
    const buero = /** @type {any} */ (varianteTauschen({ id: "w1", typ: "waschtisch", x: 2.5, y: 2, rot }, "waschtisch_100"));
    assert.ok(Math.abs(neu.x - buero.x) < 0.006 && Math.abs(neu.y - buero.y) < 0.006, `rot ${rot}: ${neu.x}/${neu.y} vs ${buero.x}/${buero.y}`);
  }
  // at the wall (rot 0: back = −y at y 0): the back edge stays on the wall
  const anWand = p.moebel.find((q) => q.id === "w1");
  const gross = varianteWaehlen(anWand, "doppelwaschtisch", UMRISS);
  assert.ok(Math.abs(moebelBox(gross).y0 - moebelBox(anWand).y0) < 0.006);
  // not offered, or would leave the room: unchanged
  assert.equal(varianteWaehlen(anWand, "sofa_3", UMRISS), anWand);
  const eng = [{ x: 0, y: 0 }, { x: 0.7, y: 0 }, { x: 0.7, y: 1 }, { x: 0, y: 1 }];
  const klein = { ...anWand, x: 0.35, y: 0.25 };
  assert.equal(varianteWaehlen(klein, "doppelwaschtisch", eng), klein);
});

test("dragging snaps flush to the side of a neighbour standing beside the piece, nearest target wins", () => {
  const n = { id: "n", raum: RK, typ: "t", name: "N", kategorie: "furn", b: 1, t: 0.6, x: 2, y: 2, rot: 0 }; // box x 1.5…2.5
  const m = { id: "m", raum: RK, typ: "t", name: "M", kategorie: "furn", b: 0.8, t: 0.6, x: 4, y: 2, rot: 0 };
  // wanted centre 3.0 → left side 2.6, 0.10 m from the neighbour's right side 2.5: pulled flush (centre 2.9)
  assert.equal(platzieren(m, 3.0, 2.0, UMRISS, { nachbarn: [n] }).x, 2.9);
  // without neighbours it stays on the grid
  assert.equal(platzieren(m, 3.0, 2.0, UMRISS).x, 3);
  // the neighbour is not beside the piece (other y band): no snap
  assert.equal(platzieren(m, 3.0, 3.5, UMRISS, { nachbarn: [n] }).x, 3);
  // flush below the neighbour (y): wanted 2.65 → top side 2.35 near the neighbour's bottom 2.3
  assert.equal(platzieren({ ...m, x: 2 }, 2.0, 2.7, UMRISS, { nachbarn: [n] }).y, 2.6);
  // walls still snap (stage 1)
  assert.equal(platzieren(m, 0.5, 2.0, UMRISS, { nachbarn: [n] }).x, 0.4);
});

test("collisions of a piece: others of its room it overlaps, touching is none", () => {
  const a = { id: "a", raum: RK, typ: "t", name: "A", kategorie: "furn", b: 1, t: 1, x: 1, y: 1, rot: 0 };
  const b = { ...a, id: "b", x: 1.5 };
  const c = { ...a, id: "c", x: 2 };
  const d = { ...a, id: "d", raum: "anders", x: 1 };
  assert.deepEqual(kollisionenVon(a, [a, b, c, d]).map((m) => m.id), ["b"]);
});

test("a size swap travels as a sixth element; the office takes it only for a released variant of that piece", () => {
  const p = projektion();
  const wt = p.moebel.find((m) => m.id === "w1");
  const jetzt = p.moebel.map((m) => (m.id === "w1" ? varianteWaehlen(m, "waschtisch_80", UMRISS) : m));
  const ae = aenderungenAus(p.moebel, jetzt);
  assert.equal(ae.length, 1);
  assert.equal(ae[0].length, 6);
  assert.equal(ae[0][5], "waschtisch_80");
  const gelesen = vorschlagLesen(vorschlagText(ae));
  assert.deepEqual(gelesen, ae);
  const pr = vorschlagPruefen(p, gelesen);
  assert.equal(pr.ok, true);
  assert.equal(pr.moebel.find((m) => m.id === "w1")?.b, moebelById("waschtisch_80").b);
  // stage-1 proposals (five elements) still read and pass
  assert.equal(vorschlagPruefen(p, vorschlagLesen(JSON.stringify([[RK, "w1", 2, 2, 0]]))).ok, true);
  // a type the office did not offer for this piece: refused
  const fremd = vorschlagPruefen(p, [[RK, "w1", 2, 2, 0, "doppelbett"]]);
  assert.equal(fremd.ok, false);
  assert.equal(fremd.abgelehnt[0].grund, "Diese Größe hat das Büro für dieses Möbel nicht angeboten.");
  // no variants released (database without migration 0019 strips them): the swap is refused, the move alone would pass
  const ohne = { ...p, moebel: p.moebel.map(({ varianten: _v, ...m }) => m) };
  assert.equal(vorschlagPruefen(ohne, gelesen).ok, false);
  // malformed sixth element: no proposal
  assert.equal(vorschlagLesen(JSON.stringify([[RK, "w1", 1, 1, 0, 5]])), null);
  assert.equal(vorschlagLesen(JSON.stringify([[RK, "w1", 1, 1, 0, "x".repeat(81)]])), null);
  // take-over writes the type, keeps the rest of the item
  const r = vorschlagAnwenden(MOEBLIERUNG, pr.gueltig);
  assert.deepEqual(r.moeblierung[RK][0], { id: "w1", typ: "waschtisch_80", x: ae[0][2], y: ae[0][3], rot: 0 });
  assert.equal(MOEBLIERUNG[RK][0].typ, "waschtisch", "input never mutated");
  assert.ok(wt);
});

test("3D bodies of projection furniture stand on the storey floor inside their plan box", () => {
  const p = projektion();
  const m = p.moebel.find((q) => q.id === "w1");
  const q = quaderAusProjektion([m], 2.75);
  assert.ok(q.length > 0);
  const k = moebelBox(m);
  for (const b of q) {
    assert.ok(b.y0 >= 2.75 - 1e-9, "never below the floor");
    assert.ok(b.x0 >= k.x0 - 1e-6 && b.x1 <= k.x1 + 1e-6 && b.z0 >= k.y0 - 1e-6 && b.z1 <= k.y1 + 1e-6, "inside the plan box");
  }
});
