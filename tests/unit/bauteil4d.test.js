// Plan 2030 A4 — element-level 4D.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hatUmriss, planModellBauen, programmAusDatensatz } from "@designer/lib/usePlanModel.js";
import { artenVon, bauteilStand, elementeAusPlan, obergeschosse, reglerZeit, sammelvorgaenge, schluesselAusAuswahl, schluesselAusMesh, sollAnteil, vorgangEnde } from "@designer/lib/bauteil4d.js";
import { regelOeffnungenAusPlan } from "@designer/lib/autoOpenings.js";
import { alsScheduleTasks } from "@/lib/planung/plannerImport.js";

const tasks = [
  { name: "Rohbau EG", trade: "Rohbau", start_date: "2027-03-01", end_date: "2027-04-30" },
  { name: "Dachstuhl", trade: "Zimmerer", start_date: "2027-05-01", end_date: "2027-05-31" },
  { name: "Fenster Sonder", trade: "Fensterbau", start_date: "2027-06-01", end_date: "2027-06-10", bauteil_guids: ["F1"] },
];
const el = [{ guid: "W1", art: "wand", level: 0 }, { guid: "D1", art: "dach", level: 1 }, { guid: "F1", art: "fenster", level: 0 },
  { guid: "F2", art: "fenster", level: 0 }];

describe("bauteilStand", () => {
  it("at 15 April: walls under construction, roof open, explicit window open", () => {
    const r = bauteilStand(tasks, el, Date.parse("2027-04-15"));
    const z = Object.fromEntries(r.elemente.map((e) => [e.guid, e.zustand]));
    assert.deepEqual(z, { W1: "laeuft", D1: "offen", F1: "offen", F2: "offen" });
    assert.deepEqual(r.sichtbar, ["W1"]);
  });
  it("explicit GUID link wins and is marked", () => {
    const r = bauteilStand(tasks, el, Date.parse("2027-07-01"));
    const f1 = r.elemente.find((e) => e.guid === "F1");
    assert.equal(f1.explizit, true);
    assert.equal(f1.zustand, "fertig");
    assert.equal(r.jeArt.fenster.fertig, 2);
  });
  it("element without matching task stays ohne", () => {
    const r = bauteilStand([], el, Date.now());
    assert.equal(r.jeArt.wand.ohne, 1);
    assert.equal(r.sichtbar.length, 0);
  });
  it("elementeAusPlan gives guids per source", () => {
    const e = elementeAusPlan({ customWalls: [{ level: 1 }], customRoofs: [{}] }, (q, x) => `${q}:${x._idx}`);
    assert.deepEqual(e.map((x) => x.guid), ["customWalls:0", "customRoofs:0"]);
  });
});

describe("programmAusDatensatz", () => {
  it("hull from the record, load defaults when fields are missing", () => {
    const p = programmAusDatensatz({ storeys: 2, storeyHeight: 2.8, untergeschosse: 1 });
    assert.deepEqual([p.storeys, p.storeyHeight, p.untergeschosse, p.geschosse], [2, 2.8, 1, null]);
    assert.equal(programmAusDatensatz(null).storeys, 4);
  });
  it("a project without building outline has no hull elements, drawn ones still count (finding A-3)", () => {
    const plan = (/** @type {any} */ m) => { const bp = programmAusDatensatz(m); return { model: planModellBauen(bp, m), hatHuelle: hatUmriss(bp), dachform: "sattel", customWalls: m?.customWalls }; };
    const guid = (/** @type {string} */ q, /** @type {any} */ x) => `${q}:${x._idx}`;
    assert.deepEqual(elementeAusPlan(plan(null), guid), []);
    assert.deepEqual(elementeAusPlan(plan({ customWalls: [{ level: 0 }] }), guid).map((e) => e.guid), ["customWalls:0"]);
    const mit = plan({ storeys: 1, footprintM: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 6 }, { x: 0, z: 6 }] });
    assert.equal(elementeAusPlan(mit, guid).filter((e) => e.art === "wand").length, 4);
  });
});

