// Unit tests for plan 115-11 (furniture catalogue for homes, W-1118-10): the room view of the ONE catalogue (moebel.js),
// size variants and the swap that keeps the back edge, the plan symbols (moebelSymbol.js) and the 3D boxes of the studio
// (moebelSzene.js — rooms addressed by GUID, W-1118-02).
//
// Expected values come from the catalogue itself ([ASSUMED] guide sizes) and from the item frame of exposeMoebel.js
// (front = +y at rot 0, each 90° turns (x, y) → (−y, x)). All lengths in metres.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  MOEBEL_KATALOG, WOHN_GRUPPE, WOHN_ERGAENZUNG, MOEBEL_RAEUME, MOEBEL_VARIANTEN,
  moebelById, raumKatalog, katalogMitEigenen, alleKatalogTypen, raumGruppeFuerName, katalogFuerRaum,
  moebelMasseText, variantenVon, varianteTauschen, setzeEigeneTypen, itemRect, raumGuid,
} from "../../packages/nova-designer/src/lib/moebel.js";
import { moebelSymbol, symbolLinien, rahmenDrehen } from "../../packages/nova-designer/src/lib/moebelSymbol.js";
import { moebelQuader, BODEN_OBERKANTE_M } from "../../packages/nova-designer/src/lib/moebelSzene.js";
import { moebelArt } from "../../packages/nova-designer/src/lib/exposeMoebel.js";

const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

describe("115-11 catalogue by room", () => {
  it("keeps the pinned groups and adds the living types additively", () => {
    assert.deepEqual(MOEBEL_KATALOG.map((g) => g.typen.length), [4, 2, 3, 3, 3]);
    assert.equal(WOHN_GRUPPE.typen.length, 16);
    assert.equal(katalogMitEigenen([]), MOEBEL_KATALOG, "old office catalogue unchanged");
  });

  it("has no duplicate ids, and every listed id resolves", () => {
    const alle = [...MOEBEL_KATALOG.flatMap((g) => g.typen), ...WOHN_GRUPPE.typen, ...WOHN_ERGAENZUNG].map((t) => t.id);
    assert.equal(new Set(alle).size, alle.length);
    for (const g of MOEBEL_RAEUME) for (const id of g.ids) assert.ok(moebelById(id), id);
  });

  it("lists every furniture type exactly once (doors stay out: they are components)", () => {
    const gelistet = MOEBEL_RAEUME.flatMap((g) => g.ids);
    assert.equal(new Set(gelistet).size, gelistet.length, "no id twice");
    const moebel = [...MOEBEL_KATALOG.flatMap((g) => g.typen), ...WOHN_GRUPPE.typen, ...WOHN_ERGAENZUNG].filter((t) => !t.tuer).map((t) => t.id);
    assert.deepEqual([...gelistet].sort(), [...moebel].sort());
  });

  it("offers the 24 own types of the real project (W-1118-10) as catalogue types", () => {
    const namen = raumKatalog([]).flatMap((g) => g.typen.map((t) => t.name.toLowerCase()));
    for (const wort of ["dusche bodengleich", "badewanne", "ausgussbecken", "waschmaschine", "trockner", "wäscheleine", "küchenzeile",
      "spüle", "kochfeld", "kücheninsel", "arbeitsfläche", "kühlschrank hoch", "esstisch", "ecksofa", "couchtisch", "tv-lowboard",
      "doppelbett", "kachelofen", "warmwasserspeicher", "pufferspeicher", "wärmepumpe"]) {
      assert.ok(namen.some((n) => n.includes(wort)), wort);
    }
  });

  it("appends own types as group „Eigene“ and resolves them everywhere", () => {
    const eigen = { id: "eigen-tresen", name: "Tresen", b: 2, t: 0.5, kategorie: "furn", benutzerseite: true };
    const k = raumKatalog([eigen]);
    assert.equal(k.at(-1).gruppe, "Eigene");
    assert.ok(alleKatalogTypen([eigen]).some((t) => t.id === "eigen-tresen"));
    assert.ok(alleKatalogTypen([]).some((t) => t.id === "tuer_885"), "doors still resolve for stored items");
    setzeEigeneTypen([]);
  });

  it("finds the room group from the room name and puts it first", () => {
    assert.equal(raumGruppeFuerName("Bad OG"), "Bad");
    assert.equal(raumGruppeFuerName("HWR"), "Hauswirtschaft / Technik");
    assert.equal(raumGruppeFuerName("Wohnen/Essen"), "Essplatz");
    assert.equal(raumGruppeFuerName("Fitness"), null);
    assert.equal(raumGruppeFuerName("Kind 1"), "Schlafzimmer");
    const k = raumKatalog([]);
    assert.equal(katalogFuerRaum(k, "Küche")[0].gruppe, "Küche");
    assert.equal(katalogFuerRaum(k, "Flur"), k, "no match: unchanged");
  });

  it("writes dimensions with decimal comma", () => {
    assert.equal(moebelMasseText(moebelById("waschtisch_100")), "1,00 × 0,55 m");
    assert.equal(moebelMasseText(null), "");
  });
});

