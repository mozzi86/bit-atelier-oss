// Plan 2030 D1: control points — georeference both ways, alignment against known placements, and the steps in an AR session; tickets as BCF.
import { it } from "node:test";
import assert from "node:assert/strict";
import { bodenPunkt, geoZuModell, modellZuGeo, passpunkteAus, passpunkteAusrichten } from "@core/lib/zeigen/xrPasspunkte.js";
import { rigFuerModus, userZuWelt, weltZuUser, xrSteuerung } from "@core/lib/zeigen/xrSitzung.js";
import { tafelInhalt, tafelLayout } from "@core/lib/zeigen/xrTafel.js";
import { blickTicket, ticketsAlsBcfTopics } from "@ifc/lib/ticketBcf.js";
import { hatModellpunkt } from "@ifc/lib/ticketLink.js";

const nah = (a, b, tol = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < tol, `${a} ≠ ${b}`));
const geo = { nullpunkt_e: 1000, nullpunkt_n: 2000, okff_eg_nhn: 300, drehung_grad: 90 };

it("georeference: plan-up with 90° points east; there and back; no origin = null", () => {
  nah(geoZuModell(geo, { e: 1010, n: 2000, h: 301 }), [0, 1, -10]);
  const m = [3, 0.5, 7], g = modellZuGeo({ ...geo, drehung_grad: 33 }, m);
  nah(geoZuModell({ ...geo, drehung_grad: 33 }, g), m);
  assert.equal(geoZuModell({ ...geo, nullpunkt_e: null }, { e: 1, n: 1 }), null);
  const layer = { georeferenz: geo, passpunkte: [{ name: "P1", e: 1010, n: 2000, h: null }, { name: "P2", e: null, n: 1, h: null }] };
  assert.deepEqual(passpunkteAus(layer), [], "one usable mark is not enough");
});

it("alignment finds a known placement; a wrong distance stays as deviation; close points are refused", () => {
  const rig = { x: 4, y: -0.3, z: 9, drehungRad: 2.1, massstab: 1 };
  const user = [[0, 0, 0], [5, 0, 1], [2, 0, -4]];
  const r = passpunkteAusrichten(user.map((u) => ({ user: u, welt: userZuWelt(rig, u) })));
  nah([r.rig.x, r.rig.y, r.rig.z, r.rig.drehungRad, r.abweichung_m], [4, -0.3, 9, 2.1, 0]);
  const falsch = passpunkteAusrichten([{ user: [0, 0, 0], welt: [0, 0, 0] }, { user: [5.2, 0, 0], welt: [5, 0, 0] }]);
  nah([falsch.abweichung_m], [0.1]);
  assert.throws(() => passpunkteAusrichten([{ user: [0, 0, 0], welt: [0, 0, 0] }, { user: [1, 0, 0], welt: [1, 0, 0] }]), /zu nah/);
  assert.equal(bodenPunkt([0, 1.4, 0], [0, 0.1, -1]), null);
  assert.equal(bodenPunkt([0, 1.4, 0], [0, -0.01, -1]), null, "too flat = too far");
});

function sitzung(marken = [], sprechen = null, speichern = async (_b) => {}) {
  /** @type {any[]} */ const befunde = [];
  let treffer = null, tafel = null;
  const st = xrSteuerung({
    art: "ar", modus: "1:1", rig: rigFuerModus("1:1", { min: [0, 0, 0], max: [10, 3, 8] }), sprechen: () => sprechen, darfAendern: () => true,
    befehle: { ausfuehren: () => ({ ok: true, result: { offen: [] } }) }, jetztMs: () => 0, tafelZeigen: (s) => { tafel = s; },
    quelle: { treffen: () => treffer, hover: () => {}, waehlen: () => {}, auswahlText: () => null, box: () => null },
    passpunkte: () => marken, blick: () => ({ ursprung: [0, 1.6, 20], richtung: [0, 0, -1] }), befund: async (b) => { await speichern(b); befunde.push(b); },
  });
  const druck = (strahl, achsen = [0, 0]) => { for (const an of [true, false]) st.schritt([{ index: 0, strahl, tasten: { trigger: an, griff: false, stick: false, a: false, b: false }, achsen }], 0.016); };
  /** Trigger on a real floor point (user space): a ray from 1.4 m above straight down. */
  const boden = (u) => { treffer = null; const r = st.zustand().rig; druck({ ursprung: userZuWelt(r, [u[0], 1.4, u[2]]), richtung: [0, -1, 0] }); };
  const modell = (p) => { treffer = { guid: "g", text: "Wand", punkt: p, abstand: 3 }; druck({ ursprung: [0, 1.4, 20], richtung: [0, 0, -1] }); };
  return { st, befunde, boden, modell, druck, setTreffer: (t) => { treffer = t; }, tafel: () => tafel };
}