describe("wording as in practice", () => {
  const T = (/** @type {string} */ name, /** @type {string} */ s, /** @type {string} */ e) => ({ name, start_date: s, end_date: e });
  const plan = [
    T("Bodenplatte WU-Beton", "2027-03-15", "2027-03-19"), T("Kelleraußenwände WU-Beton, Innenwände KG", "2027-03-22", "2027-04-09"),
    T("Kellerdecke Elementdecke, Kellertreppe", "2027-04-12", "2027-04-16"), T("Mauerwerk EG (Ziegel 36,5)", "2027-04-19", "2027-04-30"),
    T("Decke über EG mit Randbalken, Treppe", "2027-05-03", "2027-05-07"), T("Mauerwerk DG Kniestock und Giebel", "2027-05-17", "2027-05-28"),
    T("Dachstuhl 42°", "2027-05-31", "2027-06-11"), T("Dachdeckung Betondachstein", "2027-06-14", "2027-07-02"),
    T("Sanitär Rohinstallation, Vorwände", "2027-07-05", "2027-07-30"), T("Heizung Verteilung, Lüftung Abluft Rohbau", "2027-07-12", "2027-07-25"),
  ];
  const els = [[-1, "wand"], [0, "wand"], [1, "wand"], [-2, "decke"], [-1, "decke"], [0, "decke"], [-1, "treppe"], [0, "treppe"], [0, "dach"]]
    .map(([level, art]) => ({ guid: `${art}${level}`, art: String(art), level: Number(level) }));
  it("follows the storeys: late April the cellar stands, the ground floor walls run", () => {
    const r = bauteilStand(plan, els, Date.parse("2027-04-24"));
    const z = Object.fromEntries(r.elemente.map((e) => [e.guid, e.zustand]));
    assert.deepEqual(z, { "wand-1": "fertig", wand0: "laeuft", wand1: "offen", "decke-2": "fertig", "decke-1": "fertig", decke0: "offen",
      "treppe-1": "fertig", treppe0: "offen", dach0: "offen" });
  });
  it("building services never build walls, the roof is finished with the covering", () => {
    assert.deepEqual(artenVon({ name: "Sanitär Rohinstallation, Vorwände" }), []);
    assert.deepEqual(artenVon({ name: "Heizung Verteilung, Lüftung Abluft Rohbau" }), []);
    // finding A-8: the trade decides too, whatever element the name mentions
    for (const [name, trade] of [["Leitungen Decke EG", "Elektro"], ["Schlitze Wand EG", "Sanitär"], ["TGA Rohbau", "TGA"], ["Leitungen Decke EG", ""]]) assert.deepEqual(artenVon({ name, trade }), [], name);
    for (const trade of ["Rohbau / Putz", "Maurer- und Putzarbeiten", "Rohbau", "Bauleitung"]) assert.deepEqual(artenVon({ name: "Mauerwerk EG", trade }), ["wand"], trade);
    const mitElektro = [...plan, { ...T("Schlitze Wand EG", "2027-10-16", "2027-11-16"), trade: "Elektro" }];
    assert.equal(bauteilStand(mitElektro, els, Date.parse("2027-05-16")).elemente.find((e) => e.guid === "wand0")?.zustand, "fertig");
    assert.equal(bauteilStand(plan, els, Date.parse("2027-06-12")).elemente.find((e) => e.art === "dach")?.zustand, "laeuft");
    assert.equal(bauteilStand(plan, els, Date.parse("2027-07-03")).sichtbar.length, els.length);
  });
  it("a structural task that mentions services still builds its elements (finding A-8)", () => {
    for (const [name, trade, art] of [["Decke EG schalen, Leitungen einlegen, betonieren", "Rohbau", "decke"], ["Mauerwerk EG inkl. HLS-Schlitze", "Rohbau", "wand"],
      ["Mauerwerk EG, Aussparungen TGA", "Maurerarbeiten", "wand"], ["Mauerwerk EG", "Hochbau + TGA", "wand"], ["Decke EG, Leitungen einlegen", "Betonbau", "decke"]]) {
      assert.deepEqual(artenVon({ name, trade }), [art], `${name} / ${trade}`);
      const r = bauteilStand([{ ...T(name, "2026-12-14", "2027-01-13"), trade }], [{ guid: "x", art, level: 0 }], Date.parse("2027-01-28"));
      assert.equal(r.elemente[0].zustand, "fertig", name);
    }
    // services alone name no element, "Hochbau" alone does not say which one
    for (const [name, trade] of [["Leitungen einlegen", "Rohbau"], ["Baustelle einrichten", "Hochbau"], ["Mauerwerk EG inkl. HLS-Schlitze", "Elektro"]]) assert.deepEqual(artenVon({ name, trade }), [], name);
  });
  it("studio meshes carry the same keys as the element list", () => {
    const g = (/** @type {string} */ q, /** @type {any} */ id) => `${q}:${id}`;
    const l = elementeAusPlan({ model: { walls: [{ level: 0, edge: 2 }], slabs: [{ level: -1 }] }, dachform: "sattel", customWalls: [{ level: 1, _idx: 7 }],
      envOpenings: [{ level: 0, _idx: 3 }], customWindows: [{ _idx: 4, wallIdx: 7 }] }, (q, x) => g(q, x._idx));
    const m = [{ kind: "wallShell", level: 0, edge: 2 }, { kind: "slab", level: -1 }, { kind: "globalroof" }, { kind: "wall", id: 7 },
      { kind: "window", layer: "openings", scope: "env", id: 3 }, { kind: "window", layer: "openings", id: 4 }].map((u) => schluesselAusMesh(u, g));
    assert.deepEqual(new Set(l.map((e) => e.guid)), new Set(m));
    assert.equal(l.find((e) => e.quelle === "customWindows")?.level, 1);
    assert.equal(schluesselAusMesh({ kind: "zone", id: 1 }, g), null);
  });
});

