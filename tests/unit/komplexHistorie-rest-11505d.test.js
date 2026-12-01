// 115-05d rest (C-5 and input groups): typing into one field of the site group is one undo step; a state taken over from elsewhere
// rebases the page history (kept when the site group's core did not change, empty when it did - the group is one unit, K6c).
import { test } from "node:test";
import assert from "node:assert/strict";
import { leereKomplexHistorie, aufzeichnen, eingabeEnde, gesteStart, gesteEnde, schrittZurueck, schrittVor, komplexHistorieUmbasieren } from "@core/lib/komplexHistorie.js";
import { KOMPLEX_LAGE_GRUPPE, KOMPLEX_ABGELEITET } from "@core/lib/abgleich/komplexAbgleich.js";

const KERN = KOMPLEX_LAGE_GRUPPE.filter((k) => !KOMPLEX_ABGELEITET.includes(k));
const st = (/** @type {number} */ n) => ({ nordwinkel: n, buildings: [], site_area: 100 });

test("typing into one field is one step until the field loses focus", () => {
  let h = leereKomplexHistorie();
  // "1", "12", "123" typed into the north angle field: each keystroke reports the state before it
  for (const n of [0, 1, 12]) h = aufzeichnen(h, st(n), { label: "Nordwinkel", gruppe: "nordwinkel#1" });
  assert.equal(h.past.length, 1);
  assert.deepEqual(h.past[0].werte, st(0), "the step holds the state before the first keystroke");
  // another field (other input element) is a new step, even with the same store field
  h = aufzeichnen(h, st(123), { gruppe: "nordwinkel#2" });
  assert.equal(h.past.length, 2);
  // the focus left the field: typing into it again is a new step
  h = eingabeEnde(h);
  h = aufzeichnen(h, st(124), { gruppe: "nordwinkel#2" });
  assert.equal(h.past.length, 3);
  // a change without a group (a drag, a button) ends the group as well
  h = aufzeichnen(h, st(125));
  h = aufzeichnen(h, st(126), { gruppe: "nordwinkel#2" });
  assert.equal(h.past.length, 5);
  assert.equal(eingabeEnde(leereKomplexHistorie()).gruppe, null);
});

test("an undo or a new gesture closes the input group", () => {
  let h = aufzeichnen(leereKomplexHistorie(), st(0), { gruppe: "g" });
  const r = schrittZurueck(h, st(5));
  assert.ok(r);
  h = aufzeichnen(r.historie, st(0), { gruppe: "g" });
  assert.equal(h.past.length, 1, "after the undo the same field makes a new step");
  assert.equal(h.future.length, 0, "and the redo branch is gone");
  h = gesteStart(h);
  h = aufzeichnen(h, st(1));
  h = aufzeichnen(h, st(2));
  h = gesteEnde(h);
  assert.equal(h.past.length, 2, "the drag is one step");
  h = aufzeichnen(h, st(3), { gruppe: "g" });
  assert.equal(h.past.length, 3, "the group did not survive the gesture");
});

test("the first keystroke inside the closing window of the click's gesture still joins its input group", () => {
  // click into the field = pointer down/up; the gesture closes 80 ms later - the first keystroke falls inside it
  let h = gesteStart(leereKomplexHistorie());
  h = aufzeichnen(h, st(0), { gruppe: "nord#1" });
  h = gesteEnde(h);
  h = aufzeichnen(h, st(1), { gruppe: "nord#1" });
  h = aufzeichnen(h, st(12), { gruppe: "nord#1" });
  assert.equal(h.past.length, 1, "typing 123 is one step");
  assert.deepEqual(h.past[0].werte, st(0));
  // and a drag change inside that same window still makes its own gesture step (the typed step did not mark the gesture)
  let d = gesteStart(leereKomplexHistorie());
  d = aufzeichnen(d, st(0), { gruppe: "nord#1" });
  d = aufzeichnen(d, st(5));
  d = aufzeichnen(d, st(6));
  assert.equal(d.past.length, 2);
});

test("a further keystroke inside the group clears the redo branch", () => {
  let h = aufzeichnen(leereKomplexHistorie(), st(0), { gruppe: "a" });
  h = { ...h, future: [{ nr: 1, label: "", werte: st(9) }] };
  const weiter = aufzeichnen(h, st(1), { gruppe: "a" });
  assert.equal(weiter.past.length, 1);
  assert.equal(weiter.future.length, 0);
});

test("rebase: a take-over that leaves the site core alone keeps the history as it is (same object)", () => {
  let h = aufzeichnen(leereKomplexHistorie(), st(0));
  h = aufzeichnen(h, st(1));
  const r = schrittZurueck(h, st(2));
  assert.ok(r);
  h = r.historie;
  // only the derived site area differs (another writer recomputed it): no core change
  const alt = st(1), neu = { ...st(1), site_area: 250 };
  assert.equal(komplexHistorieUmbasieren(h, alt, neu, KERN), h);
  assert.equal(komplexHistorieUmbasieren(h, alt, { ...alt }, KERN), h);
  // undo / redo still work after it
  assert.ok(schrittZurueck(h, st(1)));
  assert.ok(schrittVor(h, st(1)));
});

test("rebase: a take-over that changes the site core starts empty - the unit is never mixed (K6c)", () => {
  let h = aufzeichnen(leereKomplexHistorie(), st(0));
  h = aufzeichnen(h, st(1));
  const neu = { ...st(1), buildings: [{ id: "fremd", x: 1, y: 2 }] };
  const leer = komplexHistorieUmbasieren(h, st(1), neu, KERN);
  assert.deepEqual([leer.past.length, leer.future.length], [0, 0]);
  // an open drag stays open: its remaining moves are still one step
  const imZiehen = komplexHistorieUmbasieren(gesteStart(h), st(1), neu, KERN);
  assert.equal(imZiehen.ziehe, true);
  let weiter = aufzeichnen(imZiehen, neu);
  weiter = aufzeichnen(weiter, { ...neu, nordwinkel: 9 });
  assert.equal(weiter.past.length, 1);
  // an empty history stays the same object
  const nichts = leereKomplexHistorie();
  assert.equal(komplexHistorieUmbasieren(nichts, st(1), neu, KERN), nichts);
  // without a field list every key decides
  assert.equal(komplexHistorieUmbasieren(h, { a: 1 }, { a: 2 }).past.length, 0);
  assert.equal(komplexHistorieUmbasieren(h, { a: 1 }, { a: 1 }), h);
});
