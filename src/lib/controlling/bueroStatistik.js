// bueroStatistik.js — office statistics from finished projects (Plan 2030 B3): actual durations per trade, change orders, defects and
// building costs, without project names. The basis for estimates of the next project and for C1/C2 of the same plan.
//
// Privacy: the result carries no id, name, client or address — only the building type, the measure and numbers. Projects with the NDA
// marker never enter. A group of fewer than MIN_PROJEKTE projects can be traced back to one project: it is shown inside the office with
// that note and left out of the export. Smallest and largest value are always the exact figure of one project (with three projects the three
// figures are all of them), so the export carries the rounded median only; the range stays in the office.
//
// Sources: ScheduleTask (ist_beginn/ist_ende, additive fields of the task form; planned dates are never taken for actual ones),
// ChangeOrder (cost_impact, EUR net), KostenStand (EUR net, DIN 276 stages), BautagebuchEintrag.maengel, Project.building_area (m²).
//
// In:  the records of these entities. Out: bueroStatistik(), exportZeilen(). Pure — no React, no API.
import { juengsteJeStufe } from "@ava/lib/kostenstaende.js";
import { bauaufgabeAusProjekt } from "@core/lib/bauaufgaben.js";
import { sammelvorgaenge } from "@designer/lib/bauteil4d.js";

/** [ASSUMED] Smallest number of projects of a group that may leave the office (k-anonymity with k = 3, a common lower bound). */
export const MIN_PROJEKTE = 3;

/** [ASSUMED] Rounding step per exported figure, coarse enough that the exact figure of one project does not show, small ones included. */
export const RUNDUNG = Object.freeze({ kostenM2: 100, abweichungProzent: 5, nachtragProzent: 5, nachtraege: 5, maengeltage: 5, bauzeit: 10, dauer: 5, verzugProzent: 5 });

const TAG_MS = 86400000;
const arr = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
const zahl = (/** @type {any} */ x) => { const n = typeof x === "number" ? x : x === "" || x == null ? NaN : Number(x); return Number.isFinite(n) ? n : null; };

/**
 * Median and range. @param {Array<number|null>} werte
 * @returns {{n: number, median: number, min: number, max: number}|null} null without values
 */
export function kennzahl(werte) {
  const w = werte.filter((x) => x !== null).map(Number).sort((a, b) => a - b);
  if (!w.length) return null;
  const m = w.length >> 1;
  return { n: w.length, median: w.length % 2 ? w[m] : (w[m - 1] + w[m]) / 2, min: w[0], max: w[w.length - 1] };
}

/** Calendar days, both ends included; null when a date is missing or the end lies before the start. @param {any} von @param {any} bis */
export function kalendertage(von, bis) {
  const a = Date.parse(String(von || "").slice(0, 10)), b = Date.parse(String(bis || "").slice(0, 10));
  return Number.isNaN(a) || Number.isNaN(b) || b < a ? null : Math.round((b - a) / TAG_MS) + 1;
}

/**
 * @typedef {{schluessel: string, projekte: number, kostenM2: any, abweichungProzent: any, nachtragProzent: any, nachtraege: any, maengeltage: any, bauzeit: any}} Gruppe
 *   kostenM2 = EUR net per m² building area (final cost); abweichungProzent = final cost against cost calculation; nachtragProzent = approved
 *   change orders in % of the final cost; nachtraege = approved ones per project; maengeltage = diary days with defects; bauzeit = calendar days, only of
 *   projects whose tasks ALL carry actual dates — the span of a few of them would be far too short
 * @typedef {{gewerk: string, projekte: number, dauer: any, verzugProzent: any}} GewerkZeile dauer in calendar days; verzugProzent actual against planned duration
 */

/**
 * The statistics over all finished projects without the NDA marker.
 * @param {{projekte?: any[], termine?: any[], nachtraege?: any[], kosten?: any[], tagebuch?: any[]}} d
 * @returns {{projekte: number, gruppen: Gruppe[], gewerke: GewerkZeile[], hinweise: Array<{key: string, n?: number}>}}
 */