describe("summary tasks of an imported plan (finding A-2)", () => {
  const V = (/** @type {string} */ gliederung, /** @type {string} */ name, /** @type {string} */ start, /** @type {string} */ ende) => ({ zeile: 1, gliederung, ebene: gliederung.split(".").length - 1, name,
    start, ende, bucket: "", fortschritt: 0, erledigt: false });
  const plan = [V("1", "Rohbau", "2027-01-01", "2027-06-30"), V("1.1", "Mauerwerk EG", "2027-01-10", "2027-01-31"), V("1.2", "Mauerwerk 1.OG", "2027-02-10", "2027-02-28"),
    V("10", "Rohbau Garage", "2027-08-01", "2027-08-31")];
  const waende = [0, 1].map((level) => ({ guid: `w${level}`, art: "wand", level }));
  const zustand = (/** @type {any[]} */ t) => bauteilStand(t, waende, Date.parse("2027-02-05")).elemente.map((e) => e.zustand);
  const tasks = alsScheduleTasks(plan, { projektId: "p", datei: "a.xlsx" });
  it("the sub-tasks decide, not the span of the summary", () => {
    assert.deepEqual([...sammelvorgaenge(tasks)].map((t) => t.planner_gliederung), ["1"]);
    assert.deepEqual(zustand(tasks.slice(0, 3)), ["fertig", "offen"]);
  });
  it("without imported sub-task (or only in another file) the summary counts by its words", () => {
    assert.deepEqual(zustand([tasks[0]]), ["laeuft", "laeuft"]);
    assert.equal(sammelvorgaenge([tasks[0], { ...tasks[1], planner_datei: "b.xlsx" }, tasks[3]]).size, 0);
  });
  it("elements a summary lists by GUID stay linked", () => {
    const mit = [{ ...tasks[0], bauteil_guids: ["w1"] }, ...tasks.slice(1, 3)];
    assert.deepEqual(zustand(mit), ["fertig", "laeuft"]);
  });
});

