// Musterhaus review 15.12.2026, item 8: ONE movement-area check for the office, norm by the room's usage, one row per pair.
//
// Before: the room cards of the interior tab and the ASR room sheet listed moebelChecks (a flat 1,00 m ASR A1.2 band for every
// piece with a user side) next to the core check of the interior plan — the same pair twice, a dwelling judged by the workplace
// rule. Now every list runs moebelBewegung.bewegungsPruefung; the core module picks the norm from the room context.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { raumKontext, normFuer, bewegungsTeile, ABSTELL_TIEFE_M, QUELLEN } from "@core/lib/bewegungsflaeche.js";
import { bewegungsPruefung, bewegungsText, blattMoebel, BEWEGUNG_TEXTE } from "@designer/lib/moebelBewegung";
import { raumNutzungFuerProjekt } from "@core/lib/bauaufgaben.js";
import { moebelAufloesen } from "@designer/lib/exposeMoebel.js";
import { moebelById } from "@designer/lib/moebel";
import { jsxUmgebung } from "./helpers/jsxRender.mjs";

const raum = (name) => ({ name, points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }] });
// two shelf rows (catalogue regal 1,00 × 0,40) facing each other across an aisle of `gang` metres, backs at y = 0 and y = 0,8 + gang
const regalGang = (gang) => [
  { id: "a", typ: "regal", x: 2, y: 0.2, rot: 0 },
  { id: "b", typ: "regal", x: 2, y: 0.4 + gang + 0.2, rot: 180 },
];
const tiefeVorn = (m, kontext) => {
  const v = bewegungsTeile({ ...m, b: 1, t: 0.4, x: 0, y: 0 }, "standard", kontext).find((x) => x.seite === "vorn");
  return v ? Math.round((v.box.y1 - v.box.y0) * 1000) / 1000 : null;
};

describe("raumKontext — usage and storage from the room", () => {
  it("dwelling unless an office name; explicit usage wins", () => {
    assert.deepEqual(raumKontext({ name: "Wohnen/Essen" }), { nutzung: "wohnen", abstell: false });
    assert.equal(raumKontext({ name: "Büro 1.02" }).nutzung, "arbeit");
    assert.equal(raumKontext({ name: "Besprechung" }).nutzung, "arbeit");
    assert.equal(raumKontext({ name: "Wohnen", nutzung: "arbeit" }).nutzung, "arbeit");
    assert.equal(raumKontext({ name: "Büro", nutzung: "wohnen" }).nutzung, "wohnen");
    assert.equal(raumKontext(null).nutzung, "wohnen");
  });
  it("storage room and walk-in closet", () => {
    for (const n of ["Abstellraum", "Ankleide", "Begehbarer Schrank", "Speisekammer", "Keller", "Keller 2", "Kellerraum"]) assert.equal(raumKontext({ name: n }).abstell, true, n);
    for (const n of ["Kellerflur", "Hobbykeller", "Bad", "Wohnen"]) assert.equal(raumKontext({ name: n }).abstell, false, n);
    assert.equal(raumKontext({ name: "Bad", abstell: true }).abstell, true);
  });
});

describe("normFuer — the norm follows the room", () => {
  const wohnen = { nutzung: "wohnen", abstell: false }, arbeit = { nutzung: "arbeit", abstell: false };
  it("office shelf: ASR 1,00 m at a workplace, Blatt 07 0,90 m in a dwelling, 0,60 m passage in a storage room", () => {
    assert.equal(tiefeVorn({ typ: "regal" }, null), 1);
    assert.equal(tiefeVorn({ typ: "regal" }, arbeit), 1);
    assert.equal(normFuer({ typ: "regal" }, arbeit).quelle, "asr");
    assert.equal(tiefeVorn({ typ: "regal" }, wohnen), 0.9);
    assert.equal(normFuer({ typ: "regal" }, wohnen).quelle, "blatt07");
    assert.equal(tiefeVorn({ typ: "regal" }, { nutzung: "wohnen", abstell: true }), ABSTELL_TIEFE_M);
    assert.equal(tiefeVorn({ typ: "regal" }, { nutzung: "arbeit", abstell: true }), ABSTELL_TIEFE_M);
  });
  it("own type with a user side follows the same rule; a meeting table in a dwelling is a dining table", () => {
    assert.equal(tiefeVorn({ typ: "eigen-regal-115x30", benutzerseite: true }, null), 1);
    assert.equal(tiefeVorn({ typ: "eigen-regal-115x30", benutzerseite: true }, wohnen), 0.9);
    assert.equal(tiefeVorn({ typ: "eigen-regal-115x30", benutzerseite: true }, { nutzung: "wohnen", abstell: true }), ABSTELL_TIEFE_M);
    assert.equal(normFuer({ typ: "besprechungstisch" }, wohnen).quelle, "blatt07");
    assert.equal(normFuer({ typ: "besprechungstisch" }, wohnen).seiten.length, 4);
  });
  it("dwelling types keep their own values (WC, kitchen), a wardrobe in a storage room shrinks", () => {
    assert.equal(normFuer({ typ: "wc_becken" }, wohnen), normFuer({ typ: "wc_becken" }));
    assert.equal(tiefeVorn({ typ: "kuechenzeile" }, wohnen), 1.2);
    assert.equal(tiefeVorn({ typ: "schrank_200" }, wohnen), 0.9);
    assert.equal(tiefeVorn({ typ: "schrank_200" }, { nutzung: "wohnen", abstell: true }), ABSTELL_TIEFE_M);
  });
});

