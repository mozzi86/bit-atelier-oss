// Plan 2030 D2: reported progress against the schedule.
import { it } from "node:test";
import assert from "node:assert/strict";
import { fortschritt, fortschrittGruppen, fortschrittTicket, istStand, meldeStichtag, meldung, tagebuchVorschlaege, vergleichsZeit } from "@designer/lib/bauFortschritt.js";
import { bauteilStand, schluesselAusAuswahl } from "@designer/lib/bauteil4d.js";

const m = (guids, stand, datum, created = "") => ({ guids, stand, datum, created_date: created });

it("latest report up to the day counts; a correction on the same day wins", () => {
  const l = [m(["a", "b"], "laeuft", "2027-03-01"), m(["a"], "fertig", "2027-03-05", "1"), m(["a"], "laeuft", "2027-03-05", "2"), m(["b"], "fertig", "2027-04-01")];
  const ist = istStand(l, "2027-03-31");
  assert.deepEqual([ist.get("a").stand, ist.get("b").stand], ["laeuft", "laeuft"]);
});

it("at the end of the schedule reports count until now, before it only up to the chosen date", () => {
  assert.deepEqual([meldeStichtag(100, 1e9, 2e9), meldeStichtag(1e9, 1e9, 2e9), meldeStichtag(1e9, 1e9, 5)], [100, 2e9, 1e9]);
});

it("only a report shows a delay; without one the element is unreported; without task nothing is judged", () => {
  const soll = [["a", "fertig"], ["b", "fertig"], ["c", "laeuft"], ["d", "offen"], ["e", "offen"], ["f", "ohne"], ["g", "laeuft"]].map(([guid, zustand]) => ({ guid, art: "wand", level: 0, zustand, vorgang: "Mauerwerk" }));
  const z = fortschritt(soll, istStand([m(["a"], "laeuft", "2027-01-01"), m(["d", "f"], "laeuft", "2027-01-01"), m(["g"], "offen", "2027-01-01")], "2027-02-01"));
  assert.deepEqual(z.map((x) => x.urteil), ["verzug", "ungemeldet", "ungemeldet", "voraus", "ok", "ohne", "verzug"]);
  const [g] = fortschrittGruppen(z);
  assert.deepEqual([g.schluessel, g.verzug, g.voraus, g.ungemeldet, g.sollFertig], ["wand|0", 2, 1, 2, 2]);
  const t = fortschrittTicket(g, { projektId: "p", name: "Wände EG", tag: "2027-02-01", t: (s) => s });
  assert.deepEqual([t.title, t.bauteil_guids, t.element_guid], ["Verzug: Wände EG (2 von 7)", ["a", "g"], ""]);
});

it("the diary suggests only what it names, and never what is reported already", () => {
  const el = [{ guid: "w0", art: "wand", level: 0 }, { guid: "w1", art: "wand", level: 1 }, { guid: "d0", art: "decke", level: 0 }];
  const tb = [{ id: "t1", datum: "2027-03-02", firmen: [{ arbeiten: "Mauerwerk EG; Elektro Decke, Aufräumen" }] }];
  assert.deepEqual(tagebuchVorschlaege(tb, el, []), [{ tagebuchId: "t1", datum: "2027-03-02", text: "Mauerwerk EG", guids: ["w0"] }]);
  assert.deepEqual(tagebuchVorschlaege(tb, el, [m(["w0"], "laeuft", "2027-03-02")]), []);
});

it("a report needs elements, a state and a day that is not in the future; the evidence names its source", () => {
  const e = { projektId: "p", guids: ["a", "a"], stand: "fertig", datum: "2027-03-01", heute: "2027-03-02" };
  assert.deepEqual([meldung(e).guids, meldung(e).quelle, meldung({ ...e, dokumentId: "x" }).quelle], [["a"], "haken", "foto"]);
  assert.throws(() => meldung({ ...e, datum: "2027-03-03" }), /Zukunft/);
  assert.throws(() => meldung({ ...e, guids: [] }), /Kein Bauteil/);
});

it("selection of the studio → the key of the schedule", () => {
  const g = (q, id) => `${q}:${id}`;
  assert.deepEqual([schluesselAusAuswahl({ type: "hullwall", level: 0, edge: 2 }, g), schluesselAusAuswahl({ type: "opening", index: 3, scope: "env" }, g), schluesselAusAuswahl({ type: "zone", index: 1 }, g)], ["huelle|wand|0|2", "envOpenings:3", null]);
});

it("a chosen day in the future shows no delay and no missing report, only what is ahead (finding D-3)", () => {
  const tasks = [{ name: "Mauerwerk EG", start_date: "2026-12-01", end_date: "2027-02-26" }, { name: "Decke EG", start_date: "2027-01-10", end_date: "2027-02-01" }];
  const el = [{ guid: "w", art: "wand", level: 0 }, { guid: "d", art: "decke", level: 0 }, { guid: "s", art: "stuetze", level: 0 }];
  const ist = istStand([m(["w"], "laeuft", "2026-12-22")], "2027-03-15");
  const soll = bauteilStand(tasks, el, Date.parse("2027-03-15")).elemente;
  assert.deepEqual(fortschritt(soll, ist).map((z) => z.urteil), ["verzug", "ungemeldet", "ohne"], "the same day once it has come");
  const z = fortschritt(soll, ist, true);
  assert.deepEqual(z.map((x) => x.urteil), ["kuenftig", "kuenftig", "ohne"]);
  assert.ok(fortschrittGruppen(z).every((g) => g.verzug === 0 && g.ungemeldet === 0));
  assert.deepEqual(fortschritt([{ ...soll[0], zustand: "offen" }], ist, true).map((x) => x.urteil), ["voraus"]);
});

it("a later hour of today is compared as now, not as the future: a delay stays and none is made up (finding D-3)", () => {
  const um = (/** @type {number} */ tag, /** @type {number} */ h, min = 0) => new Date(2026, 11, tag, h, min).getTime();
  const jetzt = um(23, 10), el = [{ guid: "w", art: "wand", level: 0 }, { guid: "d", art: "decke", level: 0 }];
  // the wall is late since 10 December, the slab is planned until the end of today
  const tasks = [{ name: "Mauerwerk EG", start_date: "2026-12-01", end_date: "2026-12-10" }, { name: "Decke EG", start_date: "2026-12-15", end_date: "2026-12-23" }];
  const ist = istStand([m(["w", "d"], "laeuft", "2026-12-22")], "2026-12-23");
  for (const ms of [um(23, 1), um(23, 13), um(23, 23, 59)]) {
    const z = vergleichsZeit(ms, jetzt);
    assert.deepEqual(fortschritt(bauteilStand(tasks, el, z).elemente, ist, z > jetzt).map((x) => x.urteil), ["verzug", "ok"], new Date(ms).toString());
  }
  assert.ok(vergleichsZeit(um(24, 1), jetzt) > jetzt, "tomorrow is the future");
  assert.equal(vergleichsZeit(um(22, 13), jetzt), um(22, 13), "an earlier day stays as chosen");
});
