// Plan 2030 C1: knowledge base — ranking of German questions, rights, NDA projects held back, no person fields.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { trefferOeffnen, WISSEN_QUELLEN, wissensDokumente, wissenSuchen, woerter } from "@core/lib/wissen/bueroWissen.js";
import { MODULE } from "@core/lib/rechte.js";
import { seitenUrl } from "@core/lib/seitenLink";
import { regelNamen } from "@ifc/lib/laufVergleich";
import { REITER, ROUTE } from "@/lib/werkplanung/reiter.js";

const projekte = [{ id: "p1", name: "Haus Muster" }, { id: "p2", name: "Geheimprojekt", nda: true }];
const daten = {
  BueroWissen: [{ id: "w1", titel: "Attika im Holzbau", text: "Abdichtung 15 cm über Oberkante Belag hochführen, Blechabdeckung mit Gefälle nach innen.", updated_date: "2026-02-01" }],
  Schreiben: [
    { id: "s1", project_id: "p1", betreff: "Bedenkenanmeldung Dachabdichtung", text: "Die Attikaanschlüsse sind nicht ausgeführt wie geplant.", empfaenger: "Firma Beispiel", festgeschrieben_am: "2026-05-01", bereich: "projekt" },
    { id: "s2", betreff: "Mahnung Dach", text: "Rechnung offen", bereich: "buchhaltung" },
  ],
  MeetingMinutes: [{ id: "m1", project_id: "p2", titel: "Jour fixe", punkte: [{ thema: "Attika", text: "geheim", zustaendig: "Person" }] }],
  BautagebuchEintrag: [{ id: "b1", project_id: "p1", datum: "2026-04-01" }, { id: "b2", project_id: "weg", datum: "2026-04-02", maengel: "Attika undicht" }],
  Issue: [{ id: "i1", project_id: "p1", title: "Tür schlägt gegen Stütze", description: "Anschlag wechseln", assignee: "Person" }],
  ChangeOrder: [{ id: "c1", project_name: "Geheimprojekt", title: "Attika erhöht" }],
};

