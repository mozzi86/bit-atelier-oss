// W-1118-23 (108-10b): terrain heights per building corner, plinth per side, terrain line of an elevation, outside stair.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { flaecheDurchPunkte, rasterAusPunkten, punktSetzen, gelaendePunkte, punkteDerArt, eckZeilen, ECKE_MAX_BETRAG_M } from "@core/lib/massing/gelaendeEcken.js";
import { gelaendeEbenen, hoeheBei, gelaendeProfil, erdmassenZwischen } from "@core/lib/massing/gelaendeEbenen.js";
import { ansichtRahmen, fassadenProfil, sockelJeSeite, aussentreppeBedarf, treppenStufen, himmelsrichtung, AUSSENTREPPE } from "@core/lib/massing/gelaendeSockel.js";

const nahe = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
/** 12 × 10 m house, corners NW, NE, SE, SW (x east, z south). */
const FP = [{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }];
/** Slope falling to the south: north corners at ±0,00, south corners 1,20 m lower; the east side 0,20 m lower than the west. */
const PUNKTE = [{ x: -6, z: -5, bestand_m: 0 }, { x: 6, z: -5, bestand_m: -0.2 }, { x: 6, z: 5, bestand_m: -1.4 }, { x: -6, z: 5, bestand_m: -1.2 }];

describe("W-1118-23 Gelände je Gebäudeecke", () => {
  it("vier Ecken eines Rechtecks: Fläche und Raster gehen exakt durch jede Ecke (bilinear)", () => {
    const pts = punkteDerArt({ punkte: PUNKTE }, "bestand");
    const fn = flaecheDurchPunkte(pts);
    for (const p of pts) nahe(fn({ x: p.x, z: p.z }), p.h);
    const r = rasterAusPunkten(pts, FP);
    for (const p of pts) nahe(hoeheBei(r, { x: p.x, z: p.z }), p.h, 1e-3);
    nahe(hoeheBei(r, { x: 0, z: 0 }), -0.7, 1e-3); // middle = mean of the four corners
    // the raster reaches 15 m beyond the house on every side
    assert.ok(r.x0 <= -21 && r.y0 <= -20 && r.x0 + (r.nx - 1) * r.zelle >= 21 && r.y0 + (r.ny - 1) * r.zelle >= 20);
  });

  it("weniger Punkte: drei = Ebene, zwei = Gefälle entlang der Linie, einer = waagrecht; unregelmäßig = exakt durch alle", () => {
    const eben = flaecheDurchPunkte([{ x: 0, z: 0, h: 0 }, { x: 10, z: 0, h: -1 }, { x: 0, z: 10, h: -2 }]);
    nahe(eben({ x: 10, z: 10 }), -3);
    const zwei = flaecheDurchPunkte([{ x: 0, z: 0, h: 0 }, { x: 0, z: 10, h: -1 }]);
    nahe(zwei({ x: 5, z: 5 }), -0.5); nahe(zwei({ x: 50, z: 5 }), -0.5);
    nahe(flaecheDurchPunkte([{ x: 3, z: 3, h: -0.4 }])({ x: -40, z: 9 }), -0.4);
    const l = [{ x: 0, z: 0, h: 0 }, { x: 8, z: 0, h: -0.3 }, { x: 8, z: 4, h: -0.5 }, { x: 4, z: 4, h: -0.9 }, { x: 4, z: 9, h: -1.1 }, { x: 0, z: 9, h: -1 }];
    const f = flaecheDurchPunkte(l);
    for (const p of l) nahe(f(p), p.h);
    assert.equal(flaecheDurchPunkte([]), null);
  });

  it("Speicher: Punkt setzen, ändern, löschen; Höhe über NHN wird abgewiesen", () => {
    let L = punktSetzen(null, { x: -6, z: -5 }, "bestand", 0);
    L = punktSetzen(L, { x: -6.01, z: -5 }, "neu", -0.1); // same corner within 5 cm
    assert.equal(L.punkte.length, 1);
    assert.deepEqual(L.punkte[0], { x: -6, z: -5, bestand_m: 0, neu_m: -0.1 });
    L = punktSetzen(L, { x: -6, z: -5 }, "bestand", null);
    assert.deepEqual(L.punkte[0], { x: -6, z: -5, neu_m: -0.1 });
    L = punktSetzen(L, { x: -6, z: -5 }, "neu", null);
    assert.equal(L.punkte.length, 0);
    assert.throws(() => punktSetzen(null, { x: 0, z: 0 }, "bestand", 312.4), /NHN/);
    assert.ok(ECKE_MAX_BETRAG_M >= 10);
    assert.deepEqual(gelaendePunkte({ punkte: [{ x: 1, z: 2 }, { x: "a", z: 1, bestand_m: 0 }, { x: 0, z: 0, neu_m: "-0.5" }] }), [{ x: 0, z: 0, neu_m: -0.5 }]);
  });

  it("gelaendeEbenen: Eckpunkte ersetzen das Höhenmodell, der Sandkasten hat Vorrang", () => {
    const e = gelaendeEbenen({ punkte: { punkte: PUNKTE }, umriss: FP, demGrid: [[300, 310], [300, 310]] });
    assert.equal(e.quelleBestand, "ecken");
    assert.equal(e.neu, null);
    nahe(hoeheBei(e.bestand, { x: -6, z: 5 }), -1.2, 1e-3);
    // a new ground typed at two corners only (terrace levelled in the south): its own layer, earthworks against the existing one
    const mitNeu = { punkte: PUNKTE.map((p) => (p.z > 0 ? { ...p, neu_m: -0.5 } : { ...p, neu_m: p.bestand_m })) };
    const e2 = gelaendeEbenen({ punkte: mitNeu, umriss: FP });
    assert.equal(e2.quelleNeu, "ecken");
    const m = erdmassenZwischen(e2.bestand, e2.neu);
    assert.ok(m && m.auftrag_m3 > 0);
    assert.ok(gelaendeProfil(e2.neu, "z", -5, 5).length > 2);
    // a sandbox raster of the same layer wins
    const sand = { nx: 2, ny: 2, zelle: 40, x0: -20, y0: -20, h: [1, 1, 1, 1] };
    const e3 = gelaendeEbenen({ massing: { gelaende: sand, gelaendeBestand: sand, bezug: { x: 0, y: 0 } }, punkte: mitNeu, umriss: FP });
    assert.equal(e3.quelleBestand, "aufnahme"); assert.equal(e3.quelleNeu, "sandkasten");
  });

  it("Zeilen für das Panel: Himmelsrichtung der Ecke, eigener und wirksamer Wert", () => {
    const fn = flaecheDurchPunkte(punkteDerArt({ punkte: PUNKTE }, "bestand"));
    const z = eckZeilen(FP, { punkte: PUNKTE.slice(0, 2) }, { bestand: fn });
    assert.deepEqual(z.map((r) => r.himmel), ["NW", "NO", "SO", "SW"]);
    assert.equal(z[0].bestand.eigen, 0); assert.equal(z[2].bestand.eigen, null);
    assert.equal(z[2].bestand.wirksam, -1.4);
    assert.equal(z[0].neu.wirksam, null);
  });
});

