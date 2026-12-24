// Unit tests of planWunsch.js (page "Pläne", 23.12.2026): link → wish → target in the studio. Invalid links must give nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLAN_PARAMETER, planWunschAusParam, planWunschSuche, planWunschZiel } from "@designer/lib/planWunsch.js";

const lesen = (/** @type {string} */ s) => planWunschAusParam(new URLSearchParams(s));
const STAND = { ebenen: [-1, 0, 1], ausschnitte: [{ id: "v1", type: "grundriss" }, { id: "v2", type: "schnitt" }, { id: "v3", type: "3d" }] };

test("hin und zurück je Art", () => {
  /** @type {import("@designer/lib/planWunsch.js").PlanWunsch[]} */
  const alle = [
    { art: "grundriss", level: 0, format: "pdf" }, { art: "grundriss", level: -1, format: "dxf" },
    { art: "schnitt", achse: "x", format: "pdf" }, { art: "schnitt", achse: "z", format: "pdf" },
    { art: "ansicht", richtung: "nord", format: "pdf" }, { art: "ausschnitt", ausschnitt: "v 1&x=2", format: "pdf" },
    { art: "plansatz", format: "pdf" }, { art: "plansatz", blatt: "iso", format: "pdf" }, { art: "plansatz", blatt: "expose", format: "pdf" },
    { art: "paket", format: "zip" }, { art: "modell", format: "ifc" },
  ];
  for (const w of alle) assert.deepEqual(lesen(planWunschSuche(w)), w);
  assert.equal(planWunschSuche({ art: "schnitt", achse: "z", format: "pdf" }), "tab=bim&plan=schnitt&achse=b&format=pdf");
});

test("jeder Parameter eines Wunsches steht in PLAN_PARAMETER (sonst bliebe er in der URL)", () => {
  for (const w of /** @type {any[]} */ ([{ art: "grundriss", level: 0, format: "pdf" }, { art: "ausschnitt", ausschnitt: "a", format: "pdf" }, { art: "plansatz", blatt: "expose", format: "pdf" }, { art: "ansicht", richtung: "ost", format: "pdf" }, { art: "schnitt", achse: "x", format: "pdf" }])) {
    for (const k of new URLSearchParams(planWunschSuche(w)).keys()) assert.ok(k === "tab" || PLAN_PARAMETER.includes(k), k);
  }
});

test("ungültige Links geben null", () => {
  for (const s of ["", "tab=bim", "plan=grundriss&geschoss=0", "plan=grundriss&format=pdf", "plan=grundriss&geschoss=1.5&format=pdf", "plan=grundriss&geschoss=&format=pdf",
    "plan=schnitt&format=pdf", "plan=schnitt&achse=c&format=pdf", "plan=schnitt&achse=a&format=dxf", "plan=ansicht&richtung=oben&format=pdf", "plan=ausschnitt&format=pdf",
    "plan=plansatz&blatt=toString&format=pdf", "plan=plansatz&blatt=&format=pdf", "plan=paket&format=pdf", "plan=modell&format=zip", "plan=toString&format=pdf", "plan=grundriss&geschoss=0&format=dwg", "plan=schnitt&achse=toString&format=pdf"]) {
    assert.equal(lesen(s), null, s);
  }
});

test("Ziel im Studio je Art", () => {
  const ziel = (/** @type {any} */ w) => /** @type {any} */ (planWunschZiel(w, STAND));
  assert.deepEqual({ ...ziel({ art: "grundriss", level: -1, format: "dxf" }) }, { view: "grundriss", level: -1, achse: null, richtung: null, ausschnitt: null, vorschau: "dxf", blatt: null });
  assert.equal(ziel({ art: "schnitt", achse: "z", format: "pdf" }).achse, "z");
  assert.equal(ziel({ art: "ansicht", richtung: "west", format: "pdf" }).richtung, "west");
  assert.equal(ziel({ art: "ausschnitt", ausschnitt: "v2", format: "pdf" }).ausschnitt.id, "v2");
  // by name: the page number follows from the set the studio builds (an open draft can have another number of storeys)
  assert.deepEqual([ziel({ art: "plansatz", blatt: "expose", format: "pdf" }).vorschau, ziel({ art: "plansatz", blatt: "expose", format: "pdf" }).blatt], ["plansatz", "expose"]);
  assert.equal(ziel({ art: "plansatz", format: "pdf" }).blatt, null);
  assert.equal(ziel({ art: "paket", format: "zip" }).vorschau, "paket");
  assert.equal(ziel({ art: "modell", format: "ifc" }).vorschau, "ifc");
});

test("ein verschwundenes Geschoss oder ein gelöschter Ausschnitt ist ein Fehler, nie ein anderes Blatt", () => {
  for (const w of /** @type {any[]} */ ([{ art: "grundriss", level: 2, format: "pdf" }, { art: "ausschnitt", ausschnitt: "weg", format: "pdf" }, { art: "ausschnitt", ausschnitt: "v3", format: "pdf" }, { art: "ausschnitt", ausschnitt: "v2", format: "dxf" }])) {
    assert.ok("fehler" in planWunschZiel(w, STAND), JSON.stringify(w));
  }
});
