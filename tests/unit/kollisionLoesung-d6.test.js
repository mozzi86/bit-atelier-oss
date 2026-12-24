// Plan 2030 D6: solution proposals per clash and stud framing quantities. Invented model.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { kollisionenTragwerkTga, kollisionsQuelle } from "@designer/lib/kollisionTragwerkTga";
import { loesungenFuer, umfahrung } from "@designer/lib/kollisionLoesung";
import { kollisionenAlsBcfTopics, loesungVermerken, KOLLISION_LAYER_DEFAULT } from "@designer/lib/kollisionStatus";
import { aufbautenListe } from "@core/lib/bauteil/aufbauten.js";
import { EN } from "@core/lib/i18nTeile/plan-2030-d.js";
import { neueOeffnung } from "@core/lib/bauteil/oeffnungen.js";
import { wandStaender, staenderMengen, staenderTyp, staenderwerkAusPlan } from "@core/lib/bauteil/staenderwerk.js";

const leitung = { id: "k1", gewerk: "lueftung", dn: 200, level: 0, points: [{ x: -3, z: 0 }, { x: 3, z: 0 }], hoehe_m: 2.8 };
const netz = { kanten: [leitung] };

describe("solutions for a clash", () => {
  it("column: leads the line around it and the finding is gone", () => {
    const quelle = { netz, stuetzen: [{ id: "S1", x: 0, z: 0, level: 0 }] };
    const [f] = kollisionenTragwerkTga(quelle);
    const l = loesungenFuer(f, quelle);
    assert.deepEqual(l.map((x) => x.art), ["umlegen"]);
    assert.ok(l[0].mehr_m > 0 && l[0].mehr_m < 2);
    assert.equal(kollisionenTragwerkTga({ ...quelle, netz: l[0].netz }).length, 0);
    assert.deepEqual(netz.kanten[0].points.length, 2); // the input stays
  });
  it("beam: offers running lower and a penetration, not a detour around a long beam", () => {
    const quelle = { netz, statik: { traeger: [{ id: "t1", a: { x: 0, z: -6 }, b: { x: 0, z: 6 }, level: 0 }] }, geschosse: 3.5 };
    const [f] = kollisionenTragwerkTga({ ...quelle, netz: { kanten: [{ ...leitung, hoehe_m: 3.2 }] } });
    const l = loesungenFuer(f, { ...quelle, netz: { kanten: [{ ...leitung, hoehe_m: 3.2 }] } });
    assert.deepEqual(l.map((x) => x.art), ["tiefer", "durchbruch"]);
    assert.ok(l[0].hoehe_m >= 2.3 && l[0].hoehe_m < 2.9);
  });
  it("list and solution use the same storey height: the finding leaves the list after running lower", () => {
    const traeger = [0, 1].map((level) => ({ id: `t${level}`, a: { x: 0, z: -3 }, b: { x: 0, z: 3 }, level }));
    const mit = (kanten, programm) => kollisionsQuelle({ netz: { kanten }, statik: { traeger }, programm });
    for (const programm of [{ storeyHeight: 3.5 }, { storeyHeight: 4 }, { storeyHeight: 3, geschosse: [{ level: 0, hoehe_m: 3 }, { level: 1, hoehe_m: 4 }] }]) {
      const level = programm.geschosse ? 1 : 0;
      const quelle = mit([{ ...leitung, level, hoehe_m: 3.6 }], programm);
      const [f] = kollisionenTragwerkTga(quelle);
      const tiefer = loesungenFuer(f, quelle).find((l) => l.art === "tiefer");
      assert.ok(tiefer.hoehe_m > 2.8); // higher than a 3 m storey would allow
      assert.deepEqual(kollisionenTragwerkTga(mit(tiefer.netz.kanten, programm)), []);
    }
    // a low storey: the line at 2.40 m really hits the beam
    assert.equal(kollisionenTragwerkTga(mit([{ ...leitung, hoehe_m: 2.4 }], { storeyHeight: 2.6 })).length, 1);
  });
  it("no detour when the line ends inside the obstacle", () => {
    const poly = [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }];
    assert.equal(umfahrung([{ x: -3, z: 0 }, { x: 0, z: 0 }], poly), null);
  });
  it("a solved finding goes back to BCF as resolved", () => {
    const quelle = { netz, stuetzen: [{ id: "S1", x: 0, z: 0, level: 0 }] };
    const [f] = kollisionenTragwerkTga(quelle);
    const layer = loesungVermerken(KOLLISION_LAYER_DEFAULT, f, { satz: "Befund", loesung: "umgelegt" });
    const [topic] = kollisionenAlsBcfTopics([], layer, { satz: () => "x" });
    assert.equal(topic.topicStatus, "Resolved");
    assert.equal(topic.titel, "Befund");
    assert.equal(/** @type {any} */ (topic).kommentare[0].text, "umgelegt");
  });
});

