// Plan 2030 C2: proposal → decision pairs: only real decisions, corrections found, nothing that names a person or project.
import { it } from "node:test";
import assert from "node:assert/strict";
import { alsJsonl, entscheidungsPaare } from "@core/lib/zeigen/entscheidungsDaten.js";

const G = "AAAAAAAAAAAAAAAAAAAAA1";
const schritt = (id, zeit, wert, mehr = {}) => ({ id, vorschlag_id: id, project_id: "p1", art: "eigenschaft", zeit: `2026-10-01T10:0${zeit}:00Z`, ziel: { guid: G, klasse: "IfcWall", name: "Wand Beispielmann" },
  params: { name: "feuerwiderstand", wert }, herkunft: "agent", herkunft_quellen: ["agent"], vorher: { wert: null }, autor: "Erika Beispielmann", geraet: "Tablet 7", pruefung: { stufe: "ok" }, ...mehr });
const zurueck = (min) => ({ zurueckgenommen: { zeit: `2026-10-01T10:0${min}:00Z`, durch: "Erika Beispielmann" } });
const frei = { freigabe: { status: "freigegeben", durch: "Erika Beispielmann" } };
const opt = { projekte: [{ id: "p1", name: "Haus Muster", client: "Beispielmann" }, { id: "p2", name: "Geheim", nda: true }] };

it("released, corrected, rejected; unreviewed steps, NDA and unknown projects stay out", () => {
  const r = entscheidungsPaare([
    schritt("c", 5, "F60", frei), schritt("a", 1, "F90", { befehl_text: `Wand ${G} im Haus Muster auf F90 wie Max Beispiel sagt`, ...zurueck(2) }),
    schritt("d", 6, "BA 2", { params: { name: "bauabschnitt", wert: "BA 2" }, ...zurueck(7) }), schritt("e", 8, "F30", { params: { name: "status", wert: "neu" } }),
    schritt("n", 8, "F30", { project_id: "p2", ...frei }), schritt("w", 8, "F30", { project_id: "weg", ...frei }),
  ], opt);
  assert.deepEqual(r.paare.map((p) => [p.entscheidung, p.vorschlag.params.wert, p.korrektur?.wert ?? null]), [["korrigiert", "F90", "F60"], ["freigegeben", "F60", null], ["abgelehnt", "[Freitext]", null]]);
  assert.deepEqual([r.ohneEntscheidung, r.gesperrt], [1, 2]);
  assert.equal(r.paare[0].eingabe.befehl, "[Freitext]", "a sentence can name anybody");
  assert.equal(new Set(r.paare.map((p) => p.satz)).size, 1, "one element, one set");
});

it("the file carries no name, GUID, device or project; free text is masked", () => {
  const { paare } = entscheidungsPaare([schritt("r", 1, "Zimmer Frida", { params: { name: "name", wert: "Zimmer Frida", guid: G }, befehl_text: "Raum heißt jetzt Zimmer Frida", vorher: { wert: "Zimmer Paul" }, ...frei })], opt);
  const datei = alsJsonl(paare, "2026-12-22");
  assert.doesNotMatch(datei, /Frida|Paul|Erika|Muster|Tablet|AAAA|"p1"/);
  assert.equal(datei.trim().split("\n").length, 2);
  assert.match(datei, /nicht an Cloud-Anbieter/);
});

it("notes, remarks, other spellings, own IFC properties: nothing typed freely gets into the file (finding C2-1)", () => {
  const satz = "Notiz: Frau Probe anrufen, Probeweg 1 in Probestadt";
  const eig = (id, name, wert, mehr = {}) => schritt(id, 1, wert, { params: { name, wert }, befehl_text: satz, vorher: { wert: "Frau Probe" }, ...frei, ...mehr });
  const { paare } = entscheidungsPaare([
    schritt("n", 1, "", { art: "anlegen", params: { objekt: "notiz", punkt: { x: 1, z: 2 }, level: 0, text: satz }, befehl_text: satz, vorher: null, ...frei }),
    eig("s", "statik_vermerk", "laut Frau Probe tragend"), eig("r", "Raumname", "Zimmer Frau Probe"), eig("m", "Material", "Probestein"),
    eig("i", "Ansprechpartner Probe", "Frau Probe", { params: { pset: "Pset_Probe", name: "Ansprechpartner Probe", wert: "Frau Probe" } }),
    eig("f", "FireRating", "wie Frau Probe sagt", { params: { pset: "Pset_WallCommon", name: "FireRating", wert: "wie Frau Probe sagt" } }),
    schritt("k", 1, "x", { params: { name: "bauabschnitt", wert: "Probe Süd" }, ...zurueck(2) }), schritt("k2", 3, "x", { params: { name: "bauabschnitt", wert: "Probe Nord" }, ...frei }),
  ], { projekte: [{ id: "p1", name: "Muster", location: { city: "Probestadt", address: "Probeweg 1" } }] });
  assert.equal(paare.length, 8);
  assert.doesNotMatch(alsJsonl(paare, "2026-12-23"), /Probe/i);
  assert.deepEqual(paare.find((p) => p.vorschlag.art === "anlegen").vorschlag.params, { objekt: "notiz", punkt: { x: 1, z: 2 }, level: 0, text: "[Freitext]" });
});

it("values with a fixed range stay readable, whatever the spelling", () => {
  const p = (params, mehr) => entscheidungsPaare([schritt("a", 1, "", { params, ...frei, ...mehr })], opt).paare[0];
  assert.deepEqual(p({ pset: "Pset_WallCommon", name: "FireRating", wert: "F90" }, { vorher: { wert: "F30" } }).vorschlag.params, { pset: "Pset_WallCommon", name: "FireRating", wert: "F90" });
  assert.equal(p({ name: "Kostengruppe", wert: "331" }, { vorher: { wert: "330" } }).eingabe.vorher, "330");
  assert.equal(p({ name: "tragend", wert: true }).vorschlag.params.wert, true);
  assert.equal(p({ guid: G, name: "status", wert: "" }).vorschlag.params.guid, "b1");
  assert.deepEqual(p({ objekt: "tuer", breite_m: 1.01, din_anschlag: "links", feuerwiderstand: "nach Probe" }, { art: "anlegen" }).vorschlag.params, { objekt: "tuer", breite_m: 1.01, din_anschlag: "links", feuerwiderstand: "[Freitext]" });
});

it("about a fifth of the elements goes to the measuring set, stable across runs", () => {
  const viele = Array.from({ length: 500 }, (_, i) => schritt(`s${i}`, 1, "F90", { ziel: { guid: `G${i}` }, ...frei }));
  const a = entscheidungsPaare(viele, opt).paare.map((p) => p.satz), b = entscheidungsPaare([...viele].reverse(), opt).paare;
  const n = a.filter((x) => x === "pruefen").length;
  assert.ok(n > 65 && n < 135, String(n));
  assert.equal(b.filter((p) => p.satz === "pruefen").length, n);
});
