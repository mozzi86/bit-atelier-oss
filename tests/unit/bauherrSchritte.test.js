// The next steps of the client portal (24.12.2026): encoding in BauherrBemusterung without a migration, wording, gallery titles.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { istSchrittZeile, schrittFussnote, schrittKnopf, schrittLesen, SCHRITT_STAENDE, SCHRITT_VORLAGEN } from "@core/lib/bauherrSchritte.js";
import { istPhase, istPhaseZeile, PHASE_STAENDE, PHASEN_VORLAGEN, phaseLesen, phasenPunkteLesen, phasenPunkteSchreiben, zeitstrahl } from "@core/lib/bauherrZeitstrahl.js";
import { portalAufbereiten, projektionAus, rueckmeldungPruefen } from "@core/lib/bauherrProjektion.js";
import { blattTitel, istPlanDatei, planGruppe } from "../../src/components/bauherr/planBlaetter.js";

const quelle = {
  id: "b1", project_id: "p1", schritt: true, reihenfolge: 3, gegenstand: "Baugrundgutachten", stand: "schaetzung", kurz: "Kurz.", warum: "Warum.", danach: "Danach.",
  kosten_brutto: 1000, plan_titel: "Bohrpunkte.pdf", punkte: [{ name: "BS 1", text: "Bohrung" }, { name: "" }], notiz_intern: "geheim",
};

describe("bauherrSchritte", () => {
  it("round trip through the released projection, only whitelisted keys", () => {
    const p = projektionAus("BauherrBemusterung", "Bemusterung", quelle);
    assert.equal(istSchrittZeile(p), true);
    assert.equal(p.entscheidung_offen, true);
    assert.equal(JSON.stringify(p).includes("geheim"), false);
    assert.deepEqual(schrittLesen(p), {
      titel: "Baugrundgutachten", reihenfolge: 3, stand: "schaetzung", kurz: "Kurz.", warum: "Warum.", danach: "Danach.",
      kosten_brutto: 1000, kosten_titel: "Kosten", plan_titel: "Bohrpunkte.pdf", punkte: [{ name: "BS 1", text: "Bohrung" }],
    });
    assert.equal(rueckmeldungPruefen({ art: "freigabe" }, p).ok, true);
  });
  it("no price stays no price, zero stays zero; ordered steps ask for nothing", () => {
    assert.equal(schrittLesen(projektionAus("BauherrBemusterung", "Bemusterung", { ...quelle, kosten_brutto: null })).kosten_brutto, null);
    assert.equal(schrittLesen(projektionAus("BauherrBemusterung", "Bemusterung", { ...quelle, kosten_brutto: 0 })).kosten_brutto, 0);
    const p = projektionAus("BauherrBemusterung", "Bemusterung", { ...quelle, stand: "beauftragt" });
    assert.equal(p.entscheidung_offen, undefined);
    assert.equal(rueckmeldungPruefen({ art: "freigabe" }, p).ok, false);
  });
  it("an estimate never reads like an order", () => {
    assert.equal(/beauftrag/i.test(schrittKnopf("schaetzung")), false);
    assert.match(schrittFussnote("schaetzung"), /noch kein Auftrag/);
    for (const v of SCHRITT_VORLAGEN) { assert.ok(SCHRITT_STAENDE.some((s) => s.id === v.stand)); assert.equal("kosten_brutto" in v, false); }
  });
  it("ordinary samples are untouched", () => {
    const p = projektionAus("BauherrBemusterung", "Bemusterung", { id: "b2", project_id: "p1", nr: "1", gegenstand: "Fliesen" });
    assert.equal(istSchrittZeile(p), false);
    assert.equal(portalAufbereiten({ BauherrBemusterung: [p] }).abschnitte.BauherrBemusterung.length, 1);
  });
});

