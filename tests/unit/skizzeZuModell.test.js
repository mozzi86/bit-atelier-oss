// Plan 2030 A6 — sketch photo → model proposal: checks of the untrusted answer and the takeover patch.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { naechsteNummer, skizzePatch, skizzePrompt, skizzeZuModell } from "@designer/lib/skizzeZuModell.js";
import { createBuildingModel } from "@core/lib/buildingModel.js";
import { wandGeometrie } from "@core/lib/bauteil/referenz.js";

const W = (/** @type {string} */ id, /** @type {number[]} */ k, art = "aussen", mehr = {}) => ({ id, x1: k[0], y1: k[1], x2: k[2], y2: k[3], art, mass_sicher: true, ...mehr });
// 10 × 8 m, drawn by hand: corners up to 15 cm apart, one wall slightly tilted, one drawn backwards
const haus = () => ({
  waende: [W("n", [0, 0, 10, 0.1]), W("o", [10.1, 0, 10, 8]), W("s", [0, 8, 10, 8.05]), W("w", [0, 8.1, 0.05, 0.05]),
    W("i", [4, 0.5, 4, 7.6], "innen", { mass_sicher: false })],
  oeffnungen: [{ wand: "s", abstand_m: 2, breite_m: 1.5, art: "fenster" }, { wand: "i", abstand_m: 3, breite_m: null, art: "tuer" }, { wand: "weg", abstand_m: 1, art: "tuer" }],
  raeume: [{ name: "Wohnen", punkte: [{ x: 4, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 4, y: 8 }] }],
  fragen: ["Wie breit ist die Innentür?", 7],
});

