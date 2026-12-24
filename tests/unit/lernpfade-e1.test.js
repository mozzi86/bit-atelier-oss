// Plan 2030 E1: learning paths — targets exist, progress is stored and a finished path starts over.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESIGNER_REITER } from "../../packages/nova-designer/src/config/designerNavigation.js";
import { LERNPFADE, lernpfadStand, lernpfadStarten, lernschrittSetzen, naechsterSchritt } from "../../src/lib/lernpfade.js";

const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf-8");
const speicher = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

describe("learning paths", () => {
  it("every step leads to an existing route", () => {
    for (const p of LERNPFADE) for (const s of p.schritte) assert.ok(app.includes(`path="${s.ziel.split("?")[0]}"`), s.ziel);
  });
  it("designer steps open an existing tab; a tab named in the text is the one that opens (finding Q-6)", () => {
    const schritte = LERNPFADE.flatMap((p) => p.schritte).filter((s) => s.ziel.startsWith("/ComplexDesigner"));
    assert.ok(schritte.length >= 4);
    for (const s of schritte) {
      const reiter = DESIGNER_REITER.find((r) => r.key === new URLSearchParams(s.ziel.split("?")[1]).get("tab"));
      assert.ok(reiter, s.ziel);
      if (/Im Reiter/.test(s.anleitung)) assert.ok(s.anleitung.includes(`Im Reiter „${reiter.label}“`), s.anleitung);
    }
  });
  it("the apartment building card is where the step says: above the massing studio (finding Q-6)", () => {
    const seite = readFileSync(new URL("../../packages/nova-designer/src/pages/ComplexDesigner.jsx", import.meta.url), "utf-8");
    const karte = seite.indexOf("<MfhKarte"), studio = seite.indexOf("<MassingStudio");
    assert.ok(karte > 0 && studio > 0);
    const schritt = LERNPFADE[0].schritte.find((s) => s.id === "wohnungen");
    assert.match(schritt.anleitung, karte < studio ? /^Über dem Massing-Studio/ : /^Unter dem Massing-Studio/);
  });
  it("advances step by step and starts over once finished", () => {
    const ort = speicher(), pfad = LERNPFADE[2];
    lernpfadStarten(pfad.id, ort);
    lernschrittSetzen(pfad.id, pfad.schritte[0].id, true, ort);
    assert.equal(naechsterSchritt(pfad, lernpfadStand(ort).erledigt)?.id, pfad.schritte[1].id);
    for (const s of pfad.schritte) lernschrittSetzen(pfad.id, s.id, true, ort);
    assert.equal(naechsterSchritt(pfad, lernpfadStand(ort).erledigt), null);
    lernpfadStarten(pfad.id, ort);
    assert.equal(lernpfadStand(ort).erledigt.length, 0);
  });
  it("broken or unknown entries give an empty state", () => {
    const ort = speicher();
    ort.setItem("bit-atelier-lernpfad", "{");
    assert.deepEqual(lernpfadStand(ort), { aktiv: "", erledigt: [] });
    assert.equal(lernpfadStarten("gibt-es-nicht", ort).aktiv, "");
  });
});