describe("bewegungsPruefung — one row per pair, norm by usage", () => {
  it("two shelf rows sharing a 0,95 m aisle: fine in a dwelling (0,90 m), ONE row at a workplace (1,00 m)", () => {
    assert.equal(bewegungsPruefung(regalGang(0.95), raum("Wohnen")).warnungen.length, 0);
    const r = bewegungsPruefung(regalGang(0.95), raum("Büro"));
    // before: 4 rows (each area holds the other body, and the mirror row of each)
    assert.equal(r.warnungen.length, 1);
    assert.deepEqual([...r.warnungen[0].itemIds].sort(), ["a", "b"]);
    assert.equal(r.warnungen[0].schluessel, BEWEGUNG_TEXTE.moebel_flaeche);
    assert.equal(r.warnungen[0].werte.quelle, QUELLEN.asr);
    assert.deepEqual([...r.kollisionIds].sort(), ["a", "b"]);
  });
  it("the aisle needs the area of ONE row only: 1,00 m is enough at a workplace", () => {
    assert.equal(bewegungsPruefung(regalGang(1.0), raum("Büro")).warnungen.length, 0);
  });
  it("storage room: a 0,65 m aisle is fine; too narrow (0,50 m) is one row naming DIN 18011", () => {
    assert.equal(bewegungsPruefung(regalGang(0.65), raum("Abstellraum")).warnungen.length, 0);
    const r = bewegungsPruefung(regalGang(0.5), raum("Abstellraum"));
    assert.equal(r.warnungen.length, 1);
    assert.equal(r.warnungen[0].werte.quelle, QUELLEN.din18011);
  });
  it("explicit context wins over the room name (ASR room sheet)", () => {
    assert.equal(bewegungsPruefung(regalGang(0.95), raum("Wohnen"), { kontext: { nutzung: "arbeit", abstell: false } }).warnungen.length, 1);
  });
  it("body overlap: one row, both pieces red", () => {
    const r = bewegungsPruefung([{ id: "a", typ: "regal", x: 1.5, y: 0.2, rot: 0 }, { id: "b", typ: "regal", x: 2.0, y: 0.2, rot: 0 }], raum("Wohnen"));
    const koerper = r.warnungen.filter((w) => w.schluessel === BEWEGUNG_TEXTE.moebel_koerper);
    assert.equal(koerper.length, 1);
    assert.equal(r.warnungen.length, 1);
    assert.deepEqual([...r.kollisionIds].sort(), ["a", "b"]);
  });
  it("text helper fills name, other piece and source", () => {
    const w = bewegungsPruefung(regalGang(0.95), raum("Büro")).warnungen[0];
    const text = bewegungsText(w, (s) => s);
    const name = moebelById("regal").name;
    assert.equal(text, `${name} steht in der Bewegungsfläche von ${name} (${QUELLEN.asr}).`);
  });
});

describe("sheet and resolved furniture carry the room", () => {
  it("moebelAufloesen hands the room name along; blattMoebel draws the dwelling area", () => {
    const zone = { ...raum("Wohnen"), level: 0, guid: "g1" };
    const liste = moebelAufloesen({ "guid:g1": [{ id: "a", typ: "regal", x: 2, y: 0.2, rot: 0 }] }, [zone], [moebelById("regal")]);
    assert.deepEqual(liste[0].raum, { name: "Wohnen" });
    const tiefe = (l) => { const f = blattMoebel(l, 0).flaechen[0]; return Math.round((Math.max(...f.map((p) => p.z)) - Math.min(...f.map((p) => p.z))) * 1000) / 1000; };
    assert.equal(tiefe(liste), 0.9);
    assert.equal(tiefe([{ ...liste[0], raum: { name: "Büro" } }]), 1);
    assert.equal(tiefe([{ ...liste[0], raum: null }]), 1);
  });
});