describe("spellings of the upper storeys (finding A-4)", () => {
  const waende = [0, 1, 2, 3].map((level) => ({ guid: `w${level}`, art: "wand", level }));
  for (const f of [(n) => `${n}. Obergeschoss`, (n) => `OG ${n}`, (n) => `OG${n}`, (n) => `${n}. og`, (n) => `${n}.OG`, (n) => `Obergeschoss ${n}`, (n) => `${n} OG`]) {
    it(`"Mauerwerk ${f(1)}" builds the 1st upper storey only`, () => {
      const plan = [1, 2, 3].map((n) => ({ name: `Mauerwerk ${f(n)}`, start_date: `2027-0${n + 1}-01`, end_date: `2027-0${n + 1}-28` }));
      const z = (/** @type {string} */ tag) => bauteilStand(plan, waende, Date.parse(tag)).elemente.map((e) => e.zustand);
      assert.deepEqual(z("2027-02-15"), ["ohne", "laeuft", "offen", "offen"]);
      assert.deepEqual(z("2027-03-10"), ["ohne", "fertig", "laeuft", "offen"]);
    });
  }
  it("numbers that are no storey", () => {
    const og = (/** @type {string} */ name, /** @type {string} */ g = "") => obergeschosse({ name, planner_gliederung: g });
    assert.deepEqual(og("1. OG 2. Abschnitt"), [1]);
    assert.deepEqual(og("1.2 OG Mauerwerk"), []);
    assert.deepEqual(og("2 OG Mauerwerk", "2"), []);
    assert.deepEqual(og("1.2 1. OG Mauerwerk", "1.2"), [1]);
    assert.deepEqual(og("Mauerwerk OG 17,5 cm"), []);
    assert.deepEqual(og("Mauerwerk OG 24 cm"), []);
    assert.deepEqual(og("BA 2 OG Mauerwerk"), []);
    assert.deepEqual(og("Rohbau 3 Obergeschosse"), []);
    assert.deepEqual(og("Mauerwerk EG"), []);
  });
  it("lists and ranges", () => {
    const og = (/** @type {string} */ name) => obergeschosse({ name });
    assert.deepEqual(og("Mauerwerk 1. und 2. OG"), [1, 2]);
    assert.deepEqual(og("Mauerwerk 1.-3. OG"), [1, 2, 3]);
    assert.deepEqual(og("Mauerwerk OG 1 bis 3"), [1, 2, 3]);
    assert.deepEqual(og("Mauerwerk OG 1, 2"), [1, 2]);
    assert.deepEqual(og("Decke 1. OG und 2. OG"), [1, 2]);
  });
  it("lists and ranges without dots, ranges that repeat the storey word", () => {
    for (const [name, soll] of /** @type {Array<[string, number[]]>} */ ([["Mauerwerk 1-3 OG", [1, 2, 3]], ["Mauerwerk 1 bis 3 OG", [1, 2, 3]], ["Mauerwerk 1 + 2 OG", [1, 2]], ["Mauerwerk 1, 2 und 3 OG", [1, 2, 3]],
      ["Mauerwerk 1-3. OG", [1, 2, 3]], ["Mauerwerk 1. OG bis 3. OG", [1, 2, 3]], ["Mauerwerk 1.OG–3.OG", [1, 2, 3]], ["1. Obergeschoss bis 3. Obergeschoss", [1, 2, 3]], ["Decke 1. OG, 3. OG", [1, 3]],
      ["Mauerwerk OG 1 - OG 3", [1, 2, 3]], ["OG 1 OG 2", [1, 2]]])) assert.deepEqual(obergeschosse({ name }), soll, name);
    const z = bauteilStand([{ name: "Mauerwerk 1-3 OG", start_date: "2027-02-01", end_date: "2027-02-28" }], waende, Date.parse("2027-03-10"));
    assert.deepEqual(z.elemente.map((e) => e.zustand), ["ohne", "fertig", "fertig", "fertig"]);
  });
  it("lots, phases, weeks and quantities are no storeys, then all upper storeys count", () => {
    for (const name of ["Los 3 OG Mauerwerk", "Takt 3 OG Wände", "Phase 2 OG Wände", "Bauphase 2 OG Wände", "KW 5 OG Mauerwerk", "KW 5-7 OG Mauerwerk", "Mauerwerk OG 4 Wochen", "Mauerwerk OG 10 Tage",
      "Mauerwerk OG 3 Wohnungen", "Wände OG 6 Stück", "Mauerwerk 36,5 OG", "Mauerwerk OG 17,5"]) {
      assert.deepEqual(obergeschosse({ name }), [], name);
      const z = bauteilStand([{ name: name.includes("Mauerwerk") ? name : `Mauerwerk ${name}`, start_date: "2027-02-01", end_date: "2027-02-28" }], waende, Date.parse("2027-03-10"));
      assert.deepEqual(z.elemente.map((e) => e.zustand), ["ohne", "fertig", "fertig", "fertig"], name);
    }
    for (const [name, soll] of /** @type {Array<[string, number[]]>} */ ([["Los 3, 2. OG Mauerwerk", [2]], ["KW 5 Mauerwerk 2 OG", [2]], ["Beton C25/30, 2. OG", [2]], ["Los 3 OG 2 Mauerwerk", [2]], ["OG 1 WE 3", [1]],
      ["Mauerwerk OG 2, 4 Wochen", [2]], ["Mauerwerk 2. OG 4 Wochen", [2]], ["Haus 1 und 2. OG", [2]]])) assert.deepEqual(obergeschosse({ name }), soll, name);
  });
});

