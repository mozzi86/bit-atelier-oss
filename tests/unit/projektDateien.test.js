// Unit tests for "one project = one file": the pure half (projektDateiAbgleich.js — project slice without office
// rows, blob scan, replace-by-file, sync decision) and the server half (server/projektDateien.js — link writes the
// file, a local change rewrites it, a file from "another computer" replaces the project, a conflict keeps the local
// state as a copy, open on a second data folder brings project and blobs over). Temp folders only.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

import { createDb } from "../../packages/nova-core/server/db.js";
import { createBlobStore } from "../../packages/nova-core/server/blobs.js";
import { projektAnteil, blobIdsIn, anteilEinspielen, abgleichEntscheidung, ART_PROJEKT } from "@core/api/projektDateiAbgleich.js";
import { projektDateien, konfliktName } from "../../server/projektDateien.js";

const DATEN = () => ({
  Project: [{ id: "p1", name: "Musterhaus" }, { id: "p2", name: "Anderes" }],
  BimModel: [{ id: "m1", project_id: "p1", elemente_blob: "elemente-p1" }, { id: "m2", project_id: "p2" }],
  ProjectFolder: [{ id: "f1", project_id: "p1" }],
  Document: [{ id: "d1", folder_id: "f1", titel: "Plan" }],
  Setting: [{ id: "s1", key: "buero.name" }],
});

describe("projektDateiAbgleich (pure)", () => {
  it("the slice holds the project, its rows and child rows — never other projects or office rows", () => {
    const a = projektAnteil(DATEN(), "p1");
    assert.deepEqual(Object.keys(a).sort(), ["BimModel", "Document", "Project", "ProjectFolder"]);
    assert.deepEqual(a.Project.map((p) => p.id), ["p1"]);
    assert.deepEqual(a.BimModel.map((p) => p.id), ["m1"]);
    assert.equal(a.Setting, undefined);
  });
  it("blob references are found by value at any depth, only existing blobs count", () => {
    const a = projektAnteil(DATEN(), "p1");
    assert.deepEqual(blobIdsIn(a, (id) => id === "elemente-p1"), ["elemente-p1"]);
    assert.deepEqual(blobIdsIn({ X: [{ a: { b: ["csg-1"] } }] }, (id) => id === "csg-1"), ["csg-1"]);
    assert.deepEqual(blobIdsIn(a, () => false), []);
  });
  it("replacing by the file swaps only the project's rows and drops rows that clash with another project", () => {
    const neu = { Project: [{ id: "p1", name: "Musterhaus neu" }], BimModel: [{ id: "m9", project_id: "p1" }, { id: "m2", project_id: "p1" }] };
    const { daten, verworfen } = anteilEinspielen(DATEN(), "p1", neu);
    assert.equal(verworfen, 1);
    assert.deepEqual(daten.Project.map((p) => p.name).sort(), ["Anderes", "Musterhaus neu"]);
    assert.deepEqual(daten.BimModel.map((p) => p.id).sort(), ["m2", "m9"]);
    assert.deepEqual(daten.ProjectFolder, []);
    assert.deepEqual(daten.Setting, [{ id: "s1", key: "buero.name" }]);
  });
  it("sync decision", () => {
    assert.equal(abgleichEntscheidung({ dateiVorhanden: false, dateiGeaendert: false, lokalGeaendert: true }), "fehlt");
    assert.equal(abgleichEntscheidung({ dateiVorhanden: true, dateiGeaendert: true, lokalGeaendert: false }), "laden");
    assert.equal(abgleichEntscheidung({ dateiVorhanden: true, dateiGeaendert: false, lokalGeaendert: true }), "schreiben");
    assert.equal(abgleichEntscheidung({ dateiVorhanden: true, dateiGeaendert: true, lokalGeaendert: true }), "konflikt");
    assert.equal(abgleichEntscheidung({ dateiVorhanden: true, dateiGeaendert: false, lokalGeaendert: false }), "nichts");
  });
});

