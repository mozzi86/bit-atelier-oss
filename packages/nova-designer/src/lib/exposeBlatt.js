// Exposé sheet of the plan set (10x plan stage 3, 13.12.2026): the isometric view of the building next to its key figures and the
// apartment mix — one sheet a client or buyer can read without the floor plans. It is the last sheet of the plan set, after the
// isometric sheet, and is drawn from the same inputs (no second model):
//   iso        the graphic of isoGrafik.js (drawing metres at the set's scale, kept unscaled so the sheet stays measurable);
//   kennzahlen footprint, BGF above ground and storeys of programMetrics; rough cost KG 300+400 of massing/grobkosten.js;
//   zonen      the room zones with `we` → living area and size class per apartment (wohnungsFarben.js wohnungsKlassen, same classes
//              and colours as the coloured floor plans).
// The text block sits to the right of the drawing, sizes are paper millimetres converted with the scale (k = massstab / 1000 m/mm).
// Colour never carries alone: every mix row names its class and count (skill bit-plan-erstellung PLAN-08).
//
// In:  iso graphic {elemente, bbox}, key figures, zones, project name, scale, translator. Out: a NEW plan graphic. Pure, no React.

import { KLASSEN, wohnungsKlassen } from "@designer/lib/wohnungsFarben";

const de = (/** @type {number} */ n, d = 0) => (Number(n) || 0).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * Apartment mix: count, total and mean living area per size class (only classes that occur), plus the totals.
 * @param {any[]} zonen room zones of the model ({points, level, we?})
 * @returns {{zeilen: Array<{name: string, farbe: string, anzahl: number, flaeche_m2: number, mittel_m2: number}>, anzahl: number, flaeche_m2: number}}
 */
export function wohnungsMix(zonen) {
  const je = new Map(KLASSEN.map((k) => [k.name, { name: k.name, farbe: k.farbe, anzahl: 0, flaeche_m2: 0, mittel_m2: 0 }]));
  for (const { flaeche_m2, klasse } of wohnungsKlassen(zonen).values()) {
    const z = /** @type {any} */ (je.get(klasse.name));
    z.anzahl += 1;
    z.flaeche_m2 += flaeche_m2;
  }
  const zeilen = [...je.values()].filter((z) => z.anzahl > 0).map((z) => ({ ...z, mittel_m2: z.flaeche_m2 / z.anzahl }));
  return { zeilen, anzahl: zeilen.reduce((s, z) => s + z.anzahl, 0), flaeche_m2: zeilen.reduce((s, z) => s + z.flaeche_m2, 0) };
}

/**
 * Stages of cost determination in order, keys and labels as @ava/lib/kostenstaende.js KOSTEN_STUFEN (DIN 276:2018-12 Abschn. 3.4;
 * the package boundary forbids importing @ava from @designer, so the order is repeated here — keep both in step).
 */
export const KOSTEN_STUFEN_REIHE = Object.freeze([
  ["kostenrahmen", "Kostenrahmen"], ["kostenschaetzung", "Kostenschätzung"], ["kostenberechnung", "Kostenberechnung"],
  ["kostenvoranschlag", "Kostenvoranschlag"], ["kostenanschlag", "Kostenanschlag"], ["kostenfeststellung", "Kostenfeststellung"],
]);

/**
 * The project's own cost figure for the exposé (a recorded cost stage takes precedence over the rough value from the floor area):
 * the most advanced stage among the KostenStand records, within it the latest by date; without records Project.estimated_cost as
 * Kostenschätzung (the live value kostenstaende.js uses too). null = no project figure, the sheet falls back to the rough value.
 * @param {any[]} records KostenStand records of the project ({stufe, betrag euros net, datum yyyy-mm-dd, quelle})
 * @param {any} [projekt] project record (estimated_cost euros net)
 * @returns {{stufe: string, label: string, betrag: number, datum: string|null}|null}
 */