describe("rule windows and automatic entrance (finding A-5)", () => {
  const bp = programmAusDatensatz({ storeys: 2, footprintM: [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 6 }, { x: 0, z: 6 }] });
  const plan = { model: planModellBauen(bp, null), hatHuelle: hatUmriss(bp), dachform: "flach", entranceCfg: { enabled: true, edge: 0 }, autoFenster: /** @type {any} */ (null), envOpenings: /** @type {any[]} */ ([]) };
  const g = (/** @type {string} */ q, /** @type {any} */ x) => `${q}:${x?._idx ?? x}`;
  const liste = (/** @type {any} */ p) => elementeAusPlan({ ...p, regelOeffnungen: regelOeffnungenAusPlan(p) }, g).filter((e) => e.art === "fenster");
  it("every rule opening of the studio has its element, by mesh and by selection", () => {
    const keys = new Set(liste(plan).map((e) => e.guid));
    const regel = regelOeffnungenAusPlan(plan);
    assert.ok(regel.some((o) => o.kind === "door") && regel.some((o) => o.kind === "window"));
    for (const o of regel) {
      assert.ok(keys.has(schluesselAusMesh({ layer: "openings", kind: o.kind, scope: "auto", level: o.level, edge: o.edge }, g) ?? ""));
      assert.ok(keys.has(schluesselAusAuswahl({ type: "autowin", kind: o.kind, level: o.level, edge: o.edge }, g) ?? ""));
    }
    assert.equal(keys.size, new Set(regel.filter((o) => o.kind === "window").map((o) => `${o.level}:${o.edge}`)).size + 1);
    assert.equal(liste(plan).length, keys.size);
  });
  it("finished with the window task, so they are shown", () => {
    const l = liste(plan);
    assert.equal(bauteilStand([{ name: "Fenster", start_date: "2027-03-01", end_date: "2027-03-31" }], l, Date.parse("2027-04-01")).sichtbar.length, l.length);
  });
  it("switched off for the house: only the door; no own outline: none", () => {
    assert.deepEqual(liste({ ...plan, autoFenster: { aus: true } }).map((e) => e.guid), ["huelle|fenster|0|tuer0"]);
    assert.deepEqual(liste({ ...plan, hatHuelle: false }), []);
  });
});

describe("last planned day (finding D-9)", () => {
  const wand = [{ guid: "w", art: "wand", level: 0 }];
  const am = (/** @type {any} */ t, /** @type {number} */ ms) => bauteilStand([{ name: "Mauerwerk EG", ...t }], wand, ms).elemente[0].zustand;
  const uhr = (/** @type {number} */ tag, /** @type {number} */ h) => new Date(2026, 11, tag, h).getTime();

  it("a plain end day belongs to the task, a timestamp counts as it stands", () => {
    const t = { start_date: "2026-12-23", end_date: "2026-12-23" };
    assert.deepEqual([am(t, uhr(23, 10)), am(t, uhr(24, 0))], ["laeuft", "fertig"]);
    assert.ok(/** @type {number} */ (sollAnteil(t, uhr(23, 10))) < 1);
    const zeit = { start_date: "2026-12-23T07:00:00Z", end_date: "2026-12-23T16:00:00Z" };
    assert.equal(am(zeit, Date.parse("2026-12-23T16:00:00Z")), "fertig");
    assert.ok(Number.isNaN(vorgangEnde("x")) && Number.isNaN(vorgangEnde(undefined)));
  });

  it("the right end of the sliders still finishes the last task, on the day the plan names", () => {
    const t = { start_date: "2026-12-01", end_date: "2026-12-23" }, von = Date.parse(t.start_date), bis = vorgangEnde(t.end_date);
    for (const schritt of [12 * 3600 * 1000, 24 * 3600 * 1000]) {
      const letzter = von + Math.floor((bis - von) / schritt) * schritt; // the browser stops at the last whole step
      assert.equal(am(t, letzter), "laeuft");
      assert.equal(am(t, reglerZeit(letzter, bis, schritt)), "fertig");
      assert.equal(reglerZeit(von, bis, schritt), von);
    }
    assert.equal(new Date(bis).getDate(), 23);
  });
});
