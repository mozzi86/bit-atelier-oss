// Unit-Tests für packages/nova-designer/src/lib/useFachlayer.js (Phase 39,
// Review-Fix): Save-Resolve darf pendingRef nur löschen, wenn dort noch der
// GERADE GESPEICHERTE Stand liegt — kam während des Save-Awaits eine neuere
// Eingabe, muss sie für den Unmount-Flush erhalten bleiben.
//
// Die Entscheidungslogik ist als pure Funktion extrahiert. The hook itself runs in the last test with the real react-dom on a
// stand-in container: the test components render null, so no element is ever created and no DOM package is needed.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { pendingNachSave } from "@designer/lib/fachlayerPending";

describe("pendingNachSave (Unmount-Flush-Erhalt)", () => {
  const pend = (sig) => ({ pid: "p1", feld: "schallschutz_layer", state: {}, sig });

  it("löscht den Pending-Eintrag, wenn er dem gespeicherten Stand entspricht", () => {
    assert.equal(pendingNachSave(pend("sig1"), "sig1"), null);
  });

  it("behält eine NEUERE Eingabe, die während des Save-Awaits kam", () => {
    const neuer = pend("sig2");
    assert.equal(pendingNachSave(neuer, "sig1"), neuer);
  });

  it("null bleibt null (kein Pending vorhanden)", () => {
    assert.equal(pendingNachSave(null, "sig1"), null);
  });
});

describe("useFachlayer: one editor replaces another in the same commit (plan2030 A-6)", () => {
  it("the new editor starts from the input the old one flushes on unmount, and its own save keeps it", async () => {
    let satz = { id: "bmHook", project_id: "pHookA6", updated_date: "2026-12-01T10:00:00.000Z", netz_layer: { kanten: [{ id: "alt" }] } };
    let n = 0;
    const antwort = (/** @type {any} */ json) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => json });
    const g = /** @type {any} */ (globalThis);
    const vorher = { fetch: g.fetch, window: Object.getOwnPropertyDescriptor(g, "window") };
    g.fetch = async (/** @type {string} */ _url, /** @type {any} */ opt = {}) => {
      if ((opt.method || "GET") === "GET") return antwort([satz]);
      await new Promise((ok) => { setTimeout(ok, 30); }); // the write is still on its way when the next editor loads
      n += 1;
      satz = { ...satz, ...JSON.parse(opt.body), updated_date: `2026-12-01T11:0${n}:00.000Z` };
      return antwort(satz);
    };
    /** @type {any} */ let wurzel = null;
    try {
      const { useFachlayer } = await import("@designer/lib/useFachlayer");
      const { createElement, Fragment } = (await import("react")).default;
      g.window = { event: undefined, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {} };
      const { createRoot } = (await import("react-dom/client")).default;
      const { flushSync } = (await import("react-dom")).default;
      const dokument = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null, defaultView: g.window };
      const behaelter = /** @type {any} */ ({ nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml",
        ownerDocument: dokument, addEventListener() {}, removeEventListener() {}, textContent: "" });

      /** @type {Record<string, {layer: any, setze: (v: any) => void}>} */ const sicht = {};
      const LEER = { kanten: [] };
      const editor = (/** @type {string} */ name) => function Editor() {
        const [layer, setze] = useFachlayer("pHookA6", "netz_layer", LEER);
        sicht[name] = { layer, setze };
        return null;
      };
      const Netz = editor("netz"), Kollisionen = editor("kollisionen");
      const zeigen = (/** @type {any} */ E) => flushSync(() => wurzel.render(createElement(Fragment, null, E ? createElement(E) : null)));
      const ids = (/** @type {any} */ l) => (l?.kanten || []).map((/** @type {any} */ k) => k.id);
      const bis = async (/** @type {() => boolean} */ fertig) => {
        for (let i = 0; i < 200 && !fertig(); i += 1) await new Promise((ok) => { setTimeout(ok, 10); });
      };

      wurzel = createRoot(behaelter);
      zeigen(Netz);
      await bis(() => ids(sicht.netz.layer).length > 0);
      flushSync(() => sicht.netz.setze((/** @type {any} */ l) => ({ ...l, kanten: [...l.kanten, { id: "neu" }] })));
      zeigen(Kollisionen); // inside the 1.2 s of the autosave: the network editor flushes while the clash list loads
      await bis(() => ids(sicht.kollisionen.layer).length > 0);
      assert.deepEqual(ids(sicht.kollisionen.layer), ["alt", "neu"]);

      flushSync(() => sicht.kollisionen.setze((/** @type {any} */ l) => ({ ...l, kanten: l.kanten.map((/** @type {any} */ k) => ({ ...k, hoehe_m: 2.4 })) })));
      zeigen(null);
      await bis(() => n === 2);
      assert.deepEqual(satz.netz_layer.kanten, [{ id: "alt", hoehe_m: 2.4 }, { id: "neu", hoehe_m: 2.4 }]);
    } finally {
      wurzel?.unmount();
      await new Promise((ok) => { setTimeout(ok, 20); }); // react-dom finishes the unmount before its window goes away
      g.fetch = vorher.fetch;
      if (vorher.window) Object.defineProperty(g, "window", vorher.window); else delete g.window;
    }
  });
});