describe("planBlaetter", () => {
  it("title is the largest text without the scale", () => {
    const i = (str, h, y = 0) => ({ str, transform: [h, 0, 0, h, 0, y] });
    assert.equal(blattTitel([i("Projekt", 5), i("Ansicht Süd (Garten)   M 1:50", 15), i("12", 6)]), "Ansicht Süd (Garten)");
    assert.equal(blattTitel([]), "");
  });
  it("groups and which files are drawings", () => {
    assert.deepEqual(["Erdgeschoss", "Ansicht Süd", "Schnitt A–A", "Lageplan", "Detail"].map(planGruppe), ["Grundrisse", "Ansichten", "Schnitte", "Grundstück", "Weitere Pläne"]);
    assert.deepEqual(["Pläne 1-50.pdf", "Lageplan.pdf", "Bebauungsplan Nr. 4 – Planzeichnung.pdf", "Maßzeichnungen 1-50.pdf", "Plan.docx"].map((titel) => istPlanDatei({ titel })), [true, true, false, false, false]);
  });
});

describe("bauherrZeitstrahl", () => {
  const phase = {
    id: "z1", project_id: "p1", schritt: true, phase: true, reihenfolge: 2, gegenstand: "Eingabe", stand: "aktuell", zeit: "März 2027", notiz_intern: "geheim",
    punkte: [{ name: "Pläne", text: "fertig", stand: "erledigt" }, { name: "Eingereicht", stand: "offen", meilenstein: true }, { name: " " }],
  };
  const zeile = (/** @type {object} */ w) => projektionAus("BauherrBemusterung", "Bemusterung", { ...phase, ...w }, { entscheidung: true });
  it("round trip through the whitelist; a phase is no step and asks for nothing", () => {
    const p = zeile({});
    assert.equal(istPhase(phase), true);
    assert.equal(istPhaseZeile(p), true);
    assert.equal(istSchrittZeile(p), false);
    assert.equal(p.entscheidung_offen, undefined);
    assert.equal(JSON.stringify(p).includes("geheim"), false);
    assert.deepEqual(phaseLesen(p), {
      titel: "Eingabe", reihenfolge: 2, stand: "aktuell", zeit: "März 2027",
      punkte: [{ name: "Pläne", text: "fertig", stand: "erledigt", meilenstein: false }, { name: "Eingereicht", text: "", stand: "offen", meilenstein: true }],
    });
  });
  it("order, current phase and next milestones", () => {
    const a = zeile({ id: "a", reihenfolge: 1, gegenstand: "Entwurf", stand: "erledigt", punkte: [{ name: "Fertig", stand: "erledigt", meilenstein: true }] });
    const c = zeile({ id: "c", reihenfolge: 3, gegenstand: "Hausbau", stand: "offen", punkte: [{ name: "Einzug", stand: "offen", meilenstein: true }] });
    const z = zeitstrahl([c, zeile({}), a]);
    assert.deepEqual(z.phasen.map((p) => p.titel), ["Entwurf", "Eingabe", "Hausbau"]);
    assert.equal(z.aktuell, 1);
    assert.deepEqual(z.meilensteine.map((m) => m.name), ["Eingereicht", "Einzug"]);
    assert.equal(zeitstrahl([c, a]).aktuell, 1, "nothing marked: the first phase that is not done");
    assert.equal(zeitstrahl([a]).aktuell, -1);
  });
  it("office text field round trip, unmarked lines are open", () => {
    const s = "x Pläne: fertig\n>! Prüfung\n- Rest";
    assert.equal(phasenPunkteSchreiben(phasenPunkteLesen(s)), s);
    assert.deepEqual(phasenPunkteLesen("Xaver kommt\n! Einzug: 2028\n\n"), [
      { name: "Xaver kommt", text: "", stand: "offen", meilenstein: false }, { name: "Einzug", text: "2028", stand: "offen", meilenstein: true },
    ]);
  });
  it("templates carry no dates and a known state", () => {
    for (const v of PHASEN_VORLAGEN) { assert.equal("zeit" in v, false); assert.ok(PHASE_STAENDE.some((s) => s.id === v.stand)); }
  });
});