it("AR: model point, real point, twice → the real points show the model points; the stick no longer moves it", () => {
  const s = sitzung();
  s.st.aktion("passpunkte");
  s.modell([0, 0, 0]); s.boden([-2, 0, -3]); s.modell([10, 0, 0]); s.boden([-2, 0, -13]);
  const a = s.st.ausrichtung();
  assert.deepEqual([a.ausgerichtet, a.punkte], [true, 2]);
  const { rig } = s.st.zustand();
  nah(weltZuUser(rig, [0, 0, 0]), [-2, 0, -3]); nah(weltZuUser(rig, [10, 0, 0]), [-2, 0, -13]);
  s.druck({ ursprung: [0, 1, 0], richtung: [0, 0, -1] }, [1, -1]);
  assert.deepEqual(s.st.zustand().rig, rig);
  assert.match(s.tafel().passpunkte.text, /Ausgerichtet, größte Abweichung 0 cm/);
});

it("AR with surveyed marks asks only for the real points, by name", () => {
  const s = sitzung([{ name: "P1", welt: [0, 0, 0] }, { name: "P2", welt: [0, 0, 6] }]);
  s.st.aktion("passpunkte"); s.boden([1, 0, 1]);
  assert.match(s.tafel().passpunkte.text, /P2 in Wirklichkeit/);
  s.boden([1, 0, 7]);
  nah(weltZuUser(s.st.zustand().rig, [0, 0, 6]), [1, 0, 7]);
});

it("AR with more surveyed marks: two are enough, a mark out of reach is skipped and keeps the others in place (finding D-8)", () => {
  const marken = [[0, 0], [10, 0], [10, 6], [0, 6]].map(([x, z], i) => ({ name: `P${i + 1}`, welt: [x, 0, z] }));
  const knoepfe = (/** @type {ReturnType<typeof sitzung>} */ s) => tafelLayout(tafelInhalt(s.tafel())).knoepfe.filter((k) => k.aktiv).map((k) => k.id);
  const s = sitzung(marken);
  s.st.aktion("passpunkte"); s.boden([1, 0, 1]);
  assert.ok(knoepfe(s).includes("passpunkt-auslassen") && !knoepfe(s).includes("passpunkte-fertig"));
  s.st.aktion("passpunkt-auslassen"); // P2 is buried
  s.boden([11, 0, 7]);
  assert.match(s.tafel().passpunkte.text, /P4 in Wirklichkeit/);
  assert.equal(s.st.ausrichtung().ausgerichtet, false, "the person decides, more points are more accurate");
  assert.ok(knoepfe(s).includes("passpunkte-fertig"));
  s.st.aktion("passpunkte-fertig");
  assert.deepEqual([s.st.ausrichtung().ausgerichtet, s.st.ausrichtung().abweichung_m < 1e-9], [true, true]);
  for (const m of marken) nah(weltZuUser(s.st.zustand().rig, m.welt), [m.welt[0] + 1, 0, m.welt[2] + 1]);

  const zuletzt = sitzung(marken);
  zuletzt.st.aktion("passpunkte"); zuletzt.boden([1, 0, 1]); zuletzt.boden([11, 0, 1]);
  zuletzt.st.aktion("passpunkt-auslassen"); zuletzt.st.aktion("passpunkt-auslassen");
  assert.equal(zuletzt.st.ausrichtung().ausgerichtet, true, "skipping the last mark aligns with the points shown");
});