describe("MoebelSchicht — the clicked row frames both pieces", () => {
  /** @type {Awaited<ReturnType<typeof jsxUmgebung>>} */
  let u;
  let MoebelSchicht;
  before(async () => {
    u = await jsxUmgebung();
    MoebelSchicht = (await u.laden("/packages/nova-designer/src/components/MoebelSchicht.jsx")).default;
  });
  after(() => u?.schliessen?.());
  it("hervorIds draws a frame on each listed piece only", () => {
    const items = [...regalGang(0.95), { id: "c", typ: "regal", x: 3.4, y: 3.8, rot: 180 }];
    const props = {
      X: (x) => x * 50, Z: (z) => z * 50, SCALE: 50, rawMeters: () => null, bounds: { minX: 0, maxX: 4, minZ: 0, maxZ: 4 },
      zonen: [raum("Büro")], keyFuer: () => "k", itemsFuer: () => items,
    };
    const mit = u.rendern(MoebelSchicht, { ...props, hervorIds: new Set(["a", "b"]) });
    assert.equal((mit.match(/data-hervor-rahmen/g) || []).length, 2);
    assert.equal((mit.match(/data-hervor="1"/g) || []).length, 2);
    const ohne = u.rendern(MoebelSchicht, props);
    assert.equal((ohne.match(/data-hervor-rahmen/g) || []).length, 0);
  });
});

describe("finding A-8: rooms whose name says nothing follow the building type of the project", () => {
  const NEUTRAL = ["Open Space", "Teamraum 3", "Raum 1.01", "Großraum", "Meetingraum"];
  const buero = raumNutzungFuerProjekt({ bauaufgabe: { gebaeudeart: "buero" } });
  it("office building ⇒ workplace; dwelling names stay a dwelling; without a building type nothing changes", () => {
    assert.deepEqual(buero, { nutzung: "arbeit", gesetzt: true });
    assert.deepEqual(raumNutzungFuerProjekt({}), { nutzung: "wohnen", gesetzt: false });
    assert.deepEqual(raumNutzungFuerProjekt({ bauaufgabe: { gebaeudeart: "mfh" } }), { nutzung: "wohnen", gesetzt: true });
    for (const name of NEUTRAL) {
      assert.equal(raumKontext({ name }, buero.nutzung).nutzung, "arbeit", name);
      assert.equal(raumKontext({ name }).nutzung, "wohnen", name);
    }
    for (const name of ["Wohnzimmer", "Schlafen", "Kind 1", "Eltern", "Elternbad", "Bad Eltern", "Kinder", "Kinder 2", "Kinderbad"]) assert.equal(raumKontext({ name }, buero.nutzung).nutzung, "wohnen", name);
    for (const name of ["Kindergarten", "Kinderkrippe", "Elternsprechzimmer", "Eltern-Café", "Eltern-Kind-Zimmer", "Eltern-Kind-Raum", "Elternlounge"]) assert.equal(raumKontext({ name }, buero.nutzung).nutzung, "arbeit", name);
    assert.equal(raumKontext({ name: "Raum 1.01", nutzung: "wohnen" }, "arbeit").nutzung, "wohnen", "the stated usage wins");
  });
  it("0,95 m in front of the shelves: the interior plan warns and the sheet draws the same 1,00 m", () => {
    assert.equal(bewegungsPruefung(regalGang(0.95), raum("Raum 1.01"), { vorgabe: buero.nutzung }).warnungen.length, 1);
    assert.equal(bewegungsPruefung(regalGang(0.95), raum("Raum 1.01")).warnungen.length, 0);
    const [stueck] = moebelAufloesen({ "guid:g1": [{ id: "a", typ: "regal", x: 2, y: 0.2, rot: 0 }] }, [{ ...raum("Raum 1.01"), level: 0, guid: "g1" }], [moebelById("regal")]);
    const f = blattMoebel([stueck], 0, "standard", buero.nutzung).flaechen[0];
    assert.ok(Math.abs(Math.max(...f.map((p) => p.z)) - Math.min(...f.map((p) => p.z)) - 1) < 1e-6);
  });
});