describe("W-1118-23 Sockel, Ansicht, Außentreppe", () => {
  const fn = flaecheDurchPunkte(punkteDerArt({ punkte: PUNKTE }, "bestand"));

  it("Ansichtsrahmen: Süd = Osten rechts, Nord = Westen rechts, Ost = Norden rechts, West = Süden rechts", () => {
    assert.deepEqual(ansichtRahmen("sued").r, { x: 1, z: -0 });
    nahe(ansichtRahmen("nord").s({ x: -6, z: 0 }), 6);
    nahe(ansichtRahmen("ost").s({ x: 0, z: -5 }), 5);
    nahe(ansichtRahmen("west").s({ x: 0, z: 5 }), 5);
    assert.equal(himmelsrichtung({ x: 0, z: 1 }), "S"); assert.equal(himmelsrichtung({ x: 1, z: 0 }), "O");
  });

  it("Geländelinie der Südansicht folgt dem Gelände vor der Südwand und läuft 3 m über das Haus hinaus", () => {
    const p = fassadenProfil(FP, fn, "sued");
    nahe(p.von_m, -6); nahe(p.bis_m, 6);
    assert.equal(p.punkte[0].s_m, -9); assert.equal(p.punkte[p.punkte.length - 1].s_m, 9);
    const bei = (s) => p.punkte.find((q) => Math.abs(q.s_m - s) < 1e-9).h_m;
    nahe(bei(-6), fn({ x: -6, z: 5.1 }), 0.006); nahe(bei(6), fn({ x: 6, z: 5.1 }), 0.006);
    // north view: west is on the right
    const n = fassadenProfil(FP, fn, "nord");
    nahe(n.punkte.find((q) => q.s_m === 6).h_m, fn({ x: -6, z: -5.1 }), 0.006);
    assert.equal(fassadenProfil(FP, null, "sued"), null);
  });

  it("Kellersockel je Seite: Süden zeigt bis 1,4 m Sockel, Norden keinen; Gelände über ±0,00 wird gemeldet", () => {
    const s = sockelJeSeite(FP, fn);
    const sued = s.find((q) => q.himmel === "S"), nord = s.find((q) => q.himmel === "N");
    assert.ok(sued.sockel_max_m > 1.4 && sued.sockel_max_m < 1.55, String(sued.sockel_max_m));
    assert.ok(nord.sockel_max_m < 0.35);
    assert.ok(nord.ueberOkff_m > 0); // just north of the wall the ground keeps rising above ±0,00
    assert.equal(sockelJeSeite(FP, null).length, 0);
  });

  it("Außentreppe am Südeingang: Stufen à höchstens 15 cm, Lauf nach außen; Nordeingang braucht keine", () => {
    const w = { a: { x: 6, z: 5 }, b: { x: -6, z: 5 } }; // south wall (edge 2)
    const t = aussentreppeBedarf({ ...w, u: 6, breite_m: 1.1, schwelle_m: 0, umriss: FP, hoeheFn: fn });
    assert.ok(t.noetig);
    assert.ok(t.steigung_m <= AUSSENTREPPE.steigung_m + 1e-9);
    nahe(t.stufen * t.steigung_m, t.hoehe_m, 0.015); // riser rounded to mm, height to cm
    assert.equal(t.koerper.length, t.stufen); // landing + (n − 1) treads
    assert.ok(t.koerper.every((k) => k.ecken.every((p) => p.z >= 5 - 1e-9))); // all outside the south wall
    nahe(t.lauf_m, (t.stufen - 1) * 0.3, 1e-6);
    assert.equal(t.breite_m, 1.9);
    const n = aussentreppeBedarf({ a: { x: -6, z: -5 }, b: { x: 6, z: -5 }, u: 6, breite_m: 1.1, schwelle_m: 0, umriss: FP, hoeheFn: fn });
    assert.equal(n.noetig, false); assert.equal(n.stufen, 0); assert.ok(n.ueberSchwelle_m >= 0);
    assert.deepEqual(treppenStufen(0.6), { stufen: 4, steigung_m: 0.15 });
    assert.equal(aussentreppeBedarf({ ...w, u: 6, breite_m: 1.1, schwelle_m: 0, umriss: FP, hoeheFn: null }), null);
  });
});
