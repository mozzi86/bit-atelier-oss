// Unit tests for the tab "Bauteilzeichnungen" (15.12.2026): geometry and price core (@core/lib/bauteil/bauteilZeichnung.js), sheet
// layout (bauteilBlatt.js) and the vector PDF (@designer/lib/bauteilBlattPdf.js). Reference values: the standard sizes of the object
// templates (objektVorlagen.js) and assumed office values — double carport 6,00 × 6,00 with 6 posts, single
// 3,20 × 6,00; stove with safety package 1.500 € psch; fence 2,50-m fields with a 1,00-m garden gate. No project data.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EN } from "@core/lib/i18nTeile/plan-2030-d.js";
import {
  BAUTEIL_ARTEN, UST_SATZ, neuesBlatt, wirksameParameter, wirksameSaetze, koerper, preis, beschreibung, hinweise, zaunTeilung,
  massText, grenzenAusParzelle, badluefterAusRaeumen, schraenkeAusMoebel, schrankAusMoebel, blattAusVorlage, mitSicherheitspaket,
  carportBreiteStandard, variantenKopie, lvPositionAusBlatt, mitLvPosition,
} from "@core/lib/bauteil/bauteilZeichnung.js";
import { EN as EN_BAUTEIL } from "@core/lib/i18nTeile/bauteilzeichnungen.js";
import { blattLayout, vergleichLayout, ansichten, isoReihenfolge, wrapText, BLATT_FORMATE } from "@core/lib/bauteil/bauteilBlatt.js";
import { GRUNDBESTAND } from "@core/lib/bauteil/objektVorlagen.js";
import { bauteilBlattPdf, winAnsi } from "@designer/lib/bauteilBlattPdf.js";

