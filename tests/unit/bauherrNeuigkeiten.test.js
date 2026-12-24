// What a release changes for the client and the message about it (24.12.2026).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { empfaengerLesen, mailLink, nachrichtText, neuigkeit, neuigkeitenSammeln, neuigkeitenZeilen } from "@core/lib/bauherrNeuigkeiten.js";
import { projektionAus } from "@core/lib/bauherrProjektion.js";

const dok = { project_id: "p", titel: "Lageplan.pdf", kategorie: "plan", datum: "2026-12-24" };
const schritt = (/** @type {object} */ w) => projektionAus("BauherrBemusterung", "Bemusterung", { id: "b", project_id: "p", schritt: true, gegenstand: "Statik", stand: "schaetzung", kurz: "Kurz", kosten_brutto: 100, ...w });

describe("bauherrNeuigkeiten", () => {
  it("new, changed, unchanged; storage name and key order are no news", () => {
    assert.deepEqual(neuigkeit("BauherrDokument", "d1", null, dok), { schluessel: "BauherrDokument:d1", neu: true, titel: "Lageplan", art: "dokument" });
    assert.equal(neuigkeit("BauherrDokument", "d1", { ...dok, datei: "alt.pdf", freigegeben: true, id: "x" }, { ...dok, datei: "neu.pdf" }), null);
    assert.equal(neuigkeit("BauherrDokument", "d1", dok, { ...dok, datum: "2026-12-25" })?.neu, false);
    const p = schritt({});
    const umsortiert = { ...p, optionen: p.optionen.map((/** @type {object} */ o) => Object.fromEntries(Object.entries(o).reverse())) };
    assert.equal(neuigkeit("BauherrBemusterung", "b", umsortiert, p), null);
    assert.equal(neuigkeit("BauherrBemusterung", "b", p, schritt({ kosten_brutto: 200 }))?.art, "schritt");
    assert.equal(neuigkeit("BauherrProjekt", "p", null, { name: "Haus" }), null);
  });
  it("a withdrawn field is a change", () => {
    const { kategorie, ...ohne } = dok;
    assert.ok(kategorie && neuigkeit("BauherrDokument", "d1", dok, ohne));
  });
  it("collects over several releases: one entry per row, new stays new", () => {
    const neu = /** @type {any} */ (neuigkeit("BauherrDokument", "d1", null, dok));
    const spaeter = /** @type {any} */ (neuigkeit("BauherrDokument", "d1", dok, { ...dok, titel: "Lageplan 2.pdf" }));
    assert.deepEqual(neuigkeitenSammeln([neu], [spaeter]), [{ ...spaeter, neu: true }]);
  });
  it("sentences: timeline once, pictures counted", () => {
    const n = (/** @type {any} */ art, /** @type {string} */ s, neu = true) => ({ schluessel: s, art, neu, titel: s });
    assert.deepEqual(neuigkeitenZeilen([n("foto", "a"), n("foto", "b"), n("dokument", "Lageplan"), n("phase", "x"), n("phase", "y"), n("schritt", "Statik", false)]), [
      "Der Zeitstrahl zeigt, wo wir stehen und was die nächsten Meilensteine sind.", "Schritt aktualisiert: Statik", "Neues Dokument: Lageplan", "2 neue Bilder",
    ]);
  });
  it("tone follows the greeting, long lists are cut", () => {
    const viele = Array.from({ length: 14 }, (_, i) => /** @type {any} */ ({ schluessel: String(i), art: "dokument", neu: true, titel: `D${i}` }));
    const e = nachrichtText({ neuigkeiten: viele, hinweis: "Liebe Familie Muster,\nschön, dass ihr da seid.", projekt: "Haus", link: "https://x.test" });
    assert.match(e.text, /^Liebe Familie Muster,\n\neuer Haus ist jetzt auf dem neuesten Stand\./);
    assert.match(e.text, /und 5 weitere Neuigkeiten/);
    assert.equal((e.text.match(/^- /gm) || []).length, 10);
    assert.match(nachrichtText({ neuigkeiten: [], hinweis: "", link: "l" }).text, /^Guten Tag,\n\nIhr Haus ist/);
    assert.match(nachrichtText({ neuigkeiten: [], hinweis: "Hallo Max,\nhier ist dein Haus.", link: "l" }).text, /\ndein Haus ist/);
  });
  it("recipients and mail link", () => {
    assert.deepEqual(empfaengerLesen("a@example.com; b@example.org, kein, a@example.com"), ["a@example.com", "b@example.org"]);
    assert.equal(mailLink(["a@example.com", "b@example.org"], "Neu & gut", "Zeile\nzwei"), "mailto:a@example.com,b@example.org?subject=Neu%20%26%20gut&body=Zeile%0D%0Azwei");
  });
});