describe("bueroWissen", () => {
  it("every source names an existing right", () => {
    for (const q of WISSEN_QUELLEN) assert.ok(MODULE.includes(q.modul), q.entity);
  });
  it("a hit opens in its own project: switched first, then the page, without ?projekt= (finding C1-1)", () => {
    const l = [];
    const app = { projectId: "p1", setProjectId: (id) => l.push(id), navigate: (z) => l.push(z) };
    trefferOeffnen({ ziel: "/BimViewer", projekt_id: "p2" }, app);
    trefferOeffnen({ ziel: "/Finance", projekt_id: "p1" }, app);
    trefferOeffnen({ ziel: "/Reports?tab=wissen", projekt_id: null }, app);
    assert.deepEqual(l, ["p2", "/BimViewer", "/Finance", "/Reports?tab=wissen"]);
  });
  it("a new tab gets the project of the hit from the address, in both router families (finding C1-1)", () => {
    const hier = { origin: "https://x.example.com", pathname: "/demo/", search: "?projekt=p1", base: "/" };
    for (const q of WISSEN_QUELLEN) {
      const u = new URL(seitenUrl(q.ziel, { projekt: "p2" }, { ...hier, serverlos: true }));
      assert.deepEqual([u.pathname, u.search, u.hash], ["/demo/", "?projekt=p2", `#${q.ziel}`], "before the hash, where ProjectContext reads it");
      const b = new URL(seitenUrl(q.ziel, { projekt: "p2" }, { ...hier, serverlos: false }));
      assert.deepEqual([b.pathname, b.searchParams.get("projekt"), b.searchParams.get("tab")], [q.ziel.split("?")[0], "p2", new URLSearchParams(q.ziel.split("?")[1]).get("tab")]);
    }
  });
  it("the hit link of the tab is wired to both ways (finding C1-1)", () => {
    const reiter = fs.readFileSync(new URL("../../src/components/reports/BueroWissenReiter.jsx", import.meta.url), "utf8");
    assert.match(reiter, /<a href=\{seitenUrl\(d\.ziel, \{ projekt: d\.projekt_id \}\)\} onClick=\{\(e\) => oeffnen\(e, d\)\}/);
    assert.match(reiter, /const oeffnen = [\s\S]{0,250}e\.preventDefault\(\);\s*trefferOeffnen\(d, \{ projectId: ctx\.projectId, setProjectId: ctx\.setProjectId, navigate \}\);/);
  });
  it("tab and change log promise the NDA lock only for the knowledge search, not for every agent tool (finding Q-1)", () => {
    const lies = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    const reiter = lies("src/components/reports/BueroWissenReiter.jsx"), zeile = lies("CHANGELOG.md").split("\n").find((z) => z.startsWith("- **Büro-Wissen:**"));
    assert.doesNotMatch(reiter, /nie zu sehen/);
    assert.match(reiter, /andere Lesewerkzeuge verbundener Agenten liefern Texte aus NDA-Projekten/);
    assert.doesNotMatch(zeile, /verschlossen/);
    assert.match(zeile, /Andere Lesewerkzeuge/);
  });
  it("every ?tab= of a source exists on its page; penetrations and site diary open their lists", () => {
    const seiten = { "/Reports": "src/pages/Reports.jsx", "/AVA": "packages/nova-ausschreibung/src/pages/AVA.jsx" };
    for (const q of WISSEN_QUELLEN) {
      const [seite, tab] = q.ziel.split("?tab=");
      const teil = REITER.filter((r) => ROUTE[r.bereich] === seite).map((r) => r.key);
      if (teil.length) assert.ok(teil.includes(tab), `${q.entity}: ${q.ziel}`);
      else if (tab) assert.match(fs.readFileSync(new URL(`../../${seiten[seite]}`, import.meta.url), "utf8"), new RegExp(`<TabsTrigger value="${tab}"`), q.ziel);
    }
    const ziel = Object.fromEntries(WISSEN_QUELLEN.map((q) => [q.entity, q.ziel]));
    assert.deepEqual([ziel.Durchbruch, ziel.BautagebuchEintrag], ["/Werkplanung?tab=durchbrueche", "/Baustelle?tab=bautagebuch"]);
  });
  it("finds inflected words and compounds, ranks the title hit first, names the source", () => {
    const t = wissenSuchen(wissensDokumente(daten, { projekte }), "Wie haben wir die Abdichtung der Attika zuletzt gelöst?");
    assert.deepEqual(t.map((x) => x.id), ["BueroWissen:w1", "Schreiben:s1"]);
    assert.deepEqual([t[1].projekt, t[1].datum, t[1].art, t[1].ziel], ["Haus Muster", "2026-05-01", "Schreiben", "/Correspondence"]);
    assert.deepEqual(wissenSuchen(wissensDokumente(daten, { projekte }), "Türen an Stützen").map((x) => x.id), ["Issue:i1"]);
  });
  it("NDA projects only with mitNda (also by project name), unknown projects never, no person in any text", () => {
    const ohne = JSON.stringify(wissensDokumente(daten, { projekte }));
    assert.doesNotMatch(ohne, /geheim|Attika erhöht|Attika undicht|Person|Firma/i);
    const mit = wissensDokumente(daten, { projekte, mitNda: true }).map((d) => d.id);
    assert.ok(mit.includes("MeetingMinutes:m1") && mit.includes("ChangeOrder:c1") && !mit.includes("BautagebuchEintrag:b2"));
  });
  it("respects module rights; an accounting letter needs the accounting right as well", () => {
    const ids = wissensDokumente(daten, { projekte, erlaubt: (m) => m === "schriftverkehr" }).map((d) => d.id);
    assert.deepEqual(ids, ["Schreiben:s1"]);
  });
  it("a large check run is found by its rule names, an older one without them is named as searched by title only (finding C1-2)", () => {
    const befunde = [{ schluessel: "a", regel: "Rauchabzug fehlt" }, { schluessel: "b", regel: "Rauchabzug fehlt" }, { schluessel: "c", regel: "Türbreite" }];
    assert.deepEqual(regelNamen(befunde), ["Rauchabzug fehlt", "Türbreite"]);
    const lauf = (id, r) => ({ id, project_id: "p1", modell: "Pruefmodell A", ...r });
    const d = wissensDokumente({ PruefLauf: [lauf("klein", { befunde }), lauf("gross", { befunde: null, befunde_blob: { id: "x" }, regeln: regelNamen(befunde) }), lauf("alt", { befunde: null, befunde_blob: { id: "y" } })] }, { projekte });
    assert.deepEqual(wissenSuchen(d, "Rauchabzug").map((x) => x.id).sort(), ["PruefLauf:gross", "PruefLauf:klein"]);
    assert.deepEqual(d.filter((x) => x.nur_titel).map((x) => x.id), ["PruefLauf:alt"]);
    const karte = fs.readFileSync(new URL("../../packages/nova-ifc-viewer/src/components/LaufVergleichKarte.jsx", import.meta.url), "utf8");
    assert.match(karte, /PruefLauf\.create\(\{[^\n]*regeln: regelNamen\(aktuell\.befunde\)/, "saving writes the names into the record");
  });
  it("the site diary is found by the work done, the firm stays out (finding Q-5)", () => {
    const d = wissensDokumente({ BautagebuchEintrag: [
      { id: "t1", project_id: "p1", datum: "2026-06-01", firmen: [{ name: "Beispielbau", mannstaerke: 4, arbeiten: "Abdichtung Attika" }, { name: "", arbeiten: "" }], vorkommnisse: "Regen ab 14 Uhr" },
      { id: "t2", project_id: "p1", datum: "2026-06-02", firmen: [{ name: "Beispielbau", arbeiten: "" }] },
    ] }, { projekte });
    assert.deepEqual(d.map((x) => [x.id, x.text]), [["BautagebuchEintrag:t1", "Abdichtung Attika. Regen ab 14 Uhr"]]);
    assert.deepEqual(wissenSuchen(d, "Attika abdichten").map((x) => x.id), ["BautagebuchEintrag:t1"]);
  });
  it("question of stop words only finds nothing; long texts give the passage with the hit", () => {
    const d = wissensDokumente({ BueroWissen: [{ id: "l", titel: "Lang", text: `${"Füllsatz ohne Belang. ".repeat(60)}Der Rauchabzug braucht 1 m² freie Fläche. ${"Nachsatz. ".repeat(60)}` }] });
    assert.deepEqual(wissenSuchen(d, "wie haben wir das"), []);
    assert.match(wissenSuchen(d, "Rauchabzug")[0].auszug, /^… .*Rauchabzug braucht.* …$/);
    assert.deepEqual(woerter("Türen Größe"), ["tuer", "groess"].map((x) => x));
  });
});
