// Plan 2030 A5 — occupancy boxes of the main body.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { belegung3d, weTypen } from "../../packages/nova-designer/src/lib/belegung3d.js";

const q = (x, z) => [{ x, z }, { x: x + 4, z }, { x: x + 4, z: z + 4 }, { x, z: z + 4 }];
const zonen = [
  { we: "WE 0-1", level: 0, name: "Wohnen 0-1 ·WT", points: q(0, 0) },
  { we: "WE 0-1", level: 0, name: "Schlafen 0-1 ·WT", points: q(4, 0) },
  { we: "WE 0-1", level: 0, name: "Bad 0-1 ·WT", points: q(8, 0) },
  { we: "WE 1-1", level: 1, name: "Wohnen 1-1 ·WT", points: q(0, 0) },
  { level: 1, name: "Flur 1 ·WT", points: q(0, 4) },
  { we: "X", level: 0, name: "Hand gezeichnet", points: q(0, 0) },
];

describe("belegung3d", () => {
  it("types by room count", () => {
    const t = weTypen(zonen);
    assert.equal(t.get("WE 0-1"), "2-Zi");
    assert.equal(t.get("WE 1-1"), "1-Zi");
  });
  it("one box per workshop room, on its storey, shifted to site metres", () => {
    const b = belegung3d(zonen, { bezug: { x: 10, y: 20 }, geschosshoehe_m: 3 });
    assert.equal(b.length, 4);
    const og = b.find((x) => x.basis === 3);
    assert.deepEqual(og.profil[0], { x: 10, y: 20 });
    assert.equal(og.hoehe, 2.85);
  });
});