const blatt = (/** @type {any} */ art, /** @type {any} */ parameter = {}, mehr = {}) => ({ ...neuesBlatt(art, { id: "t" }), parameter, ...mehr });
const nah = (/** @type {number} */ a, /** @type {number} */ b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

describe("geometry", () => {
  it("double carport: 6 posts (3 per side above 5 m depth), roof with overhang on top of the posts", () => {
    const k = koerper(blatt("carport"));
    const pfosten = k.boxen.filter((b) => !b.rolle && b.x1 - b.x0 < 0.2);
    assert.equal(pfosten.length, 6);
    const dach = k.boxen.find((b) => b.rolle === "dach");
    assert.ok(dach);
    nah(dach.x1 - dach.x0, 6.3); nah(dach.y1 - dach.y0, 6.3); nah(dach.z1, 2.6);
    for (const p of pfosten) nah(p.z1, dach.z0);
    // cars only as scale figures, one per space
    assert.equal(k.boxen.filter((b) => b.rolle === "figur").length, 4);
  });

  it("single carport: standard width 3,20, 2 rows of posts; short depth → 2 posts per side", () => {
    assert.equal(carportBreiteStandard(1), 3.2);
    assert.equal(carportBreiteStandard(2), 6.0);
    const k = koerper(blatt("carport", { stellplaetze: 1, breite: 3.2, tiefe: 5 }));
    assert.equal(k.boxen.filter((b) => !b.rolle && b.x1 - b.x0 < 0.2).length, 4);
  });

  it("carport boundary: dimension from the roof edge to the boundary equals the distance", () => {
    for (const seite of ["vorn", "hinten", "links", "rechts"]) {
      const k = koerper(blatt("carport", { grenze_seite: seite, grenzabstand: 2.5 }));
      const m = k.grundriss.masse.find((x) => String(x.text).endsWith("Grenze"));
      assert.ok(m, seite);
      nah(Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]), 2.5);
    }
  });

  it("cupboard: compartments chain adds up to the width; doors drawn on the front face", () => {
    const k = koerper(blatt("schrank", { breite: 3.0, faecher: 5 }));
    const kette = k.grundriss.masse.filter((m) => m.ebene === 1 && m.seite === "unten");
    assert.equal(kette.length, 5);
    nah(kette.reduce((a, m) => a + (m.b[0] - m.a[0]), 0), 3.0);
    const korpus = k.boxen.find((b) => b.details?.length);
    assert.ok(korpus.details.every((d) => d.a[1] === 0.6 && d.b[1] === 0.6), "door lines lie on the front (+y) face");
  });

  it("open shelf: side panels + shelves (top, bottom and inner) per compartment", () => {
    const k = koerper(blatt("schrank", { offen: true, faecher: 2, boeden: 3, wand: false }));
    const seiten = k.boxen.filter((b) => b.x1 - b.x0 < 0.03 && b.z1 - b.z0 > 1);
    const boeden = k.boxen.filter((b) => b.z1 - b.z0 < 0.03);
    assert.equal(seiten.length, 3);
    assert.equal(boeden.length, 2 * (3 + 2));
  });

  it("stove: safety package only with bathroom fans (auto) or by choice; tiled stove and wood stove differ in size", () => {
    const ohne = koerper(blatt("ofen", { variante: "kachelofen" }));
    const mit = koerper(blatt("ofen", { variante: "kachelofen", badluefter: true }));
    assert.equal(ohne.texte3d.some((x) => /Unterdruckwächter/.test(x.text)), false);
    assert.equal(mit.texte3d.some((x) => /Unterdruckwächter/.test(x.text)), true);
    assert.equal(mitSicherheitspaket({ badluefter: true, sicherheit: "nein" }), false);
    assert.equal(mitSicherheitspaket({ badluefter: false, sicherheit: "ja" }), true);
    assert.equal(wirksameParameter(blatt("ofen", { variante: "kaminofen" })).breite, 0.56);
    assert.equal(wirksameParameter(blatt("ofen", { variante: "kachelofen" })).breite, 1.0);
  });

  it("fence: fields and gate cover the run without gaps; posts at every joint", () => {
    const p = wirksameParameter(blatt("zaun", { laenge: 20, feldbreite: 2.5, tor_breite: 1.0 }));
    const { felder, tor, pfosten } = zaunTeilung(p);
    assert.ok(tor);
    const teile = [...felder, tor].sort((a, b) => a.x0 - b.x0);
    nah(teile[0].x0, 0); nah(teile[teile.length - 1].x1, 20);
    for (let i = 1; i < teile.length; i++) nah(teile[i].x0, teile[i - 1].x1, 1e-9);
    assert.ok(felder.every((f) => f.x1 - f.x0 <= 2.5 + 1e-9));
    assert.equal(pfosten.length, teile.length + 1);
    // the gate sits on the field grid: 7,50 = 3 full fields before it
    nah(tor.x0, 7.5);
  });

  it("fence along a boundary takes the boundary length", () => {
    const p = wirksameParameter(blatt("zaun", { laenge: 5, grenze: { nr: 1, name: "Nordgrenze", laenge: 30.5 } }));
    assert.equal(p.laenge, 30.5);
    assert.match(beschreibung(blatt("zaun", { grenze: { nr: 1, name: "Nordgrenze", laenge: 30.5 } }))[0], /entlang Nordgrenze/);
  });
});

