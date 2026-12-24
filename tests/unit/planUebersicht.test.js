// Unit tests of planUebersicht.js (page "Pläne", 23.12.2026): groups, link between model sheets and the plan list, model state.
import { nachPhasen, planPhase } from "@/lib/plaene/leistungsphasen.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { planUebersicht, STATUS_MODELL, STATUS_GEAENDERT, STATUS_ENTWURF } from "@/lib/plaene/planUebersicht.js";

const MODELL = { footprintM: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 6 }, { x: 0, z: 6 }], storeys: 1, geschosse: [{ level: 0, name: "EG", hoehe_m: 2.9 }] };
const plan = (/** @type {any} */ x) => ({ id: "p1", projekt_kurz: "PMA", lph: "5", gewerk: "AR", nr: "101", titel: "Grundriss Erdgeschoss", status: "freigegeben", index: "B", datei_ref: null, ...x });
const gruppe = (/** @type {any} */ u, /** @type {string} */ id) => u.gruppen.find((/** @type {any} */ g) => g.id === id);

test("Reihenfolge der Gruppen; ohne Ausschnitte fehlt deren Gruppe", () => {
  const u = planUebersicht({ modell: MODELL, komplex: null, plaene: [] });
  assert.deepEqual(u.gruppen.map((g) => g.id), ["modell", "bauteile", "planliste"]);
  const mit = planUebersicht({ modell: { ...MODELL, ansicht_layer: { ausschnitte: [{ id: "v1", name: "Bad", type: "grundriss" }] }, bauteilblatt_layer: { blaetter: [{ id: "b1", titel: "Zaun Nord" }] } }, komplex: null, plaene: [] });
  assert.deepEqual(mit.gruppen.map((g) => [g.id, g.zeilen.length]), [["modell", 9], ["ausschnitte", 1], ["bauteile", 1], ["planliste", 0]]);
});

test("ohne Modell: leere erste Gruppe, Planliste bleibt nutzbar", () => {
  const u = planUebersicht({ modell: null, komplex: null, plaene: [plan({})] });
  assert.equal(u.hatModell, false);
  assert.equal(gruppe(u, "modell").zeilen.length, 0);
  assert.equal(gruppe(u, "planliste").zeilen.length, 1);
});

const STAND = (/** @type {string} */ kennung) => /** @type {any} */ ({ v: 1, ermittelt: true, kennung, projekt: "pr1", ungeprueft: 0 });

test("eindeutiger Eintrag der Planliste gibt dem Modellblatt Status und Nummer, zwei Treffer keinem", () => {
  const eins = gruppe(planUebersicht({ modell: MODELL, komplex: null, plaene: [plan({ datei_ref: "d1", modellstand: STAND("a") })], aktuell: STAND("a") }), "modell").zeilen[0];
  assert.deepEqual([eins.titel, eins.status, eins.nummer, eins.index], ["Grundriss EG", "Freigegeben", "PMA-LP5-AR-101-B", "B"]);
  const zwei = gruppe(planUebersicht({ modell: MODELL, komplex: null, plaene: [plan({}), plan({ id: "p2", nr: "102", titel: "Grundriss EG" }), plan({ id: "p3", nr: "103", titel: "Grundriss EG" })] }), "modell").zeilen[0];
  assert.deepEqual([zwei.status, zwei.nummer, zwei.planId], [STATUS_MODELL, "", null]);
});

test("freigegeben ist die abgelegte Datei: das Modellblatt übernimmt Status und Index nur bei gleichem Modellstand", () => {
  const z = (/** @type {any} */ p, /** @type {any} */ mehr = {}) => {
    const r = gruppe(planUebersicht({ modell: MODELL, komplex: null, plaene: [p], aktuell: STAND("b"), ...mehr }), "modell").zeilen[0];
    return [r.status, r.nummer, r.index, r.modellstand];
  };
  const alt = plan({ datei_ref: "d1", modellstand: STAND("a") });
  assert.deepEqual(z(alt), [STATUS_GEAENDERT, "PMA-LP5-AR-101", "", "veraltet"]);
  assert.deepEqual(z(alt, { aktuell: STAND("a") }), ["Freigegeben", "PMA-LP5-AR-101-B", "B", "aktuell"]);
  assert.deepEqual(z(alt, { aktuell: undefined }), ["", "PMA-LP5-AR-101", "", "laedt"], "während des Ladens keine Behauptung");
  assert.deepEqual(z(alt, { aktuell: null }), [STATUS_MODELL, "PMA-LP5-AR-101", "", "unbekannt"]);
  assert.deepEqual(z(plan({ datei_ref: "d1" })), [STATUS_MODELL, "PMA-LP5-AR-101", "", "ohne"]);
  assert.deepEqual(z(plan({})), [STATUS_MODELL, "PMA-LP5-AR-101", "", null], "ohne Datei nichts zu vergleichen");
  assert.deepEqual(z(alt, { aktuell: STAND("a"), entwurf: true }), [STATUS_ENTWURF, "PMA-LP5-AR-101", "", "aktuell"], "das Studio gibt den Entwurf aus");
  const liste = gruppe(planUebersicht({ modell: MODELL, komplex: null, plaene: [alt], aktuell: STAND("b") }), "planliste").zeilen[0];
  assert.deepEqual([liste.status, liste.index, liste.modellstand], ["Freigegeben", "B", "veraltet"], "die Planliste bleibt, wie sie ist");
});

test("Modellstand nur mit abgelegter Datei; während des Ladens „laedt“", () => {
  const st = { v: 1, kennung: "0123456789abcdef" };
  const z = (/** @type {any} */ p, /** @type {any} */ aktuell = undefined) => gruppe(planUebersicht({ modell: MODELL, komplex: null, plaene: [p], aktuell }), "planliste").zeilen[0];
  assert.equal(z(plan({ modellstand: st })).modellstand, null, "ohne Datei kein Stand");
  assert.equal(z(plan({ datei_ref: "d1", modellstand: st })).modellstand, "laedt");
  assert.equal(z(plan({ datei_ref: "d1" })).modellstand, "ohne");
  assert.equal(z(plan({ datei_ref: "d1" })).dateiRef, "d1");
});

test("Leistungsphase der Planliste gilt auch für das zugehörige Modellblatt", () => {
  const plaene = [plan({lph:"LPH 4"})];
  const { gruppen } = planUebersicht({ modell: MODELL, komplex:null, plaene });
  const listen = nachPhasen(gruppen, plaene);
  assert.deepEqual(listen[4].map(z => z.schluessel), ["grundriss:0", "plan:p1"]);
  assert.equal(listen.flat().length, gruppen.flatMap(g => g.zeilen).length);
});

test("Leistungsphasen: unbekannte, widersprüchliche und explizite Angaben", () => {
  const art = "Planliste";
  assert.equal(planPhase({titel:"Grundriss EG", art, lph:"10"}), 0);
  assert.equal(planPhase({titel:"LPH 4 und LPH 5", art}), 0);
  assert.equal(planPhase({titel:"LPH 4 Grundriss EG", art}), 4);
  assert.equal(planPhase({titel:"Blatt A", art:"Bauteilzeichnungen"}), 5);
  assert.equal(planPhase({titel:"Vorentwurf Grundriss", art}), 2);
});
