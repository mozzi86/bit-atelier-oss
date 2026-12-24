// Plan 2030 C3: release package — allow-list of fields, terms in both directions, tampering and expiry visible, NDA refused.
import { it } from "node:test";
import assert from "node:assert/strict";
import { inhaltAus, paketBauen, paketPruefen } from "@core/lib/datenraum/freigabePaket.js";

const bedingungen = { zweck: "planung", bis: "2027-01-31", weitergabe: false, bearbeiten: true };
const o = (mehr = {}) => ({ art: "lv", inhalt: [{ oz: "1", quantity: 2 }], projekt: { name: "Haus Muster" }, anbieter: "Büro Beispiel", empfaenger: "Partner", id: "00000000-0000-4000-8000-000000000001", jetzt: "2026-12-22T10:00:00.000Z", bedingungen, ...mehr });

it("only allowed fields leave: no prices by default, no internal layers, nothing without data", () => {
  const positionen = [{ id: "x", project_id: "p", oz: "1", title: "A", quantity: 2, unit_price: 99, handeingabe_grund: "intern" }];
  assert.deepEqual(inhaltAus("lv", { positionen }), [{ oz: "1", title: "A", quantity: 2 }]);
  assert.equal(inhaltAus("lv", { positionen }, { mitPreisen: true })[0].unit_price, 99);
  assert.deepEqual(inhaltAus("modellstand", { modell: { id: "m", project_id: "p", footprintM: [], kollision_layer: {}, lieferung_layer: {} } }), { footprintM: [] });
  assert.equal(inhaltAus("modellstand", { modell: { storeys: 2 } }), null);
  assert.equal(inhaltAus("pruefbericht", {}), null);
});

it("terms survive the file; a change of the content and the end of the term show as warnings", async () => {
  const p = JSON.parse(JSON.stringify(await paketBauen(o())));
  const r = await paketPruefen(p, "2027-01-31");
  assert.deepEqual([r.anbieter, r.empfaenger, r.zweck, r.bis, r.bearbeiten, r.weitergabe], ["Büro Beispiel", "Partner", "planung", "2027-01-31", true, false]);
  assert.deepEqual(r.pruefung.map((x) => x.stufe), ["pass", "pass"]);
  p.inhalt[0].quantity = 3;
  assert.deepEqual((await paketPruefen(p, "2027-02-01")).pruefung.map((x) => x.stufe), ["warn", "warn"]);
  await assert.rejects(paketPruefen({ a: 1 }, "2027-01-01"), /kein Freigabepaket/);
});

it("refuses NDA projects, missing data, recipient, sender and a date in the past", async () => {
  await assert.rejects(paketBauen(o({ projekt: { nda: true } })), /NDA/);
  await assert.rejects(paketBauen(o({ inhalt: null })), /keine Daten/);
  await assert.rejects(paketBauen(o({ empfaenger: " " })), /Empfänger/);
  await assert.rejects(paketBauen(o({ anbieter: "" })), /Büroname/);
  await assert.rejects(paketBauen(o({ bedingungen: { ...bedingungen, bis: "2026-12-21" } })), /heute oder später/);
});