describe("server/projektDateien (two computers sharing one folder)", () => {
  /** @type {string} */ let wurzel;
  /** @type {string} */ let datei;
  const rechner = (/** @type {string} */ name, /** @type {any} */ daten) => {
    const ordner = path.join(wurzel, name);
    fs.mkdirSync(ordner, { recursive: true });
    if (daten) fs.writeFileSync(path.join(ordner, "db.json"), JSON.stringify(daten));
    const db = createDb(path.join(ordner, "db.json"));
    const blobs = createBlobStore(path.join(ordner, "blobs"));
    const dienst = projektDateien({ db, blobs, lokalGebunden: true, datenOrdnerFn: () => ordner, intervallMs: 0, protokoll: () => {} });
    return { db, blobs, dienst, ordner };
  };
  const route = async (/** @type {any} */ dienst, /** @type {string} */ url, /** @type {any} */ body) => {
    const layer = dienst.router.stack.find((/** @type {any} */ l) => l.route?.path === url && l.route.methods.post);
    let antwort = /** @type {any} */ (null);
    const res = { status(/** @type {number} */ c) { this.code = c; return this; }, code: 200, json(/** @type {any} */ o) { antwort = { code: this.code, ...o }; } };
    const stapel = layer.route.stack.map((/** @type {any} */ s) => s.handle);
    const weiter = async (/** @type {number} */ i) => { if (i < stapel.length) await stapel[i]({ body, headers: {} }, res, () => weiter(i + 1)); };
    await weiter(0);
    return antwort;
  };

  before(() => {
    wurzel = fs.mkdtempSync(path.join(os.tmpdir(), "projektdatei-"));
    fs.mkdirSync(path.join(wurzel, "Drive", "Musterhaus"), { recursive: true });
    datei = path.join(wurzel, "Drive", "Musterhaus", "Musterhaus.bitproj");
  });
  after(() => fs.rmSync(wurzel, { recursive: true, force: true }));

  it("link → file with exactly the project and its blobs; change → rewritten; second computer opens it; its change comes back; conflict keeps a copy", async () => {
    const a = rechner("A", DATEN());
    a.blobs.put("elemente-p1", { elemente: [1, 2, 3] });
    const v = await route(a.dienst, "/projektdatei/verknuepfen", { projektId: "p1", pfad: datei });
    assert.equal(v.ok, true, v.error);
    let obj = JSON.parse(zlib.gunzipSync(fs.readFileSync(datei)).toString("utf8"));
    assert.equal(obj.art, ART_PROJEKT);
    assert.equal(obj.projektId, "p1");
    assert.deepEqual(obj.daten.Project.map((/** @type {any} */ p) => p.id), ["p1"]);
    assert.equal(obj.daten.Setting, undefined);
    assert.deepEqual(obj.blobs["elemente-p1"], { elemente: [1, 2, 3] });
    assert.equal((await route(a.dienst, "/projektdatei/verknuepfen", { projektId: "p1", pfad: datei })).code, 409);

    // nothing changed → nothing written
    assert.deepEqual(await a.dienst.abgleichen(), [{ projektId: "p1", aktion: "nichts" }]);
    // local change → the file follows
    a.db.update("BimModel", "m1", { name: "Haus" });
    assert.deepEqual(await a.dienst.abgleichen(), [{ projektId: "p1", aktion: "schreiben" }]);
    obj = JSON.parse(zlib.gunzipSync(fs.readFileSync(datei)).toString("utf8"));
    assert.equal(obj.daten.BimModel[0].name, "Haus");

    // second computer: empty database, opens the file → project and blob are there
    const b = rechner("B", { Project: [], Setting: [{ id: "s9", key: "buero.name" }] });
    const o = await route(b.dienst, "/projektdatei/oeffnen", { pfad: datei });
    assert.equal(o.ok, true, o.error);
    assert.equal(b.db.get("BimModel", "m1").name, "Haus");
    assert.deepEqual(b.blobs.get("elemente-p1"), { elemente: [1, 2, 3] });
    assert.equal(b.db._raw().Setting[0].id, "s9");

    // B changes and saves → A loads it
    b.db.update("BimModel", "m1", { name: "Haus B" });
    assert.deepEqual(await b.dienst.abgleichen(), [{ projektId: "p1", aktion: "schreiben" }]);
    assert.deepEqual(await a.dienst.abgleichen(), [{ projektId: "p1", aktion: "laden" }]);
    assert.equal(a.db.get("BimModel", "m1").name, "Haus B");
    assert.equal(a.db.get("BimModel", "m2").project_id, "p2");

    // both change → A takes the file, its own state lands next to it as a conflict copy
    a.db.update("BimModel", "m1", { name: "Haus A2" });
    b.db.update("BimModel", "m1", { name: "Haus B2" });
    await b.dienst.abgleichen();
    assert.deepEqual(await a.dienst.abgleichen(), [{ projektId: "p1", aktion: "konflikt" }]);
    assert.equal(a.db.get("BimModel", "m1").name, "Haus B2");
    const kopien = fs.readdirSync(path.dirname(datei)).filter((n) => n.includes("Konflikt"));
    assert.equal(kopien.length, 1);
    const k = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(path.dirname(datei), kopien[0]))).toString("utf8"));
    assert.equal(k.daten.BimModel[0].name, "Haus A2");
  });

  it("a missing file is waited for, never recreated", async () => {
    const c = rechner("C", DATEN());
    const pfad = path.join(wurzel, "Drive", "Musterhaus", "C.bitproj");
    await route(c.dienst, "/projektdatei/verknuepfen", { projektId: "p2", pfad });
    fs.rmSync(pfad);
    c.db.update("BimModel", "m2", { name: "x" });
    assert.deepEqual(await c.dienst.abgleichen(), [{ projektId: "p2", aktion: "fehlt" }]);
    assert.equal(fs.existsSync(pfad), false);
  });

  it("conflict copy name", () => {
    assert.equal(path.basename(konfliktName("/x/Musterhaus.bitproj", new Date(2026, 11, 7, 22, 15), "PC-1")), "Musterhaus (Konflikt PC-1 2026-12-07 2215).bitproj");
  });
});