export function kostenstandFuerExpose(records, projekt = null) {
  const rang = (/** @type {string} */ k) => KOSTEN_STUFEN_REIHE.findIndex(([key]) => key === k);
  const gueltig = (Array.isArray(records) ? records : []).filter((r) => rang(r?.stufe) >= 0 && Number(r.betrag) > 0);
  gueltig.sort((a, b) => rang(b.stufe) - rang(a.stufe) || String(b.datum || "").localeCompare(String(a.datum || "")));
  const r = gueltig[0];
  if (r) return { stufe: r.stufe, label: KOSTEN_STUFEN_REIHE[rang(r.stufe)][1], betrag: Number(r.betrag), datum: r.datum || null };
  const est = Number(projekt?.estimated_cost);
  return est > 0 ? { stufe: "kostenschaetzung", label: "Kostenschätzung", betrag: est, datum: null } : null;
}

/**
 * Living area of a building without apartment zones (a single-family house): the room zones from the ground floor up, shafts left
 * out. [ASSUMED] plain room areas without the WoFlV reductions (sloping ceilings, balconies) — the row says so.
 * @param {any[]} zonen room zones ({points, level, name})
 * @returns {number} m²
 */
export function raumflaecheOberirdisch(zonen) {
  let a = 0;
  for (const z of Array.isArray(zonen) ? zonen : []) {
    if (!(z?.points?.length >= 3) || (Number(z.level) || 0) < 0 || /schacht/i.test(String(z.name || ""))) continue;
    a += Math.abs(z.points.reduce((s, /** @type {any} */ q, /** @type {number} */ i) => { const r = z.points[(i + 1) % z.points.length]; return s + (q.x * r.z - r.x * q.z); }, 0) / 2);
  }
  return a;
}

/**
 * Key figure rows of the sheet (label, value); rows without a value are left out.
 * @param {{grundflaeche_m2?: number, bgf_m2?: number, geschosse?: number, untergeschosse?: number, grobkosten?: {netto: number|null, eur_m2: number|null, titel?: string}|null,
 *   kostenstand?: {label: string, betrag: number, datum: string|null}|null, raumflaeche_m2?: number}} k
 *   kostenstand: the project's own figure (kostenstandFuerExpose) — shown instead of the rough value; raumflaeche_m2: living area of a
 *   house without apartment zones (raumflaecheOberirdisch)
 * @param {{anzahl: number, flaeche_m2: number}} mix
 * @param {(s: string) => string} t
 * @returns {Array<[string, string]>}
 */
export function kennzahlZeilen(k, mix, t) {
  /** @type {Array<[string, string]>} */
  const z = [];
  if (k.grundflaeche_m2 > 0) z.push([t("Grundfläche"), `${de(k.grundflaeche_m2)} m²`]);
  if (k.geschosse > 0) z.push([t("Geschosse"), k.untergeschosse > 0 ? `${k.geschosse} + ${k.untergeschosse} ${t("UG")}` : String(k.geschosse)]);
  if (k.bgf_m2 > 0) z.push([t("BGF oberirdisch"), `${de(k.bgf_m2)} m²`]);
  if (mix.anzahl > 0) {
    z.push([t("Wohnungen"), String(mix.anzahl)]);
    z.push([t("Wohnfläche"), `${de(mix.flaeche_m2)} m²`]);
  } else if (Number(k.raumflaeche_m2) > 0) z.push([t("Wohnfläche (Raumflächen ab EG, ohne WoFlV-Abzüge)"), `${de(/** @type {number} */ (k.raumflaeche_m2))} m²`]);
  if (k.kostenstand?.betrag > 0) {
    const ks = k.kostenstand;
    const datum = ks.datum ? ` ${ks.datum.split("-").reverse().join(".")}` : "";
    z.push([`${t(ks.label)}${datum}`, `${de(ks.betrag)} € ${t("netto")}`]);
  } else if (k.grobkosten?.netto != null) z.push([t("Grobkosten KG 300+400 netto"), `${de(k.grobkosten.netto)} € (${de(k.grobkosten.eur_m2)} €/m² BGF)`]);
  return z;
}