describe("price", () => {
  it("net from unit rates, gross = net × 1,19", () => {
    assert.equal(UST_SATZ, 0.19);
    for (const art of BAUTEIL_ARTEN) {
      const pr = preis(blatt(art));
      nah(pr.netto, pr.posten.reduce((a, x) => a + x.netto, 0), 0.01);
      nah(pr.brutto, pr.netto * 1.19, 0.011);
      assert.equal(pr.quelle, "saetze");
    }
  });

  it("standard sizes land near the object template prices (calibration)", () => {
    const doppel = preis(blatt("carport")).netto;          // template 14.000
    const einzel = preis(blatt("carport", { stellplaetze: 1, breite: 3.2 })).netto;   // template 8.000
    const schrank = preis(blatt("schrank")).netto;         // template 6.400
    assert.ok(Math.abs(doppel - 14000) / 14000 < 0.1, String(doppel));
    assert.ok(Math.abs(einzel - 8000) / 8000 < 0.05, String(einzel));
    assert.ok(Math.abs(schrank - 6400) / 6400 < 0.05, String(schrank));
    // carport roof: (6,00 + 2 × 0,15)² = 39,69 m² × 300 + 6 posts × 250
    assert.equal(doppel, 39.69 * 300 + 6 * 250);
  });

  it("stove: safety package 1.500 € psch only with bathroom fans; chimney per metre", () => {
    const ohne = preis(blatt("ofen", { variante: "kachelofen", schornstein: "vorhanden" }));
    const mit = preis(blatt("ofen", { variante: "kachelofen", schornstein: "vorhanden", badluefter: true }));
    assert.equal(ohne.netto, 14000);
    assert.equal(mit.netto, 15500);
    const neu = preis(blatt("ofen", { variante: "kaminofen", schornstein_laenge: 6 }));
    assert.equal(neu.netto, 4500 + 300 + 6 * 750);
  });

  it("fence: metres without the gate + gate; drive gate above 1,50 m costs more", () => {
    const pr = preis(blatt("zaun", { laenge: 20, tor_breite: 1.0 }));
    assert.equal(pr.netto, 19 * 85 + 900);
    assert.equal(wirksameSaetze(blatt("zaun", { tor_breite: 3.5 })).tor_st, 2500);
  });

  it("edited unit rates override the defaults; invalid ones are ignored", () => {
    const pr = preis(blatt("carport", {}, { saetze: { dach_m2: 400, pfosten_st: -5 } }));
    assert.equal(pr.netto, 39.69 * 400 + 6 * 250);
  });

  it("linked LV position replaces the main items, extras stay; missing position falls back", () => {
    const lv = [{ id: "p1", oz: "040.04", short_text: "Kachelofen", unit: "St", quantity: 1, unit_price: 12000 }];
    const b = blatt("ofen", { variante: "kachelofen", schornstein: "vorhanden", badluefter: true }, { lv_id: "p1" });
    const pr = preis(b, lv);
    assert.equal(pr.quelle, "lv");
    assert.equal(pr.lv?.oz, "040.04");
    assert.equal(pr.netto, 12000 + 1500);
    const weg = preis({ ...b, lv_id: "gibtsnicht" }, lv);
    assert.equal(weg.fehlt_lv, true);
    assert.equal(weg.netto, 15500);
  });
});

