// Plan 2030 B1 — functional tender: requirements from the project, scoring matrix, print.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { anforderungenAbgleichen, anforderungenAus, angebotspreis, kostenPunkte, KRITERIEN, lccAngebot, leistungsprogrammHtml, wertungsmatrix } from "@ava/lib/leistungsprogramm.js";
import { bidTotal } from "@ava/components/avaUtils.js";

const items = [{ use: "buero", area: 25, count: 80, raumbuch: { boden: "Linoleum", lichte_hoehe_m: 2.75 } }, { use: "wohnen", area: 70, count: 0 }];
const specs = [{ name: "Wände mit Feuerwiderstand", hinweise: "FireRating angeben" }, { name: " " }];

describe("requirements", () => {
  it("come from space programme, room book and IDS rules", () => {
    const a = anforderungenAus({ items, specs });
    assert.deepEqual(a.map((x) => x.bereich), ["raum", "qualitaet", "modell"]);
    assert.match(a[0].text, /80 × Arbeitsplatz mit je 25 m² \(zusammen 2\.000 m²\), lichte Höhe mindestens 2,75 m/);
    assert.equal(a[2].text, "FireRating angeben");
    assert.deepEqual(anforderungenAus({ items: null, specs: undefined }), []);
  });
  it("a second run renews stale texts, keeps changed and own ones", () => {
    const alt = anforderungenAus({ items, specs });
    alt[1] = { ...alt[1], text: "Kautschuk" };
    const neu = anforderungenAbgleichen([...alt, { id: "e", bereich: "eigen", titel: "X", text: "Y" }], anforderungenAus({ items: [{ ...items[0], count: 90 }], specs }));
    assert.match(neu[0].text, /^90 ×/);
    assert.equal(neu[1].text, "Kautschuk");
    assert.equal(neu.at(-1)?.id, "e");
    assert.equal(neu.length, 4);
  });
});

describe("taking the requirements over again (finding B1-2)", () => {
  const holen = (alt, items) => anforderungenAbgleichen(alt, anforderungenAus({ items, specs: [] }));
  const A = { name: "Raum A", use: "buero", area: 20, count: 1 }, B = { name: "Raum B", use: "buero", area: 30, count: 1 };
  const aendern = (l, i) => l.map((a, k) => (k === i ? { ...a, text: "von Hand" } : a));
  const kurz = (l) => l.map((a) => [a.titel, a.text === "von Hand" ? "Hand" : a.text.match(/je ([\d,]+)/)?.[1], !!a.ohne_quelle]);

  it("a deleted room does not push the next one out; its changed text stays, marked", () => {
    const alt = aendern(anforderungenAus({ items: [A, B], specs: [] }), 0);
    const neu = holen(alt, [B]);
    assert.deepEqual(kurz(neu), [["Raum B", "30", false], ["Raum A", "Hand", true]]);
    assert.equal(new Set(neu.map((a) => a.id)).size, 2, "ids stay unique, the card edits by id");
    assert.deepEqual(holen(neu, [B]), neu, "a third run changes nothing");
    assert.deepEqual(kurz(holen(neu, [A, B])), [["Raum A", "Hand", false], ["Raum B", "30", false]], "the room is back");
  });
  it("unnamed rooms of one use: the remaining one is never lost", () => {
    const w = (area) => ({ use: "wohnen", area, count: 4 });
    const alt = aendern(anforderungenAus({ items: [w(70), w(50)], specs: [] }), 0);
    assert.deepEqual(kurz(holen(alt, [w(50)])).map(([, x, o]) => [x, o]), [["50", false], ["Hand", true]]);
    assert.deepEqual(kurz(holen(alt, [w(50), w(90)])).map(([, x, o]) => [x, o]), [["50", false], ["90", false], ["Hand", true]]);
    assert.deepEqual(kurz(holen(alt, [w(50), w(70)])).map(([, x, o]) => [x, o]), [["50", false], ["Hand", false]], "moved, not lost");
  });
  it("records stored without `quelle` keep their changed texts; an edited title does not break the link", () => {
    const alt = aendern(anforderungenAus({ items: [A, B], specs: [] }), 0);
    const frueher = alt.map(({ quelle: _q, ...a }) => a);
    assert.deepEqual(kurz(holen(frueher, [A, B])), [["Raum A", "Hand", false], ["Raum B", "30", false]]);
    const umbenannt = alt.map((a, i) => (i ? a : { ...a, titel: "Empfang" }));
    assert.deepEqual(kurz(holen(umbenannt, [{ ...A, area: 25 }, B])), [["Empfang", "Hand", false], ["Raum B", "30", false]]);
  });
});

