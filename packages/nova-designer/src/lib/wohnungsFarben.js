// Apartment colours on the floor plan of the plan set (10x plan V2, reference recording: floor plans with coloured apartments,
// 13.12.2026). Every room zone that belongs to an apartment (`zone.we`, set by the apartment workshop) gets a light fill of its
// apartment's size class; a legend below the drawing names each class with its count and colour, so the plan stays readable in
// black and white (skill bit-plan-erstellung PLAN-08: colour never carries alone).
//
// Size class from the apartment's living area = the sum of its room zones on all storeys [ASSUMED bands, usual German rental market
// categories; the workshop has no room-count field on the zone]: ≤ 45 m² 1-Zi., ≤ 65 2-Zi., ≤ 85 3-Zi., ≤ 110 4-Zi., above 5-Zi.+.
//
// In:  a plan graphic of vektorPlan.planGrafik (model metres), all room zones of the model, the storey level, translator.
// Out: wohnungsKlassen(), wohnungsFarbenAuf() → a NEW graphic (fills before everything else, legend below, bbox grown). Pure.

/** Size classes: upper bound of the living area in m² (inclusive), name, fill [ASSUMED: light tints that keep walls and text legible]. */
export const KLASSEN = Object.freeze([
  { bis_m2: 45, name: "1-Zimmer", farbe: "#fde68a" },
  { bis_m2: 65, name: "2-Zimmer", farbe: "#bfdbfe" },
  { bis_m2: 85, name: "3-Zimmer", farbe: "#fbcfe8" },
  { bis_m2: 110, name: "4-Zimmer", farbe: "#bbf7d0" },
  { bis_m2: Infinity, name: "5 Zimmer und mehr", farbe: "#ddd6fe" },
]);

/** @param {Array<{x: number, z: number}>} pts @returns {number} plan area in m² */
const flaeche = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + (p.x * q.z - q.x * p.z); }, 0) / 2);

/**
 * Living area and size class of every apartment.
 * @param {any[]} zonen all room zones of the model ({points, level, we?})
 * @returns {Map<string, {flaeche_m2: number, klasse: typeof KLASSEN[number]}>} apartment id → area and class
 */
export function wohnungsKlassen(zonen) {
  /** @type {Map<string, number>} */
  const summe = new Map();
  for (const z of Array.isArray(zonen) ? zonen : []) {
    if (!z || typeof z.we !== "string" || !z.we || !(z.points?.length >= 3)) continue;
    summe.set(z.we, (summe.get(z.we) || 0) + flaeche(z.points));
  }
  const aus = new Map();
  for (const [we, a] of summe) aus.set(we, { flaeche_m2: a, klasse: KLASSEN.find((k) => a <= k.bis_m2) || KLASSEN[KLASSEN.length - 1] });
  return aus;
}

/**
 * The plan graphic with apartment colours and a legend.
 * @param {{elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}|null}} grafik planGrafik result (not modified)
 * @param {any[]} zonen all room zones of the model
 * @param {number} level the storey of this floor plan
 * @param {{massstab?: number, t?: (s: string) => string}} [o] massstab 1:n (legend spacing on paper), t translator
 * @returns {any} a new graphic; unchanged copy when no zone of this storey belongs to an apartment
 */
export function wohnungsFarbenAuf(grafik, zonen, level, { massstab = 50, t = (s) => s } = {}) {
  const klassen = wohnungsKlassen(zonen);
  const hier = (Array.isArray(zonen) ? zonen : []).filter((z) => (z?.level || 0) === level && klassen.has(z?.we) && z.points?.length >= 3);
  if (!hier.length || !grafik?.bbox) return { ...grafik, elemente: [...(grafik?.elemente || [])] };
  // no outline of its own (the walls draw it): stroke = fill colour with width 0 — the PDF writer parses every stroke as a hex colour
  const fuellungen = hier.map((z) => { const f = /** @type {any} */ (klassen.get(z.we)).klasse.farbe; return { art: "poly", pts: z.points, fill: f, stroke: f, breite_mm: 0, ebene: "wohnung" }; });
  // legend: one line per class present on this storey, with the number of apartments and a colour square
  /** @type {Map<string, {klasse: typeof KLASSEN[number], we: Set<string>}>} */
  const proKlasse = new Map();
  for (const z of hier) {
    const k = /** @type {{klasse: typeof KLASSEN[number]}} */ (klassen.get(z.we)).klasse;
    if (!proKlasse.has(k.name)) proKlasse.set(k.name, { klasse: k, we: new Set() });
    /** @type {any} */ (proKlasse.get(k.name)).we.add(z.we);
  }
  const k = massstab / 1000; // metres per mm on paper
  const b = grafik.bbox;
  const legende = [];
  let zeile = 0;
  for (const e of KLASSEN) {
    const p = proKlasse.get(e.name);
    if (!p) continue;
    const z0 = b.z1 + (8 + 6 * zeile) * k, x0 = b.x0;
    legende.push({ art: "poly", pts: [{ x: x0, z: z0 - 3 * k }, { x: x0 + 4 * k, z: z0 - 3 * k }, { x: x0 + 4 * k, z: z0 + 1 * k }, { x: x0, z: z0 + 1 * k }],
      fill: e.farbe, stroke: "#18181b", breite_mm: 0.13, ebene: "legende" });
    legende.push({ art: "text", x: x0 + 6 * k, z: z0, text: `${t(e.name)} — ${p.we.size} ${p.we.size === 1 ? t("Wohnung") : t("Wohnungen")}`,
      groesse_mm: 2.5, ausrichtung: "links", ebene: "legende" });
    zeile += 1;
  }
  return { ...grafik, elemente: [...fuellungen, ...grafik.elemente, ...legende], bbox: { ...b, z1: b.z1 + (10 + 6 * zeile) * k } };
}