it("AR: fewer than two marks in reach → the shown one stays, the second point is picked on the model (finding D-8)", () => {
  const s = sitzung([{ name: "P1", welt: [0, 0, 0] }, { name: "P2", welt: [0, 0, 6] }]);
  s.st.aktion("passpunkte"); s.boden([1, 0, 1]);
  const r = s.st.aktion("passpunkt-auslassen");
  assert.deepEqual([r.ok, s.st.ausrichtung().schritt, s.st.ausrichtung().punkte], [false, "modell", 1]);
  s.modell([10, 0, 0]); s.boden([11, 0, 1]);
  assert.equal(s.st.ausrichtung().ausgerichtet, true);
  nah(weltZuUser(s.st.zustand().rig, [0, 0, 6]), [1, 0, 7]);
});

it("finding by gaze: element in the middle of the view → ticket → BCF topic in IFC axes", async () => {
  const s = sitzung();
  assert.equal(s.st.aktion("befund").ok, false, "nothing in view");
  s.setTreffer({ guid: "0123456789012345678901", text: "IfcWall · W1", punkt: [1, 2, 3], abstand: 17 });
  assert.equal(s.st.aktion("befund").ok, true);
  assert.equal(s.st.aktion("befund").ok, false, "no double ticket while saving");
  await new Promise((r) => setTimeout(r, 0));
  const ticket = blickTicket(s.befunde[0], { projektId: "p", titel: "Befund", achsenBekannt: true, geo: { e: 1, n: 2, h: null } });
  assert.deepEqual([ticket.title, ticket.element_guid, ticket.location, ticket.kamera], ["Befund: IfcWall · W1", "0123456789012345678901", { x: 1, y: 2, z: 3 }, { pos: [0, 1.6, 20], ziel: [1, 2, 3] }]);
  assert.match(blickTicket(s.befunde[0], { projektId: "p", titel: "Befund", achsenBekannt: true, geo: { e: 1, n: 2, h: null }, lageHinweis: "Drehung des Plans nicht eingetragen" }).description, /N 2\.00 \(Drehung des Plans nicht eingetragen\)$/);
  const { topics, neu } = ticketsAlsBcfTopics([ticket, { id: "alt", title: "Alt", status: "in_progress", element_id: "wand-1" }]);
  assert.deepEqual([topics[0].guid, topics[0].kamera], [ticket.bcf_topic_guid, { pos: [0, 20, 1.6], ziel: [1, 3, 2] }]);
  assert.deepEqual([topics[1].topicStatus, topics[1].ifcGuids, neu.length, neu[0].id], ["InProgress", [], 1, "alt"]);
});

it("a spoken sentence titles one finding only; the same sentence said again counts again; a failed save keeps it (finding D-7)", async () => {
  let satz = { nr: 4, text: "von vorhin" }, geht = true;
  const s = sitzung([], { stand: () => ({ gehoert: satz?.text ?? "", satz }) }, async () => { if (!geht) throw new Error("offline"); });
  const befund = async (/** @type {string} */ text) => { s.setTreffer({ guid: "g", text, punkt: [1, 2, 3], abstand: 4 }); s.st.aktion("befund"); await new Promise((r) => setTimeout(r, 0)); };
  await befund("Wand 0"); // the sentence was heard before the session
  satz = { nr: 5, text: "Riss über der Tür" }; geht = false;
  await befund("Wand 1");
  geht = true;
  await befund("Wand 1"); await befund("Stütze 7");
  satz = { nr: 6, text: "Riss über der Tür" };
  await befund("Wand 2");
  satz = null; // the last sentence was a command
  await befund("Decke 3");
  assert.deepEqual(s.befunde.map((b) => [b.text, b.gehoert]), [["Wand 0", ""], ["Wand 1", "Riss über der Tür"], ["Stütze 7", ""], ["Wand 2", "Riss über der Tür"], ["Decke 3", ""]]);
  assert.equal(blickTicket(s.befunde[2], { projektId: "p", titel: "Befund", achsenBekannt: true }).title, "Befund: Stütze 7");
});

it("finding from a file moved to the origin: no model point and no camera, the element stays linked (finding D-12)", () => {
  const t = blickTicket({ guid: "0123456789012345678901", text: "IfcWall · W1", punkt: [1, 2, 3], auge: [0, 1.6, 20] }, { projektId: "p", titel: "Befund", achsenBekannt: false });
  assert.deepEqual([t.location, "kamera" in t, t.element_guid], [null, false, "0123456789012345678901"]);
  assert.equal(hatModellpunkt(t), false, "no marker in the 3D view");
  assert.equal(ticketsAlsBcfTopics([t]).topics[0].kamera, null);
});