describe("115-11 size variants", () => {
  it("the washbasin comes in 60, 80, 100 and 140 cm", () => {
    assert.deepEqual(variantenVon("waschtisch").map((t) => Math.round(t.b * 100)), [60, 80, 100, 140]);
    assert.deepEqual(variantenVon("waschtisch_100").map((t) => t.id), variantenVon("waschtisch").map((t) => t.id));
  });

  it("every family is in ascending width and has no id twice", () => {
    const ids = MOEBEL_VARIANTEN.flatMap((f) => f.ids);
    assert.equal(new Set(ids).size, ids.length);
    for (const f of MOEBEL_VARIANTEN) {
      const b = f.ids.map((id) => moebelById(id).b);
      assert.deepEqual([...b].sort((x, y) => x - y), b, f.familie);
    }
  });

  it("types without a family have no variants and cannot be swapped", () => {
    assert.deepEqual(variantenVon("tuer_885"), []);
    assert.deepEqual(variantenVon("eigen-x"), []);
    assert.equal(varianteTauschen({ id: "a", typ: "waschtisch", x: 1, y: 1, rot: 0 }, "badewanne"), null);
    assert.equal(varianteTauschen({ id: "a", typ: "couchtisch", x: 1, y: 1, rot: 0 }, "couchtisch"), null);
  });

  it("swapping keeps id, rotation and the back edge at the wall, in every rotation", () => {
    for (const rot of [0, 90, 180, 270]) {
      const alt = { id: "wt1", typ: "einzelbett", x: 2, y: 3, rot, extra: "bleibt" };
      const neu = varianteTauschen(alt, "einzelbett_100");
      assert.equal(neu.id, "wt1"); assert.equal(neu.rot, rot); assert.equal(neu.extra, "bleibt"); assert.equal(neu.typ, "einzelbett_100");
      // back edge = the rect side opposite the front; front direction per rotation (moebel.js bewegungsflaecheRect)
      const ra = itemRect(alt), rn = itemRect(neu);
      if (rot === 0) nah(rn.y, ra.y); else if (rot === 180) nah(rn.y + rn.h, ra.y + ra.h);
      else if (rot === 90) nah(rn.x + rn.w, ra.x + ra.w); else nah(rn.x, ra.x);
    }
  });

  it("a washbasin of the same depth keeps its centre when it grows from 60 to 100", () => {
    const neu = varianteTauschen({ id: "w", typ: "waschtisch", x: 1.5, y: 0.3, rot: 0 }, "waschtisch_100");
    assert.deepEqual([neu.x, neu.y, neu.typ], [1.5, 0.3, "waschtisch_100"]);
    assert.equal(itemRect(neu).w, 1.0);
  });
});