/**
 * The exposé sheet: iso drawing on the left, title, key figures and apartment mix on the right.
 * @param {{elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}|null}} iso isoGrafik result (not modified)
 * @param {{projekt?: string, kennzahlen?: object, zonen?: any[], massstab?: number, t?: (s: string) => string}} o
 * @returns {{elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}}|null} null without an iso drawing
 */
export function exposeBlatt(iso, { projekt = "", kennzahlen = {}, zonen = [], massstab = 100, t = (s) => s } = {}) {
  if (!iso?.bbox) return null;
  const k = massstab / 1000; // model metres per paper mm
  const b = iso.bbox;
  const x = b.x1 + 15 * k; // text block 15 mm right of the drawing
  let z = b.z0 + 6 * k;
  const el = [...(iso.elemente || [])];
  const text = (/** @type {string} */ s, /** @type {number} */ mm, extra = {}) => el.push({ art: "text", x, z, text: s, groesse_mm: mm, ausrichtung: "links", ebene: "expose", ...extra });

  if (projekt) { text(String(projekt), 5); z += 9 * k; }
  text(t("Kennzahlen"), 3.5); z += 6 * k;
  const mix = wohnungsMix(zonen);
  const zeilen = kennzahlZeilen(/** @type {any} */ ({ ...kennzahlen, raumflaeche_m2: /** @type {any} */ (kennzahlen).raumflaeche_m2 ?? raumflaecheOberirdisch(zonen) }), mix, t);
  const ausProjekt = /** @type {any} */ (kennzahlen)?.kostenstand?.betrag > 0;
  const breiteLabel = 48 * k;
  for (const [l, v] of zeilen) {
    text(l, 2.5);
    el.push({ art: "text", x: x + breiteLabel, z, text: v, groesse_mm: 2.5, ausrichtung: "links", ebene: "expose" });
    z += 4.5 * k;
  }
  if (!zeilen.length) { text(t("Keine Kennzahlen — Gebäudemodell ohne Grundfläche."), 2.5); z += 4.5 * k; }

  if (mix.zeilen.length) {
    z += 4 * k;
    text(t("Wohnungsmix"), 3.5); z += 6 * k;
    for (const r of mix.zeilen) {
      el.push({ art: "poly", pts: [{ x, z: z - 2.5 * k }, { x: x + 4 * k, z: z - 2.5 * k }, { x: x + 4 * k, z: z + 0.5 * k }, { x, z: z + 0.5 * k }],
        fill: r.farbe, stroke: "#18181b", breite_mm: 0.18, ebene: "expose" });
      el.push({ art: "text", x: x + 6 * k, z, text: `${r.anzahl} × ${t(r.name)}`, groesse_mm: 2.5, ausrichtung: "links", ebene: "expose" });
      el.push({ art: "text", x: x + breiteLabel, z, text: `Ø ${de(r.mittel_m2)} m²`, groesse_mm: 2.5, ausrichtung: "links", ebene: "expose" });
      z += 4.5 * k;
    }
  }
  z += 3 * k;
  text(ausProjekt
    ? t("Kosten aus dem Kostenstand des Projekts (Abgrenzung siehe dort); Flächen sind Richtwerte aus dem Entwurfsmodell, keine DIN-277-Berechnung.")
    : t("Flächen und Kosten sind Richtwerte aus dem Entwurfsmodell, keine DIN-277-Berechnung und kein Kostenanschlag."), 2, { farbe: "#52525b" });

  const breiteText = 120 * k;
  return { ...iso, elemente: el, bbox: { x0: b.x0, z0: b.z0, x1: Math.max(b.x1, x + breiteText), z1: Math.max(b.z1, z + 4 * k) } };
}
