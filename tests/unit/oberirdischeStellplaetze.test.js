// Plan 2030 A5 — above-ground parking test fit.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EN } from "@core/lib/i18nTeile/plan-2030-d.js";
import { oberirdischeStellplaetze } from "../../packages/nova-designer/src/lib/oberirdischeStellplaetze.js";

describe("oberirdischeStellplaetze", () => {
  it("one two-sided module 30 × 16 m: 12 slots, 2 trees per side", () => {
    const r = oberirdischeStellplaetze({ laenge_m: 30, breite_m: 16, weAnzahl: 10, kfzSchluessel: 1 });
    assert.equal(r.reihen.length, 1);
    assert.equal(r.stellplaetze, 20);
    assert.equal(r.baeume, 4);
    assert.equal(r.nachweis.status, "pass");
  });
  it("rest of 11 m adds a one-sided row, blocked strip shortens rows", () => {
    const r = oberirdischeStellplaetze({ laenge_m: 30, breite_m: 27, sperr_m: 5, baumAlle: 0 });
    assert.deepEqual(r.reihen.map((x) => x.seiten), [2, 1]);
    assert.equal(r.stellplaetze, 30);
  });
  it("too narrow: no row, a hint, demand not met", () => {
    const r = oberirdischeStellplaetze({ laenge_m: 30, breite_m: 8, weAnzahl: 4, kfzSchluessel: 1 });
    assert.equal(r.stellplaetze, 0);
    assert.equal(r.nachweis.status, "warn");
    assert.ok(r.hinweise.length);
  });
  it("hints are templates with values and have an English text (finding Q-7)", () => {
    const [rest] = oberirdischeStellplaetze({ laenge_m: 30, breite_m: 20 }).hinweise, schmal = oberirdischeStellplaetze({ laenge_m: 30, breite_m: 8 }).hinweise.find((h) => /schmaler/.test(h.text));
    assert.deepEqual([rest.werte, schmal.werte], [{ m: "4,00" }, { m: "11,00" }]);
    for (const h of [rest, schmal]) assert.match(EN[h.text] || "", /\{m\} m/, h.text);
    const planer = readFileSync(new URL("../../packages/nova-designer/src/components/TiefgaragenPlaner.jsx", import.meta.url), "utf8");
    assert.match(planer, /oben\.hinweise\.map\(\(h\) => [^\n]*t\(h\.text\)/, "the planner translates them");
  });
});
