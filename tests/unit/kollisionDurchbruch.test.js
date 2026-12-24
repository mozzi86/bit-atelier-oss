// Accepted clash finding -> penetration request (kollisionStatus.durchbruchAusKollision / durchbruchVermerken).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { durchbruchAusKollision, durchbruchMoeglich, durchbruchVermerken, statusSetzen, kollisionLayerNormal, kollisionenAlsBcfTopics } from "../../packages/nova-designer/src/lib/kollisionStatus.js";

const befund = (o = {}) => ({ schluessel: "k1|traeger|T1", nr: 1, art: "durchbruch", gegen: "traeger", gegenId: "T1", kanteId: "k1",
  gewerk: "lueftung", dn: 160, level: 1, hoehe_m: 2.6, box: { x0: 1, z0: 2, x1: 1.4, z1: 2.2 }, ...o });

describe("durchbruchAusKollision", () => {
  it("builds a round requested opening at the line height", () => {
    const d = durchbruchAusKollision(befund(), { projektId: "p", alle: [{ nr: "D-004" }], geschosse: 3, geschoss: "1. OG", rng: () => 0.5 });
    assert.equal(d.nr, "D-005");
    assert.equal(d.status, "beantragt");
    assert.equal(d.form, "rund");
    assert.equal(d.d, 0.21);
    assert.deepEqual([d.x, d.y, d.z], [1.2, 2.1, 5.6]);
    assert.equal(d.gewerk, "GL");
    assert.equal(d.bauteil_name, "Träger T1");
    assert.equal(d.kollision_schluessel, "k1|traeger|T1");
  });
  it("electrical line gets a tray opening, no height = mid-storey", () => {
    const d = durchbruchAusKollision(befund({ gewerk: "elektro", dn: 2.5, hoehe_m: null, level: 0 }), { projektId: "p", geschosse: 3 });
    assert.equal(d.form, "rechteck");
    assert.equal(d.b, 0.2);
    assert.equal(d.z, 1.5);
    assert.equal(d.gewerk, "ET");
    assert.match(d.kommentar, /Geschossmitte/);
  });
  it("storey table: the opening lies on the sum of the storeys below, the BCF camera looks at the same floor (plan2030 A-4)", () => {
    const tabelle = (/** @type {number[]} */ ...h) => h.map((hoehe_m, level) => ({ level, hoehe_m }));
    const z = (/** @type {any} */ o, /** @type {any} */ geschosse) => durchbruchAusKollision(befund(o), { projektId: "p", geschosse }).z;
    assert.equal(z({ level: 2, hoehe_m: 2.4 }, tabelle(3, 3, 2.5)), 8.4);
    assert.equal(z({ level: 1, hoehe_m: 2.4 }, tabelle(4, 3)), 6.4);
    assert.equal(z({ level: 2, hoehe_m: null }, tabelle(3, 3, 2.5)), 7.25); // no line height: middle of the own storey
    const [topic] = kollisionenAlsBcfTopics([befund({ level: 1 })], {}, { satz: () => "x", geschosse: tabelle(4, 3) });
    assert.equal(topic.kamera.ziel[2], 4);
    assert.equal(topic.kamera.pos[2], 14);
  });
  it("a column clash never becomes an opening", () => {
    assert.equal(durchbruchMoeglich(befund({ art: "kollision", gegen: "stuetze" })), false);
    assert.throws(() => durchbruchAusKollision(befund({ art: "kollision", gegen: "stuetze" }), { projektId: "p" }));
  });
});

describe("durchbruchVermerken", () => {
  it("accepts the finding and keeps the number through later changes", () => {
    let l = durchbruchVermerken({}, "k1|traeger|T1", "D-005");
    assert.equal(l.status["k1|traeger|T1"].stand, "akzeptiert");
    l = statusSetzen(l, "k1|traeger|T1", { notiz: "ok Statik" });
    l = kollisionLayerNormal(l);
    assert.equal(l.status["k1|traeger|T1"].durchbruch_nr, "D-005");
  });
});
