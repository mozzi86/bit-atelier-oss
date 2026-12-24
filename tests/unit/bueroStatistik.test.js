// Plan 2030 B3: office statistics — hand-checked figures, no names in the result, NDA projects and small groups held back.
import { it } from "node:test";
import assert from "node:assert/strict";
import { bueroStatistik, exportZeilen, kalendertage, kennzahl } from "@/lib/controlling/bueroStatistik.js";

const efh = { gebaeudeart: "efh", massnahme: "neubau", standard: "mittel" };
const projekte = [
  { id: "a", name: "Muster A", status: "completed", building_area: 200, bauaufgabe: efh },
  { id: "b", name: "Muster B", status: "completed", building_area: 100, bauaufgabe: efh },
  { id: "c", name: "Muster C", status: "completed", bauaufgabe: efh },
  { id: "n", name: "Geheim", status: "completed", nda: true, building_area: 100 },
  { id: "l", name: "Läuft", status: "construction", building_area: 100 },
];
const k = (project_id, stufe, betrag) => ({ project_id, stufe, betrag, datum: "2026-01-01" });
const d = {
  projekte,
  kosten: [k("a", "kostenberechnung", 400000), k("a", "kostenfeststellung", 500000), k("b", "kostenfeststellung", 300000), k("n", "kostenfeststellung", 9e6), k("l", "kostenfeststellung", 9e6)],
  nachtraege: [{ project_name: "Muster A", status: "approved", cost_impact: 50000 }, { project_id: "a", status: "rejected", cost_impact: 7 }],
  termine: [
    { project_id: "a", gewerk_lb: "012", start_date: "2026-03-01T08:00:00Z", end_date: "2026-03-10T17:00:00Z", ist_beginn: "2026-03-01", ist_ende: "2026-03-15" },
    { project_id: "b", gewerk_lb: "012", start_date: "2026-03-01", end_date: "2026-03-10", ist_beginn: "2026-03-01", ist_ende: "2026-03-05" },
    { project_id: "c", gewerk_lb: "012", start_date: "2026-03-01", end_date: "2026-03-10", progress: 100 },
  ],
  tagebuch: [{ project_id: "a", maengel: "Riss" }, { project_id: "a", maengel: "" }],
};

it("median, range and calendar days", () => {
  assert.deepEqual(kennzahl([4, null, 1, 3, 2]), { n: 4, median: 2.5, min: 1, max: 4 });
  assert.equal(kennzahl([null]), null);
  assert.equal(kalendertage("2026-03-01", "2026-03-01"), 1);
  assert.equal(kalendertage("2026-03-02", "2026-03-01"), null);
});

it("figures of finished projects only, planned dates never count as actual", () => {
  const s = bueroStatistik(d);
  assert.equal(s.projekte, 3);
  const [g] = s.gruppen;
  assert.deepEqual([g.schluessel, g.projekte], ["efh|neubau", 3]);
  assert.deepEqual(g.kostenM2, { n: 2, median: 2750, min: 2500, max: 3000 });
  assert.equal(g.abweichungProzent.median, 25);
  assert.equal(g.nachtragProzent.max, 10);
  assert.deepEqual(g.maengeltage, { n: 1, median: 1, min: 1, max: 1 });
  assert.deepEqual(s.gewerke.map((x) => [x.gewerk, x.projekte, x.dauer.min, x.dauer.max, x.verzugProzent.median]), [["012", 2, 5, 15, 0]]);
  assert.deepEqual(s.hinweise.map((h) => [h.key, h.n]), [["nda", 1], ["ohneIst", 1], ["ohneKosten", 1]]);
});

it("no name or id in the result; the export needs three projects behind every figure", () => {
  const s = bueroStatistik(d);
  assert.doesNotMatch(JSON.stringify(s), /Muster|Geheim|Läuft|"[abcnl]"(?!:)/);
  assert.deepEqual(exportZeilen(s).map((z) => z.kennzahl), ["nachtraege"]);
});