describe("scoring", () => {
  const positionen = [{ id: "p1", quantity: 10 }, { id: "p2", quantity: 1 }];
  it("price: all positions, or the bidder's total without a LV, never a partly priced offer", () => {
    assert.equal(angebotspreis({ line_items: [{ position_id: "p1", unit_price: 5 }, { position_id: "p2", unit_price: 7 }] }, positionen), 57);
    assert.equal(angebotspreis({ line_items: [{ position_id: "p1", unit_price: 5 }], angebotssumme_bieter: 99 }, positionen), null);
    assert.equal(angebotspreis({ angebotssumme_bieter: 99 }, []), 99);
  });
  it("a contingency item is priced but never part of the offer price, so it cannot turn the ranking (finding B1-1)", () => {
    const lv = [{ id: "n", quantity: 10 }, { id: "b", quantity: 100, kennz: "Bedarfsposition" }];
    const bid = (id, n, b) => ({ id, tender_id: "t", bidder_name: id, line_items: [{ position_id: "n", unit_price: n }, { position_id: "b", unit_price: b }] });
    const bids = [bid("a", 1000, 100), bid("b", 1200, 10)];
    assert.deepEqual(bids.map((x) => angebotspreis(x, lv)), [10000, 12000]);
    assert.deepEqual(bids.map((x) => bidTotal(x, lv)), [10000, 12000], "the Preisspiegel names the same sum");
    const gewichte = Object.fromEntries(KRITERIEN.map((k) => [k.id, k.id === "preis" ? 100 : 0]));
    const m = wertungsmatrix({ tender: { id: "t", position_ids: ["n", "b"], leistungsprogramm: { gewichte } }, bids, positionen: lv });
    assert.deepEqual(m.zeilen.map((z) => [z.bid_id, z.rang]), [["a", 1], ["b", 2]]);
    assert.equal(angebotspreis(bids[0], [lv[1]]), null, "contingency items only: no price, not the cheapest offer");
  });
  it("points: lowest 10, one and a half times 5, double and more 0", () => {
    assert.deepEqual([100, 150, 200, 500].map((v) => kostenPunkte(v, 100)), [10, 5, 0, 0]);
  });
  it("life-cycle costs discount the operating costs", () => {
    const l = lccAngebot(1000, 10, 50);
    assert.ok(l > 1400 && l < 1500, String(l)); // 50 years at +2 % / −2.5 % ≈ 44 annual costs
    assert.equal(lccAngebot(1000, null, 50), null);
  });
  const voll = { qualitaet_punkte: 8, betrieb_eur_a: 1000, bauzeit_wochen: 50, gwp_t: 400, klima_punkte: 5 };
  const tender = { id: "t", position_ids: [], leistungsprogramm: { werte: { a: voll, b: { ...voll, bauzeit_wochen: 75, qualitaet_punkte: 12 }, c: {} } } };
  const bids = [["a", 100000], ["b", 100000], ["c", 50000]].map(([id, s]) => ({ id, tender_id: "t", bidder_name: id, angebotssumme_bieter: s }));
  it("ranks complete offers only and names what is missing", () => {
    const m = wertungsmatrix({ tender, bids, positionen: [] });
    assert.equal(m.gewichtSumme, 100);
    const c = m.zeilen.find((z) => z.bid_id === "c");
    assert.equal(c?.rang, null); assert.equal(c?.summe, null); assert.ok(c?.fehlt.includes("Bauzeit"));
    assert.equal(m.zeilen.find((z) => z.bid_id === "b")?.punkte.qualitaet, 10, "points are capped");
    assert.deepEqual(m.zeilen.filter((z) => z.rang).map((z) => z.rang), [1, 2]);
  });
  it("a criterion with weight 0 is not required; wrong weight sum is flagged", () => {
    const nur = Object.fromEntries(KRITERIEN.map((k) => [k.id, k.id === "preis" ? 60 : 0]));
    const m = wertungsmatrix({ tender: { ...tender, leistungsprogramm: { gewichte: nur } }, bids, positionen: [] });
    assert.equal(m.zeilen[0].bid_id, "c"); assert.equal(m.zeilen[0].summe, 10);
    assert.ok(m.hinweise.includes("Die Gewichte ergeben nicht 100 %."));
  });
  it("print names method and weights, escapes text and never shows offers", () => {
    const h = leistungsprogrammHtml({ tender: { ...tender, name: "<b>", leistungsprogramm: { ...tender.leistungsprogramm, anforderungen: anforderungenAus({ items, specs }) } }, projekt: { name: "P" }, stand: "1.1.2030" });
    assert.ok(h.includes("VOB/A § 7c") && h.includes("40 %") && h.includes("&lt;b&gt;") && !h.includes("100.000"));
  });
});
