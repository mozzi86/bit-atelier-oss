// HOAI planner tab: values were lost (fix/projekt-daten-sync, issue 6).
// Repro: the planner only saved on its own "Speichern" button. The designer's autosave and "Entwurf speichern" write
// the BuildingComplex only, and switching the tab unmounts the planner — typed progress values were dropped silently.
// The fix: a debounced save queue (entprelltSpeichern) that also flushes on unmount and runs saves one after another
// (the second save must see the record id the first create returned, otherwise two HoaiPlan rows appear).
import { describe, it, mock } from "node:test";
import { setImmediate } from "node:timers";
import assert from "node:assert/strict";
import { entprelltSpeichern } from "@designer/lib/entprelltSpeichern";

const warte = () => new Promise((r) => setImmediate(r));

describe("entprelltSpeichern", () => {
  it("saves the last value once after the wait time", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const gespeichert = [];
      const q = entprelltSpeichern(async (w) => { gespeichert.push(w); }, 1500);
      q.planen([10]); q.planen([20]);
      mock.timers.tick(1499); await warte();
      assert.deepEqual(gespeichert, []);
      assert.equal(q.ausstehend(), true);
      mock.timers.tick(1); await warte();
      assert.deepEqual(gespeichert, [[20]]);
      assert.equal(q.ausstehend(), false);
    } finally { mock.timers.reset(); }
  });
  it("flush (tab switch / unmount) saves at once and nothing twice", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const gespeichert = [];
      const q = entprelltSpeichern(async (w) => { gespeichert.push(w); }, 1500);
      q.planen([30]);
      await q.jetzt();
      assert.deepEqual(gespeichert, [[30]]);
      mock.timers.tick(5000); await warte();
      assert.deepEqual(gespeichert, [[30]]);
      await q.jetzt(); // nothing pending
      assert.deepEqual(gespeichert, [[30]]);
    } finally { mock.timers.reset(); }
  });
  it("saves run one after another (create, then update with the new id)", async () => {
    let id = null; const aufrufe = [];
    const q = entprelltSpeichern(async (w) => {
      aufrufe.push(id ? `update ${id}` : "create");
      await new Promise((r) => setImmediate(r));
      if (!id) id = "rec-1";
      return w;
    }, 10);
    q.planen(1); const a = q.jetzt();
    q.planen(2); const b = q.jetzt();
    await Promise.all([a, b]);
    assert.deepEqual(aufrufe, ["create", "update rec-1"]);
  });
  it("a failing save is reported and the value stays pending for the next try", async () => {
    const fehler = [];
    let mal = 0;
    const q = entprelltSpeichern(async () => { mal++; if (mal === 1) throw new Error("offline"); }, 10, { beiFehler: (e) => fehler.push(e.message) });
    q.planen(5);
    await q.jetzt();
    assert.deepEqual(fehler, ["offline"]);
    assert.equal(q.ausstehend(), true);
    await q.jetzt();
    assert.equal(q.ausstehend(), false);
    assert.equal(mal, 2);
  });
});
