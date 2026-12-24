// tgaNetzHoehe.test.js — line height per network edge (@designer/lib/tgaNetz.js, PLAN-10X V8b): hardening of hoehe_m, the
// ventilation default of a new edge, changing and clearing it, and that edges without a height stay byte-identical.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  netzHardened, neueKante, aendereKante, hoeheHaerten, HOEHE_LUEFTUNG_STANDARD_M, HOEHE_MAX_M,
} from "@designer/lib/tgaNetz";

const PTS = [{ x: 0, z: 0 }, { x: 5, z: 0 }];

describe("hoeheHaerten", () => {
  it("accepts 0 … HOEHE_MAX_M, rounds to cm, takes a German decimal string", () => {
    assert.equal(hoeheHaerten(2.456), 2.46);
    assert.equal(hoeheHaerten(0), 0);
    assert.equal(hoeheHaerten(HOEHE_MAX_M), HOEHE_MAX_M);
    assert.equal(hoeheHaerten("2,4"), 2.4);
    assert.equal(hoeheHaerten("2.75"), 2.75);
  });
  it("everything else is unknown (null)", () => {
    for (const v of [null, undefined, "", " ", "abc", -0.1, HOEHE_MAX_M + 0.01, NaN, Infinity, {}, []]) {
      assert.equal(hoeheHaerten(v), null, String(v));
    }
  });
});

describe("netzHardened with hoehe_m", () => {
  it("keeps a valid height, drops an invalid one, adds nothing to an edge without height", () => {
    const n = netzHardened({ kanten: [
      { id: "k1", gewerk: "heizung", level: 0, points: PTS, hoehe_m: 2.6 },
      { id: "k2", gewerk: "heizung", level: 0, points: PTS, hoehe_m: -3 },
      { id: "k3", gewerk: "heizung", level: 0, points: PTS },
    ] });
    assert.equal(n.kanten[0].hoehe_m, 2.6);
    assert.equal("hoehe_m" in n.kanten[1], false);
    assert.equal("hoehe_m" in n.kanten[2], false);
  });
  it("an old network without heights comes back unchanged (no new key)", () => {
    const alt = { version: 1, knoten: [], kanten: [{ id: "k1", gewerk: "trinkwasser", level: 1, dn: 20, von: null, nach: null, points: PTS }] };
    const a = netzHardened(alt);
    assert.deepEqual(Object.keys(a.kanten[0]).sort(), ["dn", "gefaelle_pct", "gewerk", "id", "level", "nach", "points", "von"]);
  });
});

describe("neueKante / aendereKante", () => {
  it("a new ventilation edge starts at the default height, other trades without a height", () => {
    const { kante: lue } = neueKante({}, { gewerk: "lueftung", level: 0, points: PTS });
    assert.equal(lue.hoehe_m, HOEHE_LUEFTUNG_STANDARD_M);
    const { kante: hz } = neueKante({}, { gewerk: "heizung", level: 0, points: PTS });
    assert.equal("hoehe_m" in hz, false);
  });
  it("an explicit height wins; null means unknown even for ventilation", () => {
    assert.equal(neueKante({}, { gewerk: "heizung", level: 0, points: PTS, hoehe_m: 0.3 }).kante.hoehe_m, 0.3);
    assert.equal("hoehe_m" in neueKante({}, { gewerk: "lueftung", level: 0, points: PTS, hoehe_m: null }).kante, false);
  });
  it("changing and clearing the height of an edge", () => {
    const { netz } = neueKante({}, { gewerk: "heizung", level: 0, points: PTS });
    const id = netz.kanten[0].id;
    const mit = aendereKante(netz, id, { hoehe_m: 2.85 });
    assert.equal(mit.kanten[0].hoehe_m, 2.85);
    const ohne = aendereKante(mit, id, { hoehe_m: null });
    assert.equal("hoehe_m" in ohne.kanten[0], false);
    assert.equal(ohne.kanten[0].id, id);
  });
});