describe("skizzeZuModell", () => {
  it("closes and straightens the outline, makes it the hull and centres it", () => {
    const r = skizzeZuModell(haus());
    assert.ok(r.ok);
    const fp = r.vorschlag.footprintM;
    assert.equal(fp?.length, 4);
    for (let i = 0; i < 4; i++) { const p = fp[i], q = fp[(i + 1) % 4]; assert.ok(p.x === q.x || p.z === q.z, `edge ${i} axis-parallel`); }
    assert.ok(fp.reduce((s, p, i) => { const q = fp[(i + 1) % 4]; return s + p.x * q.z - q.x * p.z; }, 0) > 0, "positive winding");
    assert.equal(r.vorschlag.modell.customWalls.length, 1, "only the inner wall is drawn");
    assert.deepEqual(r.vorschlag.unsicher, [r.vorschlag.modell.customWalls[0]._idx]);
    assert.deepEqual(r.fragen, ["Wie breit ist die Innentür?"]);
    assert.ok(r.hinweise.some((h) => h.werte?.n === 1 && h.werte?.m === 5));
  });
  it("hangs a hull opening at the right place of the outline edge", () => {
    const r = skizzeZuModell(haus());
    assert.ok(r.ok);
    const o = r.vorschlag.modell.envOpenings[0];
    const m = createBuildingModel({ footprintM: r.vorschlag.footprintM, storeys: 1 });
    const w = m.walls.find((x) => x.edge === o.edge && x.level === 0);
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z), x = w.a.x + ((w.b.x - w.a.x) * o.u) / len;
    assert.ok(w.a.z > 0 && w.b.z > 0, "south wall");
    assert.ok(Math.abs(x - (2 - 5)) < 0.15, `window centre 2 m from the west corner, is ${x}`);
    assert.equal(o.width, 1.5);
    assert.equal(r.vorschlag.modell.customWindows[0].kind, "door");
  });
  it("an open ring stays drawn walls, an existing hull is never replaced", () => {
    const offen = haus(); offen.waende.splice(1, 1);
    const r = skizzeZuModell(offen);
    assert.ok(r.ok && r.vorschlag.footprintM === null && r.vorschlag.modell.customWalls.length === 4);
    const da = skizzeZuModell(haus(), { huelle: false });
    assert.ok(da.ok && da.vorschlag.footprintM === null && da.vorschlag.modell.customWalls.length === 5);
  });
  it("outer walls drawn as single walls keep the measured outer size, whatever direction they run (finding A-7)", () => {
    const ring = [[0, 0, 10, 0], [10, 0, 10, 8], [10, 8, 0, 8], [0, 8, 0, 0]];
    const um = (/** @type {number[]} */ [a, b, c, d]) => [c, d, a, b];
    const ohne = (/** @type {number} */ i) => ring.filter((_, k) => k !== i);
    const raeume = [{ name: "Wohnen", punkte: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }] }];
    const masse = (/** @type {number[][]} */ k, /** @type {any} */ mehr = {}) => {
      const r = skizzeZuModell({ waende: k.map((x, i) => W(`w${i}`, x)), ...mehr }, { huelle: false });
      assert.ok(r.ok);
      assert.ok(!r.hinweise.some((h) => h.text.includes("Innenseite")));
      const p = r.vorschlag.modell.customWalls.flatMap((w) => wandGeometrie(w).polygon), xs = p.map((q) => q.x), zs = p.map((q) => q.z);
      return [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)].map((x) => Math.round(x * 1000) / 1000);
    };
    assert.deepEqual(masse(ring), [10, 8]);
    assert.deepEqual(masse(ring.map(um).reverse()), [10, 8]);
    assert.deepEqual(masse([ring[0], um(ring[1]), ring[2], um(ring[3])]), [10, 8]);
    assert.deepEqual(masse(ohne(1)), [10, 8], "open ring: side of the drawing");
    assert.deepEqual(masse(ohne(1), { raeume }), [10, 8], "open ring: side of the room");
  });
  it("re-entrant wall of an open L: the room decides, without one it says so", () => {
    const l = [[0, 0, 10, 0], [10, 0, 10, 4], [10, 4, 5, 4], [5, 4, 5, 8], [5, 8, 0, 8]]; // the west wall is missing
    const punkte = [[0, 0], [10, 0], [10, 4], [5, 4], [5, 8], [0, 8]].map(([x, y]) => ({ x, y }));
    const lies = (/** @type {any} */ mehr) => { const r = skizzeZuModell({ waende: l.map((x, i) => W(`w${i}`, x)), ...mehr }); assert.ok(r.ok); return r; };
    assert.ok(lies({ raeume: [{ name: "Wohnen", punkte }] }).vorschlag.modell.customWalls.every((w) => w.refLine === "outside"));
    const ohne = lies({});
    assert.deepEqual(ohne.vorschlag.modell.customWalls.map((w) => w.refLine), ["outside", "outside", "center", "center", "outside"]);
    assert.equal(ohne.hinweise.find((h) => h.text.includes("Innenseite"))?.werte?.n, 2);
  });
  it("refuses nonsense in words instead of guessing", () => {
    for (const a of [null, {}, "text", { waende: [{ id: "a", x1: "0", y1: 0, x2: 5, y2: 0 }] }, { waende: [W("a", [0, 0, 99999, 0])] }]) {
      const r = skizzeZuModell(a);
      assert.equal(r.ok, false);
    }
  });
});

describe("takeover", () => {
  it("appends to the stored lists with free numbers and keeps the storeys", () => {
    const satz = { storeys: 2, customWalls: [{ _idx: 4 }], customStairs: [{ _idx: 9 }] };
    assert.equal(naechsteNummer(satz), 10);
    const r = skizzeZuModell(haus(), { naechsteIdx: naechsteNummer(satz) });
    assert.ok(r.ok);
    const p = skizzePatch(satz, r.vorschlag);
    assert.equal(p.customWalls.length, 2);
    const nr = [...p.customWalls, ...p.customWindows, ...p.envOpenings, ...p.customZones].map((e) => e._idx);
    assert.equal(new Set(nr).size, nr.length);
    assert.equal(p.storeys, 2);
    assert.equal(p.autoFenster.aus, true);
  });
  it("answers of the person go into the next request, empty ones do not", () => {
    const t = skizzePrompt([{ frage: "Breite?", antwort: "3,20 m" }, { frage: "Tiefe?", antwort: " " }]);
    assert.ok(t.includes("Breite? → 3,20 m") && !t.includes("Tiefe?"));
  });
});
