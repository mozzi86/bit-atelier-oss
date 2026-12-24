// 100-05 (Argon review 18.10.2026): outdated office catalogues (demolition under LB 040, no KG 212) are
// found and the update steps listed — never applied silently.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { katalogUpdateBefund, katalogUpdateSchritte } from "@core/lib/rules/katalogUpdate.js";
import { validiereKatalogZeile } from "@core/lib/rules/catalogs.js";
import { ALTE_ANNAHME_PUNKTE, ALTE_ANNAHME_REIHE } from "../../packages/nova-core/server/baupreisindex-daten.js";
import { catalogSeed } from "../../packages/nova-core/server/catalog-seed.js";

describe("100-05 Katalog-Update", () => {
  it("frischer Seed ist aktuell", () => {
    assert.equal(katalogUpdateBefund(catalogSeed()).faellig, false);
  });
  it("alter Katalog: LB 040 Abbruch wird zu 084 (Update), KG 212 wird ergänzt", () => {
    const alt = { StlbKatalog: [{ id: "s1", lb: "040", name: "Abbruch- und Rückbauarbeiten", einheit: "m3" }], Din276Katalog: [{ id: "d1", fassung: "2018", code: "311" }] };
    const b = katalogUpdateBefund(alt);
    assert.equal(b.faellig, true);
    const s = katalogUpdateSchritte(b);
    assert.deepEqual(s.map((x) => [x.entity, x.art]), [["StlbKatalog", "update"], ["Din276Katalog", "create"]]);
    assert.equal(s[0].daten.lb, "084");
    assert.equal(s[0].daten.einheit, "m3", "eigene Felder bleiben");
    assert.equal(s[1].daten.code, "212");
  });
  it("Projekt-Override zählt nicht als Bürostandard; LB 084 vorhanden → 040 nur gemeldet, nicht angefasst", () => {
    const k = { StlbKatalog: [{ id: "s1", lb: "040", name: "Abbruch" }, { id: "s2", lb: "084", name: "Abbruch" }], Din276Katalog: [{ code: "212", fassung: "2018" }] };
    const b = katalogUpdateBefund(k);
    assert.equal(b.alt040.length, 1);
    assert.deepEqual(katalogUpdateSchritte(b), []);
    const o = katalogUpdateBefund({ StlbKatalog: [{ id: "p", lb: "084", projekt_override_id: "x" }], Din276Katalog: [] });
    assert.equal(o.fehlt084, true);
  });
  // 23.12.2026: official price index series
  const ALT = { id: "a1", reihe: ALTE_ANNAHME_REIHE, assumed: true, punkte: ALTE_ANNAHME_PUNKTE.map((p) => ({ ...p })) };
  it("alte Installation: drei amtliche Reihen werden ergänzt, die alte Reihe wird nicht angefasst; zweiter Lauf leer", () => {
    const s = katalogUpdateSchritte(katalogUpdateBefund({ Preisindexreihe: [ALT] }));
    assert.deepEqual(s.map((x) => [x.entity, x.art, x.daten.index_art]), [["Preisindexreihe", "create", "wohngebaeude"], ["Preisindexreihe", "create", "buerogebaeude"], ["Preisindexreihe", "create", "gewerbe"]]);
    assert.ok(s.every((x) => x.id === undefined));
    const danach = { Preisindexreihe: [ALT, ...s.map((x, i) => ({ ...x.daten, id: `n${i}` }))] };
    assert.equal(katalogUpdateBefund(danach).faellig, false);
  });
  it("vom Büro geänderte alte Reihe bleibt; eigene Reihe mit index_art wird nicht verdoppelt; Projekt-Override zählt nicht", () => {
    const geaendert = { ...ALT, punkte: [{ periode: "2020-11", wert: 97 }] };
    const eigene = { id: "e", reihe: "Eigene", index_art: "gewerbe", punkte: [{ periode: "2026-08", wert: 100 }] };
    const k = { Preisindexreihe: [geaendert, eigene, { ...eigene, id: "o", index_art: "wohngebaeude", projekt_override_id: "p1" }] };
    assert.deepEqual(katalogUpdateSchritte(katalogUpdateBefund(k)).map((x) => x.daten.index_art), ["wohngebaeude", "buerogebaeude"]);
    assert.equal(k.Preisindexreihe[0].punkte[0].wert, 97);
  });
  it("Prüfung beim Speichern: Monat lesbar und einmalig, Wert > 0, ein Ist-Wert, Satz −20…+30 %, Herkunft Pflicht", () => {
    const seed = catalogSeed();
    const gut = seed.Preisindexreihe[0];
    const felder = (/** @type {any} */ zeile) => validiereKatalogZeile("Preisindexreihe", zeile, seed).fehler.map((f) => f.text).join(" | ");
    assert.equal(felder(gut), "");
    assert.equal(felder(ALT), "", "die alte Reihe bleibt speicherbar");
    assert.match(felder({ ...gut, punkte: [...gut.punkte, { periode: "11/2026", wert: 143 }] }), /nicht lesbar/);
    assert.match(felder({ ...gut, punkte: [...gut.punkte, { periode: "2026-08", wert: 143 }] }), /doppelt/);
    assert.match(felder({ ...gut, punkte: [...gut.punkte, { periode: "2026-11", wert: null }] }), /größer 0/);
    assert.match(felder({ ...gut, punkte: [] }), /mindestens ein Ist-Wert/);
    const rate = (/** @type {any} */ r) => ({ ...gut, szenarien: [{ key: "mittel", name: "mittel", raten: [{ ab_jahr: 2027, satz: 0.04, herkunft: "x", ...r }] }] });
    assert.equal(felder(rate({})), "");
    assert.match(felder(rate({ satz: 4.3 })), /−20 % und \+30 %/);
    assert.match(felder(rate({ herkunft: " " })), /Herkunft/);
    assert.match(felder(rate({ ab_jahr: null })), /ab Jahr/);
  });
  it("leere Kataloge (nicht geseedet) lösen nichts aus", () => {
    assert.equal(katalogUpdateBefund({}).faellig, false);
  });
});