describe("115-11 plan symbols", () => {
  it("every catalogue furniture type has an own symbol inside its footprint", () => {
    for (const g of raumKatalog([])) for (const ty of g.typen) {
      const s = moebelSymbol(ty);
      assert.ok(s && !s.generisch, `${ty.id} has a symbol`);
      const { linien } = symbolLinien(s);
      for (const l of linien) for (const [x, y] of l.punkte) {
        assert.ok(Math.abs(x) <= ty.b / 2 + 1e-6 && Math.abs(y) <= ty.t / 2 + 1e-6, `${ty.id} stays in b × t`);
      }
    }
  });

  it("sanitary objects are blue, custom types get the plain outline", () => {
    assert.equal(moebelSymbol("waschtisch_80").farbe, "sanitaer");
    assert.equal(moebelSymbol("sofa_3").farbe, "moebel");
    const g = moebelSymbol({ id: "eigen-x", b: 1, t: 0.5, kategorie: "furn" });
    assert.equal(g.generisch, true);
    assert.equal(moebelSymbol("gibt-es-nicht"), null);
  });

  it("turns like the item frame of the 3D bodies", () => {
    assert.deepEqual(rahmenDrehen(0, 1, 90), [-1, 0]);
    assert.deepEqual(rahmenDrehen(0, 1, 180), [-0, -1]);
    assert.deepEqual(rahmenDrehen(0, 1, 270), [1, -0]);
  });
});

describe("115-11 furniture in 3D (moebelSzene)", () => {
  const zone = { _idx: 0, level: 1, name: "Bad", points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }] };
  const guidZone = { ...zone, guid: raumGuid({ ...zone, guid: "0123456789abcdefABCDEF" }) };

  it("finds the furniture of a room under its GUID key and lifts it to the storey floor", () => {
    const moeblierung = { [`guid:${guidZone.guid}`]: [{ id: "w1", typ: "waschtisch_100", x: 2, y: 0.3, rot: 0 }] };
    const q = moebelQuader({ moeblierung, zonen: [guidZone], geschosse: undefined });
    assert.ok(q.length > 0);
    assert.ok(q.every((b) => b.item === "w1" && b.level === 1));
    const unten = Math.min(...q.map((b) => b.y0));
    // level 1 without a storey table lies at 1 × default storey height; the body starts on the room floor
    assert.ok(unten >= BODEN_OBERKANTE_M + 2, `${unten}`);
    const xs = q.flatMap((b) => [b.x0, b.x1]);
    nah(Math.min(...xs), 1.5, 1e-6); nah(Math.max(...xs), 2.5, 1e-6);
  });

  it("resolves living, kitchen and utility types (not only the office groups)", () => {
    const moeblierung = { "id:0": [{ id: "s", typ: "sofa_3", x: 2, y: 1.5, rot: 90 }, { id: "p", typ: "pufferspeicher", x: 0.5, y: 0.5, rot: 0 }] };
    const q = moebelQuader({ moeblierung, zonen: [zone] });
    assert.deepEqual([...new Set(q.map((b) => b.item))].sort(), ["p", "s"]);
    // a 90° turn swaps the plan extents: the 2,20 m sofa runs along z
    const sofa = q.filter((b) => b.item === "s");
    nah(Math.max(...sofa.map((b) => b.z1)) - Math.min(...sofa.map((b) => b.z0)), 2.2, 1e-6);
  });

  it("gives every new type a body kind (the clothes line none)", () => {
    for (const ty of WOHN_ERGAENZUNG) {
      const art = moebelArt(ty);
      if (ty.id === "waescheleine_decke") assert.equal(art, "ohne");
      else assert.ok(art, ty.id);
    }
    assert.equal(moebelArt(moebelById("pufferspeicher")), "speicher");
    assert.equal(moebelArt(moebelById("waermepumpe_innen")), "geraet");
  });

  it("an empty furnishing gives no boxes", () => {
    assert.deepEqual(moebelQuader({ moeblierung: null, zonen: [zone] }), []);
    assert.deepEqual(moebelQuader({ moeblierung: { "id:0": [{ id: "x", typ: "unbekannt", x: 1, y: 1 }] }, zonen: [zone] }), []);
  });
});