describe("checks and spec", () => {
  it("warns about bathroom fans without safety device (MFeuV § 4) and long border carports", () => {
    assert.ok(hinweise(blatt("ofen", { badluefter: true, sicherheit: "nein" })).some((h) => h.stufe === "warn" && /MFeuV/.test(h.text)));
    assert.ok(hinweise(blatt("carport", { stellplaetze: 3, breite: 9.5, grenze_seite: "hinten", grenzabstand: 0 })).some((h) => /9 m/.test(h.text)));
    assert.equal(hinweise(blatt("carport", { grenze_seite: "hinten", grenzabstand: 4 })).length, 0);
  });

  it("every check has an English text and the tab translates it (finding Q-7)", () => {
    const alle = [
      blatt("carport", { stellplaetze: 3, breite: 9.5, grenze_seite: "hinten", grenzabstand: 0 }), blatt("carport", { grenze_seite: "vorn", grenzabstand: 1 }),
      blatt("ofen", { badluefter: true, sicherheit: "nein" }), blatt("ofen", { badluefter: false }), blatt("zaun", { hoehe: 1.8 }), blatt("schrank", { breite: 2.4, faecher: 2 }),
    ].flatMap((b) => hinweise(b).map((h) => h.text));
    assert.equal(new Set(alle).size, 6, "all six checks");
    for (const text of alle) assert.ok(EN[text], text);
    const reiter = readFileSync(new URL("../../packages/nova-designer/src/components/BauteilZeichnungen.jsx", import.meta.url), "utf8");
    assert.match(reiter, /layout\.hinweise\.map\([^\n]*\{t\(h\.text\)\}/);
  });

  it("spec text names the size; the note is appended", () => {
    const z = beschreibung(blatt("schrank", {}, { notiz: "Innen zwei Kleiderstangen." }));
    assert.match(z[0], /2,40 × 0,60 × 2,40 m/);
    assert.equal(z[z.length - 1], "Innen zwei Kleiderstangen.");
    assert.equal(massText(30.5), "30,50");
  });
});

describe("sources", () => {
  it("parcel edges: lengths in metres and compass side of the outer normal (north up)", () => {
    // 30 × 20 m rectangle, 0,5 m per pixel, points clockwise on screen
    const g = grenzenAusParzelle({ m_per_px: 0.5, points: [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 40 }, { x: 0, y: 40 }] });
    assert.deepEqual(g.map((x) => [x.name, x.laenge]), [["Nordgrenze", 30], ["Ostgrenze", 20], ["Südgrenze", 30], ["Westgrenze", 20]]);
    // counter-clockwise gives the same sides
    const gg = grenzenAusParzelle({ m_per_px: 0.5, points: [[0, 0], [0, 40], [60, 40], [60, 0]] });
    assert.deepEqual(gg.map((x) => x.name), ["Westgrenze", "Südgrenze", "Ostgrenze", "Nordgrenze"]);
    assert.deepEqual(grenzenAusParzelle(null), []);
  });

  it("bath / WC rooms counted from names", () => {
    assert.equal(badluefterAusRaeumen([{ name: "Bad OG" }, { name: "Gäste-WC" }, { name: "Badezimmer" }, { name: "Wohnen" }, { name: "Abstellraum" }]), 3);
  });
  it("compound room names count, words that only contain 'bad' do not (finding A-5)", () => {
    for (const name of ["Kinderbad", "Gästebad", "Elternbad", "Hauptbad", "Masterbad", "Duschbad", "Baderaum", "Bad 2", "Gästetoilette", "GästeWC", "Eltern-WC", "WCs", "Damen-WCs", "Badbereich", "Badvorraum", "Badflur", "Badstudio"]) assert.equal(badluefterAusRaeumen([{ name }]), 1, name);
    for (const name of ["Badminton", "Badmintonhalle", "Schwimmbadtechnik", "Wohnen", ""]) assert.equal(badluefterAusRaeumen([{ name }]), 0, name);
  });

  it("cupboards from the project furniture: own types and placed wardrobes, no fridges", () => {
    const typen = [
      { id: "schrank_200", name: "Kleiderschrank 4 × 50", b: 2.0, t: 0.6 },
      { id: "kuehlschrank", name: "Kühlschrank", b: 0.6, t: 0.6 },
      { id: "eigen-schrank-300x60", name: "Einbauschrank Flur", b: 3.0, t: 0.6 },
      { id: "sofa_3", name: "Sofa", b: 2.2, t: 0.9 },
    ];
    const moeb = { "guid:a": [{ typ: "schrank_200" }, { typ: "kuehlschrank" }, { typ: "sofa_3" }], "guid:b": [{ typ: "schrank_200" }] };
    const s = schraenkeAusMoebel(moeb, typen, [{ id: "eigen-schrank-300x60" }]);
    assert.deepEqual(s.map((x) => [x.typ, x.anzahl, x.eigen]), [["eigen-schrank-300x60", 0, true], ["schrank_200", 2, false]]);
    const b = schrankAusMoebel(s[0], { id: "x" });
    assert.equal(b.parameter.breite, 3.0);
    assert.equal(b.parameter.faecher, 5);
    assert.equal(b.quelle, "moebel:eigen-schrank-300x60");
  });

  it("a placed piece with its own size (moebelMass.js) is its own entry at that size", () => {
    const typen = [{ id: "regal", name: "Regal", b: 1.0, t: 0.4 }];
    const s = schraenkeAusMoebel({ r: [{ typ: "regal" }, { typ: "regal", b: 1.15, t: "0,3" }, { typ: "regal", b: 99 }] }, typen);
    assert.deepEqual(s.map((x) => [x.b, x.t, x.anzahl, x.eigenesMass]), [[1, 0.4, 2, false], [1.15, 0.3, 1, true]]);
  });

  it("every object template becomes a drawable sheet", () => {
    for (const v of GRUNDBESTAND) {
      const b = blattAusVorlage(v, { id: v.schluessel });
      assert.equal(b.art, v.art);
      const L = blattLayout(b);
      assert.ok(L.preis.netto > 0, v.schluessel);
    }
    assert.equal(wirksameParameter(blattAusVorlage(GRUNDBESTAND.find((v) => v.schluessel === "kaminofen"))).variante, "kaminofen");
  });
});