describe("stud framing", () => {
  it("spaces studs, frames an opening and adds the end stud", () => {
    assert.equal(wandStaender({ laenge_m: 2.5, hoehe_m: 3, achsabstand_m: 0.625 }).anzahl, 5);
    const s = wandStaender({ laenge_m: 2.5, hoehe_m: 3, achsabstand_m: 0.625, oeffnungen: [{ u_m: 1.25, breite_m: 1, hoehe_m: 2.1 }] });
    assert.deepEqual(s.positionen_m, [0, 0.63, 0.75, 1.75, 1.88, 2.5]);
    assert.equal(s.gurt_lfm, 4);
    assert.equal(s.sturz_lfm, 1.2);
  });
  it("counts only framed walls", () => {
    const wand = { a: { x: 0, z: 0 }, b: { x: 5, z: 0 }, height: 3 };
    const [z, ...rest] = staenderMengen([{ ...wand, composite: "timber" }, { ...wand, composite: "single24" }]);
    assert.equal(rest.length, 0);
    assert.equal(z.waende, 1);
    assert.equal(z.platten_m2, 30);
  });
  it("takes out a door placed with one click, which stores its type and no size", () => {
    const wand = { _idx: 1, level: 0, a: { x: 0, z: 0 }, b: { x: 5, z: 0 }, height: 3, composite: "timber" };
    const wirt = /** @type {any} */ ({ familie: "custom", wand: { laenge_m: 5 }, ref: { wallIdx: 1 }, guid: "g" });
    const { satz } = neueOeffnung({ wirt, u: 2.5, kind: "door", idx: 2 });
    assert.equal(satz.width, undefined);
    const [z] = staenderwerkAusPlan({ customWalls: [wand], customWindows: [satz] });
    assert.equal(z.flaeche_m2, 12.9);
    assert.equal(z.staender, 10);
    assert.equal(z.sturz_lfm, 1.2);
    assert.equal(z.gurt_lfm, 9);
    // a hole with a sill keeps the bottom plate and gets a sill piece
    const [l] = staenderwerkAusPlan({ customWalls: [wand], customWindows: [{ wallIdx: 1, u: 2.5, kind: "oeffnung", width: 1, height: 1, sill: 1, _idx: 3 }] });
    assert.equal(l.gurt_lfm, 10);
    assert.equal(l.sturz_lfm, 2.4);
  });
  it("a wall linked to its storey follows a storey height changed after drawing; an absolute one keeps its own", () => {
    const wand = { _idx: 1, level: 0, a: { x: 0, z: 0 }, b: { x: 5, z: 0 }, height: 3, composite: "timber" };
    const flaeche = (w, programm) => staenderwerkAusPlan({ customWalls: [w], ...programm })[0].flaeche_m2;
    assert.equal(flaeche({ ...wand, oberkante_bezug: "geschoss" }, { storeyHeight: 3.5 }), 17.5);
    assert.equal(flaeche({ ...wand, oberkante_bezug: "geschoss" }, { storeyHeight: 3, geschosse: [{ level: 0, hoehe_m: 4 }] }), 20);
    assert.equal(flaeche({ ...wand, oberkante_bezug: "absolut" }, { storeyHeight: 3.5 }), 15);
  });
  it("the empty card only asks for a build-up the BIM studio offers", () => {
    const text = Object.keys(EN).find((k) => k.startsWith("Keine Wand mit Ständerwerk"));
    const waehlbar = aufbautenListe().filter((c) => staenderTyp({ composite: c.id })).map((c) => c.name.replace(/ \(.*$/, ""));
    assert.ok(waehlbar.length > 0);
    assert.deepEqual([...text.matchAll(/„([^“]+)“/g)].map((m) => m[1]), waehlbar);
    assert.ok(!/Leichtbau/.test(text)); // no wall in the app gets a catalogue type yet
  });
});
