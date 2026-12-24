// Rows of the open project: a change of the project leaves nothing of the one before (finding D-10).
import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { projektLader } from "@/lib/projektLader";

it("a change clears at once, a late answer of the old project is dropped, a failed load leaves nothing old, a reload keeps the rows", async () => {
  /** @type {Record<string, {ok: (v: string[]) => void, nein: (e: Error) => void}>} */
  const offen = {};
  let zeilen = ["Start"];
  const lade = projektLader((id) => new Promise((ok, nein) => { offen[id] = { ok, nein }; }), (v) => { zeilen = v; }, /** @type {string[]} */ ([]));
  const a = lade("A");
  assert.deepEqual(zeilen, []);
  offen.A.ok(["a1"]); await a;
  const nochmal = lade(), alt = offen.A;
  assert.deepEqual(zeilen, ["a1"], "a reload does not flicker");
  const b = lade("B");
  assert.deepEqual(zeilen, []);
  alt.ok(["a1", "a2"]); await nochmal;
  assert.deepEqual(zeilen, [], "the late answer of A");
  offen.B.nein(new Error("offline"));
  await assert.rejects(b, /offline/);
  assert.deepEqual(zeilen, []);
  const c = lade(); // saved in A, reloaded after the change: the open project, not A
  offen.B.ok(["b1"]); await c;
  assert.deepEqual(zeilen, ["b1"]);
  await lade(null);
  assert.deepEqual(zeilen, []);
});

it("the progress card is mounted anew per project", () => {
  const text = readFileSync(new URL("../../src/components/site/FourDFiveD.jsx", import.meta.url), "utf8");
  assert.match(text, /<BaufortschrittKarte key=\{projektId\}/);
});