describe("drawing and layout", () => {
  it("isometric order: posts before the roof slab above them, the wall behind first", () => {
    const boxen = [
      { x0: -0.15, x1: 6.15, y0: -0.15, y1: 6.15, z0: 2.4, z1: 2.6 },   // roof
      { x0: 5.88, x1: 6, y0: 5.88, y1: 6, z0: 0, z1: 2.4 },              // front post
      { x0: -1, x1: 7, y0: -0.5, y1: -0.3, z0: 0, z1: 3 },               // wall behind
    ];
    const r = isoReihenfolge(boxen);
    assert.ok(r.indexOf(1) < r.indexOf(0), "post before roof");
    assert.equal(r[0], 2);
  });

  it("plan cuts at the cut height: posts filled bold, roof dashed above", () => {
    const v = ansichten(koerper(blatt("carport", { figuren: false })));
    const gestrichelt = v.grundriss.prims.filter((p) => p.t === "poly" && p.strich === "strich");
    const geschnitten = v.grundriss.prims.filter((p) => p.t === "poly" && p.breite === "dick");
    assert.equal(gestrichelt.length, 1);
    assert.equal(geschnitten.length, 6);
  });

  it("every type and format: all primitives on the sheet, plan and elevation at a standard scale", () => {
    for (const format of /** @type {const} */ (["A4", "A3"])) {
      for (const art of BAUTEIL_ARTEN) {
        for (const parameter of [{}, art === "ofen" ? { variante: "kaminofen", badluefter: true } : art === "zaun" ? { laenge: 75 } : { }]) {
          const L = blattLayout(blatt(art, parameter), { format, projekt: "Musterprojekt", datum: "15.12.2026" });
          assert.equal(L.breite, BLATT_FORMATE[format].breite);
          assert.ok([5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].includes(L.massstab));
          for (const p of L.prims) {
            const pts = p.t === "poly" ? p.pts : p.t === "linie" ? [p.a, p.b] : [p.p];
            for (const q of pts) assert.ok(q[0] >= 0 && q[0] <= L.breite && q[1] >= 0 && q[1] <= L.hoehe, `${art} ${format}: ${JSON.stringify(q)} ${p.t === "text" ? p.text : p.t}`);
          }
          const texte = L.prims.filter((p) => p.t === "text").map((p) => p.text);
          assert.ok(texte.includes("Brutto"));
          assert.ok(texte.some((t) => t === `Grundriss   M 1:${L.massstab}`));
        }
      }
    }
  });

  it("long fences (finding A-10): cut-out with break lines, everything on the sheet, real lengths in the dimensions", () => {
    for (const format of /** @type {const} */ (["A4", "A3"])) {
      for (const parameter of [{ laenge: 126 }, { laenge: 200 }, { laenge: 500 }, { laenge: 500, tor_breite: 0 }, { laenge: 500, tor_bei: 0 }, { laenge: 500, tor_bei: 499 }, { laenge: 500, feldbreite: 3.5, tor_breite: 8, hoehe: 2.5 }]) {
        const L = blattLayout(blatt("zaun", parameter), { format });
        const lage = `${format} ${JSON.stringify(parameter)}`;
        for (const p of L.prims) {
          const breite = p.t === "text" && !p.winkel ? p.text.length * p.groesse * 0.55 : 0;
          const links = p.t === "text" ? p.p[0] - (p.anker === "middle" ? breite / 2 : p.anker === "end" ? breite : 0) : 0;
          for (const q of p.t === "poly" ? p.pts : p.t === "linie" ? [p.a, p.b] : [[links, p.p[1]], [links + breite, p.p[1]]]) assert.ok(q[0] >= 0 && q[0] <= L.breite && q[1] >= 0 && q[1] <= L.hoehe, `${lage}: ${JSON.stringify(q)} ${p.t === "text" ? p.text : p.t}`);
        }
        const texte = L.prims.filter((p) => p.t === "text").map((p) => p.text);
        const ausschnitt = texte.some((t) => t.startsWith("Grundriss (Ausschnitt)"));
        assert.equal(ausschnitt, format === "A4" || parameter.laenge > 126, lage);
        if (ausschnitt) assert.ok(L.massstab <= 500, `${lage}: 1:${L.massstab}`);
        assert.equal(texte.filter((t) => t === massText(parameter.laenge)).length, 2, `${lage}: total length in plan and elevation`);
      }
    }
    assert.ok(!blattLayout(blatt("zaun", { laenge: 75 })).prims.some((p) => p.t === "text" && /Grundriss \(Ausschnitt/.test(p.text)), "a run that fits is drawn whole");
  });

  it("a carport plan at 1:200 or larger on A4, a cupboard at 1:50 or larger", () => {
    assert.ok(blattLayout(blatt("carport")).massstab <= 200);
    assert.ok(blattLayout(blatt("schrank")).massstab <= 50);
  });

  it("wrapText keeps words and respects the width", () => {
    const z = wrapText("eins zwei drei vier fünf sechs sieben", 20, 2.5);
    assert.ok(z.length > 1);
    assert.equal(z.join(" "), "eins zwei drei vier fünf sechs sieben");
  });
});

describe("PDF", () => {
  it("writes a one-page vector PDF with title and language", async () => {
    const L = blattLayout(blatt("ofen", { badluefter: true }), { format: "A3" });
    const bytes = await bauteilBlattPdf(L, { titel: "Kachelofen – Bauteilzeichnung" });
    assert.equal(String.fromCharCode(...bytes.slice(0, 5)), "%PDF-");
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 1);
    const { width, height } = doc.getPage(0).getSize();
    nah(width, 420 * 72 / 25.4, 0.01); nah(height, 297 * 72 / 25.4, 0.01);
    assert.equal(doc.getTitle(), "Kachelofen – Bauteilzeichnung");
  });

  it("winAnsi replaces signs Helvetica cannot draw", () => {
    assert.equal(winAnsi("≤ 1,25 m − ok € ×"), "<= 1,25 m - ok € ×");
    assert.equal(winAnsi("中"), "?");
  });
});