it("the export gives no figure of a single project: no range, median rounded (finding B3-1)", () => {
  const drei = [1010, 2030, 4070];
  const s = bueroStatistik({ projekte: drei.map((_, i) => ({ id: `x${i}`, status: "completed", building_area: 100, bauaufgabe: efh })), kosten: drei.map((e, i) => k(`x${i}`, "kostenfeststellung", e * 100)) });
  assert.deepEqual(s.gruppen[0].kostenM2, { n: 3, median: 2030, min: 1010, max: 4070 }, "inside the office the range stays");
  assert.deepEqual(exportZeilen(s).find((z) => z.kennzahl === "kostenM2"), { art: "gruppe", schluessel: "efh|neubau", kennzahl: "kostenM2", n: 3, median: 2000, schritt: 100 });
  for (const z of exportZeilen(s)) assert.ok(!("min" in z) && !("max" in z));
});

it("small figures are rounded as well, none of three projects shows through (finding B3-1)", () => {
  const tag = (n) => new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10);
  const werte = [{ nachtraege: 3, maengel: 12, tage: 34 }, { nachtraege: 7, maengel: 28, tage: 38 }, { nachtraege: 12, maengel: 48, tage: 43 }];
  const mal = (n, x) => Array.from({ length: n }, () => x);
  const s = bueroStatistik({
    projekte: werte.map((_, i) => ({ id: `x${i}`, status: "completed", bauaufgabe: efh })),
    nachtraege: werte.flatMap((w, i) => mal(w.nachtraege, { project_id: `x${i}`, status: "approved" })),
    tagebuch: werte.flatMap((w, i) => mal(w.maengel, { project_id: `x${i}`, maengel: "Riss" })),
    termine: werte.map((w, i) => ({ project_id: `x${i}`, gewerk_lb: "012", ist_beginn: tag(1), ist_ende: tag(w.tage) })),
  });
  assert.deepEqual([s.gruppen[0].nachtraege.median, s.gruppen[0].maengeltage.median, s.gruppen[0].bauzeit.median, s.gewerke[0].dauer.median], [7, 28, 38, 38], "exact inside the office");
  assert.deepEqual(exportZeilen(s).map((z) => [z.kennzahl, z.median, z.schritt]), [["nachtraege", 5, 5], ["maengeltage", 30, 5], ["bauzeit", 40, 10], ["dauer", 40, 5]]);
  const k3 = (median) => ({ n: 3, median, min: 0, max: 0 });
  const minus = exportZeilen({ ...s, gruppen: [], gewerke: [{ gewerk: "012", projekte: 3, dauer: null, verzugProzent: k3(-2) }] });
  assert.ok(Object.is(minus[0].median, 0), "no minus zero");
});

it("no construction time from a few measured tasks: a gap in the actual dates leaves it open (finding B3-2)", () => {
  const rohbau = { project_id: "a", gewerk_lb: "012", start_date: "2026-01-05", end_date: "2026-06-30", progress: 100, planner_gliederung: "1.1" };
  const maler = { project_id: "a", gewerk_lb: "034", ist_beginn: "2026-11-01", ist_ende: "2026-11-05", planner_gliederung: "1.2" };
  const lauf = (...termine) => { const s = bueroStatistik({ projekte: [projekte[0]], termine }); return [s.gruppen[0].bauzeit?.median ?? null, s.hinweise.find((h) => h.key === "ohneIst")?.n ?? 0, s]; };
  const [zeit, offen, s] = lauf(rohbau, maler);
  assert.deepEqual([zeit, offen], [null, 1]);
  assert.equal(s.gewerke.find((g) => g.gewerk === "034")?.dauer.median, 5, "the trade itself is measured");
  assert.deepEqual(lauf({ ...rohbau, progress: 40 }, maler).slice(0, 2), [null, 1], "progress nobody kept up is a gap as well");
  assert.deepEqual(lauf({ ...rohbau, ist_beginn: "2026-06-30", ist_ende: "2026-01-05" }, maler).slice(0, 2), [null, 1], "end before start");
  const ganz = { ...rohbau, ist_beginn: "2026-01-05", ist_ende: "2026-06-30" };
  assert.deepEqual(lauf(ganz, maler).slice(0, 2), [305, 0]);
  assert.deepEqual(lauf({ project_id: "a", name: "Bau", planner_gliederung: "1" }, ganz, maler).slice(0, 2), [305, 0], "a summary task is no gap");
});