export function bueroStatistik(d) {
  const alle = arr(d.projekte);
  const fertig = alle.filter((p) => p?.status === "completed");
  const basis = fertig.filter((p) => p.nda !== true);
  const je = (/** @type {any} */ liste, /** @type {any} */ p) => arr(liste).filter((x) => x?.project_id === p.id);
  // Older change orders carry the project name only; it counts when no other project has the same name.
  const nameEindeutig = (/** @type {any} */ p) => alle.filter((x) => x.name === p.name).length === 1;
  let ohneIst = 0, ohneFlaeche = 0, ohneKosten = 0;
  /** @type {Map<string, any[]>} */
  const gruppen = new Map();
  /** @type {Map<string, Map<string, Array<{ist: number, plan: number|null}>>>} */
  const gewerke = new Map();

  for (const p of basis) {
    const termine = je(d.termine, p);
    const gemessen = [], sammel = sammelvorgaenge(termine);
    let luecken = 0;
    for (const x of termine) {
      const ist = kalendertage(x.ist_beginn, x.ist_ende);
      // The project is finished, so every task is — whatever progress was last entered. A summary task is covered by its sub-tasks.
      if (ist === null) { if (!sammel.has(x)) luecken++; continue; }
      gemessen.push(x);
      const name = String(x.gewerk_lb || x.trade || "").trim() || "–";
      if (!gewerke.has(name)) gewerke.set(name, new Map());
      const g = /** @type {Map<string, any[]>} */ (gewerke.get(name));
      g.set(p.id, [...(g.get(p.id) || []), { ist, plan: kalendertage(x.start_date, x.end_date) }]);
    }
    ohneIst += luecken;
    const stufen = /** @type {any} */ (juengsteJeStufe(je(d.kosten, p)));
    const betrag = (/** @type {string} */ s) => { const r = stufen instanceof Map ? stufen.get(s) : stufen?.[s]; const b = zahl(r?.betrag); return b && b > 0 ? b : null; };
    const schluss = betrag("kostenfeststellung"), berechnung = betrag("kostenberechnung");
    const flaeche = zahl(p.building_area);
    if (schluss === null) ohneKosten++;
    else if (!flaeche || flaeche <= 0) ohneFlaeche++;
    const nachtraege = arr(d.nachtraege).filter((n) => n?.status === "approved" && (n.project_id ? n.project_id === p.id : n.project_name === p.name && nameEindeutig(p)));
    const summe = nachtraege.reduce((s, n) => s + (zahl(n.cost_impact) || 0), 0);
    const tagebuch = je(d.tagebuch, p);
    const aufgabe = /** @type {any} */ (bauaufgabeAusProjekt(p));
    const key = p.bauaufgabe ? `${aufgabe.gebaeudeart.id}|${aufgabe.massnahme.id}` : "";
    gruppen.set(key, [...(gruppen.get(key) || []), {
      kostenM2: schluss !== null && flaeche && flaeche > 0 ? schluss / flaeche : null,
      abweichungProzent: schluss !== null && berechnung !== null ? (schluss / berechnung - 1) * 100 : null,
      nachtragProzent: schluss !== null ? (summe / schluss) * 100 : null,
      nachtraege: nachtraege.length,
      // Without a diary nothing is known about defects — that is not zero.
      maengeltage: tagebuch.length ? tagebuch.filter((e) => String(e.maengel || "").trim()).length : null,
      bauzeit: gemessen.length && !luecken ? kalendertage(gemessen.map((x) => x.ist_beginn).sort()[0], gemessen.map((x) => x.ist_ende).sort().at(-1)) : null,
    }]);
  }

  const FELDER = ["kostenM2", "abweichungProzent", "nachtragProzent", "nachtraege", "maengeltage", "bauzeit"];
  /** @type {Array<{key: string, n?: number}>} */
  const hinweise = [];
  if (fertig.length - basis.length) hinweise.push({ key: "nda", n: fertig.length - basis.length });
  if (gruppen.has("")) hinweise.push({ key: "ohneAufgabe", n: gruppen.get("")?.length });
  if (ohneIst) hinweise.push({ key: "ohneIst", n: ohneIst });
  if (ohneKosten) hinweise.push({ key: "ohneKosten", n: ohneKosten });
  if (ohneFlaeche) hinweise.push({ key: "ohneFlaeche", n: ohneFlaeche });
  return {
    projekte: basis.length,
    gruppen: [...gruppen].map(([schluessel, l]) => /** @type {Gruppe} */ ({ schluessel, projekte: l.length, ...Object.fromEntries(FELDER.map((f) => [f, kennzahl(l.map((x) => x[f]))])) }))
      .sort((a, b) => b.projekte - a.projekte || a.schluessel.localeCompare(b.schluessel)),
    // One value per project and trade (the median of its tasks), so a project with many tasks does not outweigh the others.
    gewerke: [...gewerke].map(([gewerk, m]) => {
      const proProjekt = [...m.values()].map((l) => ({ dauer: kennzahl(l.map((x) => x.ist))?.median ?? null, verzug: kennzahl(l.map((x) => (x.plan ? (x.ist / x.plan - 1) * 100 : null)))?.median ?? null }));
      return { gewerk, projekte: m.size, dauer: kennzahl(proProjekt.map((x) => x.dauer)), verzugProzent: kennzahl(proProjekt.map((x) => x.verzug)) };
    }).sort((a, b) => a.gewerk.localeCompare(b.gewerk)),
    hinweise,
  };
}

/**
 * Rows that may leave the office: every single figure needs MIN_PROJEKTE projects behind it, not only its group. The median is rounded to
 * the fixed step of RUNDUNG, because with an odd number of projects it is the figure of one of them; the row names the step.
 * @param {ReturnType<typeof bueroStatistik>} s
 * @returns {Array<{art: 'gruppe'|'gewerk', schluessel: string, kennzahl: string, n: number, median: number, schritt: number}>}
 */
export function exportZeilen(s) {
  /** @type {any[]} */
  const zeilen = [];
  const nimm = (/** @type {string} */ art, /** @type {string} */ schluessel, /** @type {any} */ quelle, /** @type {string[]} */ felder) => {
    for (const f of felder) {
      const schritt = /** @type {Record<string, number>} */ (RUNDUNG)[f];
      // + 0 turns -0 into 0
      if (quelle[f] && quelle[f].n >= MIN_PROJEKTE) zeilen.push({ art, schluessel, kennzahl: f, n: quelle[f].n, median: Math.round(quelle[f].median / schritt) * schritt + 0, schritt });
    }
  };
  for (const g of s.gruppen) nimm("gruppe", g.schluessel, g, ["kostenM2", "abweichungProzent", "nachtragProzent", "nachtraege", "maengeltage", "bauzeit"]);
  for (const g of s.gewerke) nimm("gewerk", g.gewerk, g, ["dauer", "verzugProzent"]);
  return zeilen;
}