describe("A/B comparison sheet", () => {
  it("both variants side by side at the same scale, difference A − B net and gross", async () => {
    const { vergleichLayout } = await import("@core/lib/bauteil/bauteilBlatt.js");
    const A = { ...blatt("carport"), titel: "Doppelcarport" };
    const B = { ...blatt("carport", { stellplaetze: 1, breite: 3.2 }), id: "b", titel: "Einzelcarport" };
    for (const format of /** @type {const} */ (["A4", "A3"])) {
      const L = vergleichLayout(A, B, { format, projekt: "Musterprojekt", datum: "17.12.2026" });
      assert.equal(L.differenz.netto, Math.round((preis(A).netto - preis(B).netto) * 100) / 100);
      nah(L.differenz.brutto, L.preisA.brutto - L.preisB.brutto, 0.011);
      const texte = L.prims.filter((p) => p.t === "text").map((p) => p.text);
      assert.ok(texte.includes("Doppelcarport oder Einzelcarport"));
      assert.ok(texte.includes("Unterschied (Ersparnis mit B)"));
      assert.ok(texte.includes("A  Doppelcarport") && texte.includes("B  Einzelcarport"));
      for (const p of L.prims) {
        const pts = p.t === "poly" ? p.pts : p.t === "linie" ? [p.a, p.b] : [p.p];
        for (const q of pts) assert.ok(q[0] >= 0 && q[0] <= L.breite && q[1] >= 0 && q[1] <= L.hoehe, `${format}: ${JSON.stringify(q)}`);
      }
      // same scale: the roof edges (6,30 vs 3,50 m wide) keep their ratio on paper — compare the widest roof polygon of each half
      const dachBreite = (/** @type {number} */ x0, /** @type {number} */ x1) => Math.max(...L.prims.filter((p) => p.t === "poly" && p.ton === 0.72)
        .filter((p) => p.pts[0][0] >= x0 && p.pts[0][0] < x1).map((p) => Math.max(...p.pts.map((q) => q[0])) - Math.min(...p.pts.map((q) => q[0]))));
      const ba = dachBreite(0, L.breite / 2), bb = dachBreite(L.breite / 2, L.breite);
      // iso width of a roof = (w + d)·cos30 → (6,3 + 6,3) : (3,5 + 6,3)
      nah(ba / bb, 12.6 / 9.8, 0.01);
    }
  });

  it("B dearer than A reads as extra cost", async () => {
    const { vergleichLayout } = await import("@core/lib/bauteil/bauteilBlatt.js");
    const L = vergleichLayout(blatt("ofen", { variante: "kaminofen" }), { ...blatt("ofen", { variante: "kachelofen" }), id: "k" });
    assert.ok(L.differenz.netto < 0);
    assert.ok(L.prims.some((p) => p.t === "text" && p.text === "Unterschied (Mehrkosten mit B)"));
  });
});

describe("variant B of a sheet linked to the LV (finding A-6)", () => {
  const A = { ...blatt("schrank", { breite: 3.0 }), titel: "Schrank" };
  const pos = { id: "lv1", ...lvPositionAusBlatt(A, []) };
  const verknuepft = { ...A, lv_id: "lv1", vergleich_mit: "alt" };
  const schmal = (/** @type {any} */ b) => ({ ...b, parameter: { ...b.parameter, breite: 1.2 } });

  it("the copy leaves the LV link behind, so a smaller B is cheaper", () => {
    const B = schmal(variantenKopie(verknuepft, { id: "b", titel: "Schrank (Variante)" }));
    assert.deepEqual([B.id, B.titel, B.lv_id, B.vergleich_mit], ["b", "Schrank (Variante)", null, null]);
    assert.notEqual(B.parameter, verknuepft.parameter);
    const L = vergleichLayout(verknuepft, B, { lvPositionen: [pos] });
    assert.equal(L.differenz.netto, preis(A).netto - preis(B).netto);
    assert.ok(L.differenz.netto > 0);
    assert.match(L.hinweise.join(), /verschiedene Preisquellen/);
  });
  it("older copies with the same LV item: a warning on the tab and on the sheet, still on the paper", () => {
    for (const format of /** @type {const} */ (["A4", "A3"])) {
      const L = vergleichLayout(verknuepft, { ...schmal(verknuepft), id: "b" }, { format, lvPositionen: [pos] });
      assert.match(L.hinweise.join(), /dieselbe LV-Position/);
      const warnung = L.prims.filter((p) => p.t === "text" && p.warn);
      assert.ok(warnung.length > 0);
      const fuss = Math.max(...L.prims.filter((p) => p.t === "text").map((p) => p.p[1]));
      for (const p of L.prims) if (p.t === "text" && p.text.startsWith("Preise aus")) assert.ok(p.p[1] < fuss - 1, "above the footer line");
    }
    for (const h of [/dieselbe LV-Position/, /verschiedene Preisquellen/]) assert.ok(Object.keys(EN_BAUTEIL).some((k) => h.test(k)), "translated");
  });
  it("two unlinked sheets: no warning", () => {
    assert.deepEqual(vergleichLayout(A, { ...schmal(A), id: "b" }).hinweise, []);
  });
});

describe("LV link written after waiting for the server (finding A-11)", () => {
  it("keeps what was typed meanwhile and sets only the link", () => {
    const jetzt = { aktiv: "x", format: "A3", blaetter: [{ ...blatt("schrank"), id: "a", titel: "neu getippt" }, { ...blatt("zaun"), id: "b" }] };
    const nach = mitLvPosition(jetzt, "a", "lv7");
    assert.deepEqual([nach.blaetter[0].titel, nach.blaetter[0].lv_id, nach.aktiv, nach.format], ["neu getippt", "lv7", "x", "A3"]);
    assert.equal(nach.blaetter[1], jetzt.blaetter[1]);
  });
  it("a sheet deleted meanwhile, or the layer of another project: nothing is written", () => {
    const andere = { blaetter: [{ ...blatt("zaun"), id: "b" }] };
    assert.equal(mitLvPosition(andere, "a", "lv7"), andere);
    assert.equal(mitLvPosition(null, "a", "lv7"), null);
    const quelle = readFileSync(new URL("../../packages/nova-designer/src/components/BauteilZeichnungen.jsx", import.meta.url), "utf8");
    assert.match(quelle, /if \(projektRef\.current !== pid\) return;\s+setLv\(/, "the project is compared before the LV list and the sheet are written");
  });
});
