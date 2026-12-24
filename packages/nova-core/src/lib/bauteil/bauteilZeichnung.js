// bauteilZeichnung.js — the model behind the Komplex-Designer tab "Bauteilzeichnungen" (15.12.2026): a dimensioned sheet with
// price for ONE component of the project, like the sheets of a savings plan, for every house: carport single/double, built-in cupboard or open shelf, stove
// (tiled stove or wood stove) with the safety package against bathroom extract fans, fence with gate along a boundary.
//
// A sheet ("Blatt") is plain data: {id, art, titel, parameter, saetze?, lv_id?, notiz?}. From it this module derives
//   - koerper():     the component as 3D boxes plus context (ground, wall, boundary line), view extras and dimension specs — the
//                    drawing module bauteilBlatt.js projects them into isometry, plan and elevation;
//   - beschreibung(): the short spec text (German, it goes on the client sheet like the LV texts);
//   - hinweise():     checks with their legal source (warn, never fail: the architect decides, see the comment at each check);
//   - preis():        net price from editable unit rates, or the main item from a linked LV position of the project; gross = net × 1,19.
//
// Coordinates: METRES. x = width (to the right), y = depth (towards the viewer / the front), z = up. The front of a component is
// its +y side (plan: bottom edge; elevation: seen from +y). Prices in EUROS net. Unit rates are [ASSUMED] guide values (office value,
// assumption; price level 12/2026; same basis as objektVorlagen.js) — the project's LV price wins where a position is linked.
//
// In:  a sheet, optional LV positions (LVPosition records: id, oz, short_text, unit, quantity, unit_price) and project rooms.
// Out: BAUTEIL_ARTEN, UST_SATZ, neuesBlatt(), standardParameter(), standardSaetze(), wirksameParameter(), wirksameSaetze(),
//      koerper(), beschreibung(), hinweise(), preis(), massText(), grenzenAusParzelle(), badluefterAusRaeumen(),
//      schrankAusMoebel(), blattAusVorlage(). Pure — no DOM, no React, no I/O.

import { masseMit } from "../moebelMass.js";

/** @typedef {"carport"|"schrank"|"ofen"|"zaun"} BauteilArt */
/**
 * @typedef {object} Blatt
 * @property {string} id
 * @property {BauteilArt} art
 * @property {string} titel
 * @property {Record<string, any>} parameter   only the values the user changed or the source set; the rest comes from standardParameter
 * @property {Record<string, number>} [saetze]  overridden unit rates (euros net)
 * @property {string|null} [lv_id]             id of the linked LVPosition (price of the main item)
 * @property {Festpreis|null} [festpreis]      price of the office template the sheet came from (22.12.2026)
 * @property {string} [notiz]                  free text appended to the spec
 * @property {string} [quelle]                 where it came from ("vorlage:<schluessel>", "moebel:<typ>")
 * @property {string|null} [vergleich_mit]     id of the sheet that is variant B of this one on the A/B comparison sheet (17.12.2026)
 */
/**
 * Price of an office template: one main item instead of the unit rates. It holds for the dimensions of the template only
 * (`masse`); with other dimensions the sheet goes back to the unit rates.
 * @typedef {{text: string, einheit: string, ep: number, din276: string, masse: Record<string, any>, alles: boolean}} Festpreis
 *   alles = the price includes the extras too (fence per metre with its gate)
 */
/** @typedef {[number, number, number]} P3 */
/**
 * @typedef {object} Box
 * @property {number} x0 @property {number} x1 @property {number} y0 @property {number} y1 @property {number} z0 @property {number} z1
 * @property {number} [ton] base shade 0 … 1 (share of ink), default 0.12
 * @property {{oben?: number, vorn?: number, seite?: number}} [toene] explicit shades per visible face
 * @property {"bauteil"|"dach"|"figur"|"wand"} [rolle] figur = scale figure (car), wand = context (wall, chimney)
 * @property {Array<{a: P3, b: P3, strich?: boolean}>} [details] lines on the visible faces (doors, tile joints, mesh)
 * @property {"iso"|"2d"} [nur] drawn only in the isometry / only in plan and elevation
 */
/** @typedef {{a: number[], b: number[], strich?: "strich"|"strichpunkt"|"punkt", breite?: "dick"|"mittel"|"duenn"}} Linie2 */
/** @typedef {{p: number[], text: string, anker?: "start"|"middle"|"end", klein?: boolean, warn?: boolean}} Text2 */
/** @typedef {{a: number[], b: number[], seite: "unten"|"oben"|"links"|"rechts", ebene?: number, text?: string}} Mass2 */
/** @typedef {{a: P3, b: P3, dir: P3, ebene?: number, text?: string}} Mass3 */

/** The component types of the tab, in menu order. */
export const BAUTEIL_ARTEN = Object.freeze(/** @type {BauteilArt[]} */ (["carport", "schrank", "ofen", "zaun"]));

/** German VAT rate (UStG § 12 Abs. 1), share — gross = net × (1 + UST_SATZ). */
export const UST_SATZ = 0.19;

/** Display names of the types (German UI text; the component translates them). */
export const ART_TITEL = Object.freeze({ carport: "Carport", schrank: "Einbauschrank / Regal", ofen: "Ofen / Kamin", zaun: "Zaun / Tor" });

const zahl = (/** @type {unknown} */ v, /** @type {number} */ d) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const klemme = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.min(hi, Math.max(lo, v));
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * A length as dimension text: metres with two decimals, German comma ("2,40", "30,50").
 * @param {number} m metres
 * @returns {string}
 */
export function massText(m) {
  return (Math.round(m * 100) / 100).toFixed(2).replace(".", ",");
}
const euro = (/** @type {number} */ v) => `${Math.round(v).toLocaleString("de-DE")} €`;

/**
 * Standard carport width for a number of spaces: 3,20 m single, 3,00 m per space from two on [ASSUMED] usual bay incl. posts
 * (GaStellV Bayern § 4: space ≥ 2,30 m wide; plus room to open doors). Same values as the object templates (3,20 / 6,00).
 * @param {number} stellplaetze pieces
 * @returns {number} metres
 */
export function carportBreiteStandard(stellplaetze) {
  return stellplaetze <= 1 ? 3.2 : 3.0 * stellplaetze;
}

/**
 * Default parameters of a type (and stove variant). All lengths in metres.
 * @param {BauteilArt} art
 * @param {string} [variante] for the stove: "kachelofen" | "kaminofen"
 * @returns {Record<string, any>}
 */
export function standardParameter(art, variante) {
  if (art === "carport") {
    return { stellplaetze: 2, breite: 6.0, tiefe: 6.0, hoehe: 2.6, pfosten_kante: 0.12, dach_dicke: 0.2, ueberstand: 0.15,
      grenze_seite: "vorn", grenzabstand: 3.0, material: "Holz (Brettschichtholz), Flachdach mit Abdichtung und Rinne, 2 % Gefälle", figuren: true };
  }
  if (art === "schrank") {
    return { breite: 2.4, tiefe: 0.6, hoehe: 2.4, faecher: 4, boeden: 4, offen: false, sockel: 0.08, wand: true,
      material: "Korpus Holzwerkstoff, Fronten weiß matt, grifflos" };
  }
  if (art === "ofen") {
    const kamin = variante === "kaminofen";
    // tiled stove 1,00 × 0,80 × 1,62 (set by the stove fitter), steel wood stove 0,56 × 0,45 × 1,10 —
    // [ASSUMED] sizes of typical models; the real size comes from the stove fitter's offer
    return kamin
      ? { variante: "kaminofen", breite: 0.56, tiefe: 0.45, hoehe: 1.10, rohr: 0.45, wand_abstand: 0.10, glasplatte: true, raumhoehe: 2.55,
        schornstein: "neu", schornstein_laenge: 6.0, badluefter: false, sicherheit: "auto" }
      : { variante: "kachelofen", breite: 1.0, tiefe: 0.8, hoehe: 1.62, rohr: 0, wand_abstand: 0, glasplatte: false, raumhoehe: 2.55,
        schornstein: "neu", schornstein_laenge: 6.0, badluefter: false, sicherheit: "auto" };
  }
  // fence: double-bar mesh 1,20 m (front gardens often ≤ 1,25 m transparent by development plan), fields 2,50 m (standard mesh)
  return { laenge: 20, hoehe: 1.2, feldbreite: 2.5, tor_breite: 1.0, tor_bei: null, grenze: null,
    material: "Doppelstabmatte 8/6/8 verzinkt, anthrazit beschichtet, Pfosten 60 × 40 im Einzelfundament" };
}

/**
 * Default unit rates (euros net) of a type. [ASSUMED] office value, assumption (price level 12/2026), calibrated so the standard sizes give
 * the prices of the object templates (objektVorlagen.js): single carport ≈ 8.100 €, double ≈ 13.400 €, cupboard 2,40 ≈ 6.200 €.
 * @param {BauteilArt} art
 * @param {Record<string, any>} [parameter] effective parameters (stove variant, gate width)
 * @returns {Record<string, number>}
 */
export function standardSaetze(art, parameter = {}) {
  if (art === "carport") return { dach_m2: 300, pfosten_st: 250 };   // roof incl. purlins, sealing, gutter per m²; post incl. pad footing
  if (art === "schrank") return { front_m2: 1000, offen_m2: 220, boden_st: 30 };   // per m² front view (closed / open shelf); per shelf
  if (art === "ofen") {
    return { ofen_st: parameter.variante === "kaminofen" ? 4500 : 14000, sicherheit_psch: 1500, schornstein_m: 750, glasplatte_st: 300 };
  }
  // fence per m incl. posts and footings; gate: garden gate up to 1,50 m, drive gate above
  return { zaun_m: 85, tor_st: zahl(parameter.tor_breite, 0) > 1.5 ? 2500 : 900 };
}

/**
 * Effective parameters: defaults of the type (and stove variant) overlaid with the sheet's own values; numbers clamped to sane ranges.
 * @param {Pick<Blatt, "art"|"parameter">} blatt
 * @returns {Record<string, any>}
 */
export function wirksameParameter(blatt) {
  const eigen = blatt?.parameter || {};
  const p = { ...standardParameter(blatt.art, eigen.variante), ...eigen };
  if (blatt.art === "carport") {
    p.stellplaetze = klemme(Math.round(zahl(p.stellplaetze, 1)), 1, 4);
    p.breite = klemme(zahl(p.breite, carportBreiteStandard(p.stellplaetze)), 2.4, 15);
    p.tiefe = klemme(zahl(p.tiefe, 6), 3, 12);
    p.hoehe = klemme(zahl(p.hoehe, 2.6), 2.1, 4);
    p.grenzabstand = klemme(zahl(p.grenzabstand, 3), 0, 50);
  } else if (blatt.art === "schrank") {
    p.breite = klemme(zahl(p.breite, 2.4), 0.3, 8);
    p.tiefe = klemme(zahl(p.tiefe, 0.6), 0.2, 1.2);
    p.hoehe = klemme(zahl(p.hoehe, 2.4), 0.3, 3.5);
    p.faecher = klemme(Math.round(zahl(p.faecher, 1)), 1, 16);
    p.boeden = klemme(Math.round(zahl(p.boeden, 0)), 0, 12);
    p.sockel = p.offen ? 0 : klemme(zahl(p.sockel, 0.08), 0, 0.3);
  } else if (blatt.art === "ofen") {
    p.breite = klemme(zahl(p.breite, 1), 0.3, 3);
    p.tiefe = klemme(zahl(p.tiefe, 0.6), 0.3, 2);
    p.hoehe = klemme(zahl(p.hoehe, 1.2), 0.5, 2.6);
    p.raumhoehe = klemme(zahl(p.raumhoehe, 2.55), p.hoehe + 0.3, 5);
    p.rohr = klemme(zahl(p.rohr, 0), 0, p.raumhoehe - p.hoehe - 0.1);
    p.wand_abstand = klemme(zahl(p.wand_abstand, 0), 0, 1);
    p.schornstein_laenge = klemme(zahl(p.schornstein_laenge, 6), 0, 30);
  } else {
    p.laenge = klemme(zahl(p.grenze?.laenge, zahl(p.laenge, 20)), 1, 500);
    p.hoehe = klemme(zahl(p.hoehe, 1.2), 0.4, 2.5);
    p.feldbreite = klemme(zahl(p.feldbreite, 2.5), 0.5, 3.5);
    p.tor_breite = klemme(zahl(p.tor_breite, 0), 0, Math.min(8, p.laenge - 0.2));
  }
  return p;
}

/**
 * Effective unit rates: defaults overlaid with the sheet's overrides (only finite numbers ≥ 0 count).
 * @param {Pick<Blatt, "art"|"parameter"|"saetze">} blatt
 * @returns {Record<string, number>}
 */
export function wirksameSaetze(blatt) {
  const s = { ...standardSaetze(blatt.art, wirksameParameter(blatt)) };
  for (const [k, v] of Object.entries(blatt?.saetze || {})) if (typeof v === "number" && Number.isFinite(v) && v >= 0) s[k] = v;
  return s;
}

/**
 * Whether the stove gets the safety package (differential-pressure switch with sensor, combustion air from outside): "auto" = when
 * the house has bathroom extract fans, "ja"/"nein" = the architect's choice.
 * @param {Record<string, any>} p effective stove parameters
 * @returns {boolean}
 */
export function mitSicherheitspaket(p) {
  return p.sicherheit === "ja" || (p.sicherheit !== "nein" && !!p.badluefter);
}

// ------------------------------------------------------------------------------------------------------------------------------
// Fence: fields and gate along the run
// ------------------------------------------------------------------------------------------------------------------------------

/**
 * Splits a fence run into mesh fields and the gate. Fields are feldbreite wide from the start up to the gate and from the gate to
 * the end; the last field of each stretch takes the rest (cut to length on site).
 * @param {Record<string, any>} p effective fence parameters (laenge, feldbreite, tor_breite, tor_bei — metres)
 * @returns {{felder: Array<{x0: number, x1: number}>, tor: {x0: number, x1: number}|null, pfosten: number[]}}
 *   x along the run in metres; pfosten = post positions (centre lines)
 */
export function zaunTeilung(p) {
  const L = p.laenge, fb = p.feldbreite, tb = p.tor_breite;
  /** @type {Array<{x0: number, x1: number}>} */
  const felder = [];
  /** @param {number} a @param {number} b */
  const strecke = (a, b) => {
    let x = a;
    while (b - x > 1e-6) { const e = Math.min(b, x + fb); felder.push({ x0: r2(x), x1: r2(e) }); x = e; }
  };
  let tor = null;
  if (tb > 0) {
    // default position: after the first full fields, in the middle of the run, on the field grid [ASSUMED] — the user sets it
    const roh = p.tor_bei == null || !Number.isFinite(Number(p.tor_bei)) ? Math.floor((L - tb) / 2 / fb) * fb : Number(p.tor_bei);
    const x0 = klemme(roh, 0, L - tb);
    tor = { x0: r2(x0), x1: r2(x0 + tb) };
    strecke(0, tor.x0);
    strecke(tor.x1, L);
  } else strecke(0, L);
  const pfosten = [...new Set([0, ...felder.flatMap((f) => [f.x0, f.x1]), ...(tor ? [tor.x0, tor.x1] : [])].map(r2))].sort((a, b) => a - b);
  return { felder, tor, pfosten };
}

// ------------------------------------------------------------------------------------------------------------------------------
// Geometry
// ------------------------------------------------------------------------------------------------------------------------------

/**
 * @typedef {object} Koerper
 * @property {Box[]} boxen
 * @property {Array<{pts: P3[], ton: number, strich?: boolean, in?: Array<"iso"|"grundriss">}>} flaechen  flat context (ground, glass plate)
 * @property {Array<{a: P3, b: P3, strich?: "strich"|"strichpunkt"|"punkt", breite?: "dick"|"mittel"|"duenn", oben?: boolean}>} linien3d
 * @property {Array<{p: P3, text: string, anker?: "start"|"middle"|"end", klein?: boolean, warn?: boolean}>} texte3d
 * @property {{masse: Mass3[], titel: string}} iso
 * @property {{schnitt: number, linien: Linie2[], texte: Text2[], masse: Mass2[], titel?: string}} grundriss   plan: u = x, v = y; schnitt = cut height (m)
 * @property {{linien: Linie2[], texte: Text2[], masse: Mass2[], titel?: string}} ansicht       elevation from the front: u = x, v = z (up); titel = other title than the default
 */

/** @returns {Koerper} */
const leer = (/** @type {number} */ schnitt) => ({ boxen: [], flaechen: [], linien3d: [], texte3d: [], iso: { masse: [], titel: "Isometrie" },
  grundriss: { schnitt, linien: [], texte: [], masse: [] }, ansicht: { linien: [], texte: [], masse: [] } });

/** @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1 @param {number} z0 @param {number} z1 @param {Partial<Box>} [mehr] @returns {Box} */
const box = (x0, x1, y0, y1, z0, z1, mehr = {}) => ({ x0, x1, y0, y1, z0, z1, ...mehr });

/** @param {Record<string, any>} p @returns {Koerper} */
function carportKoerper(p) {
  const k = leer(1.0);
  const B = p.breite, T = p.tiefe, H = p.hoehe, st = zahl(p.pfosten_kante, 0.12), d = zahl(p.dach_dicke, 0.2), ue = zahl(p.ueberstand, 0.15);
  // posts along the depth: 3 per row above 5,00 m depth, 2 below; a middle row above 7,50 m width [ASSUMED] usual spans of glulam purlins
  const nY = T > 5 ? 3 : 2;
  const xs = B > 7.5 ? [0, (B - st) / 2, B - st] : [0, B - st];
  const ys = Array.from({ length: nY }, (_, i) => (T - st) * i / (nY - 1));
  k.flaechen.push({ pts: [[-0.6, -0.6, 0], [B + 0.6, -0.6, 0], [B + 0.6, T + 0.6, 0], [-0.6, T + 0.6, 0]], ton: 0.05, in: ["iso"] });
  // bay lines on the ground
  for (let i = 1; i < p.stellplaetze; i++) {
    const x = B * i / p.stellplaetze;
    k.linien3d.push({ a: [x, 0.3, 0], b: [x, T - 0.3, 0], strich: "strich", breite: "duenn" });
    k.grundriss.linien.push({ a: [x, 0.3], b: [x, T - 0.3], strich: "strich", breite: "duenn" });
  }
  if (p.figuren !== false) {
    // a car for scale, 4,70 × 1,85 × 1,50 m (middle class estate) per covered space
    for (let i = 0; i < p.stellplaetze; i++) {
      const cx = B * (i + 0.5) / p.stellplaetze, y0 = Math.max(0.3, (T - 4.7) / 2);
      k.boxen.push(box(cx - 0.925, cx + 0.925, y0, y0 + 4.7, 0.15, 0.85, { rolle: "figur", ton: 0.08 }));
      k.boxen.push(box(cx - 0.775, cx + 0.775, y0 + 1.3, y0 + 3.6, 0.85, 1.45, { rolle: "figur", ton: 0.1 }));
    }
  }
  for (const x of xs) for (const y of ys) k.boxen.push(box(x, x + st, y, y + st, 0, H - d, { ton: 0.2 }));
  k.boxen.push(box(-ue, B + ue, -ue, T + ue, H - d, H, { rolle: "dach", toene: { oben: 0.72, vorn: 0.3, seite: 0.4 } }));

  // boundary line at the chosen side, measured from the roof edge (the outermost part of the building)
  const a = p.grenzabstand, seite = p.grenze_seite || "vorn";
  /** @type {[number[], number[], number[], number[]]|null} */
  let g = null;   // [plan line a, plan line b, measured point at roof edge, point on boundary]
  if (seite === "vorn") g = [[-1.2, T + ue + a], [B + 1.2, T + ue + a], [B + ue, T + ue], [B + ue, T + ue + a]];
  else if (seite === "hinten") g = [[-1.2, -ue - a], [B + 1.2, -ue - a], [B + ue, -ue], [B + ue, -ue - a]];
  else if (seite === "links") g = [[-ue - a, -1.2], [-ue - a, T + 1.2], [-ue, T + ue], [-ue - a, T + ue]];
  else if (seite === "rechts") g = [[B + ue + a, -1.2], [B + ue + a, T + 1.2], [B + ue, T + ue], [B + ue + a, T + ue]];
  if (g && a <= 12) {
    k.grundriss.linien.push({ a: g[0], b: g[1], strich: "strichpunkt", breite: "dick" });
    const vertikal = seite === "links" || seite === "rechts";
    k.grundriss.texte.push({ p: vertikal ? [g[0][0], g[0][1] - 0.3] : [g[0][0], g[0][1] - 0.2], text: "Grenze", anker: vertikal ? "middle" : "start", klein: true });
    k.linien3d.push({ a: [g[0][0], g[0][1], 0], b: [g[1][0], g[1][1], 0], strich: "strichpunkt", breite: "mittel" });
    k.texte3d.push({ p: [g[0][0], g[0][1], 0], text: "Grundstücksgrenze", anker: "end", klein: true });
    if (a > 0) {
      const vert = seite === "vorn" || seite === "hinten";
      const [lo, hi] = vert ? [g[2][1], g[3][1]].sort((u, v) => u - v) : [g[2][0], g[3][0]].sort((u, v) => u - v);
      k.grundriss.masse.push(vert
        ? { a: [B + ue, lo], b: [B + ue, hi], seite: "rechts", ebene: 3, text: `${massText(a)} Grenze` }
        : { a: [lo, T + ue], b: [hi, T + ue], seite: "unten", ebene: 3, text: `${massText(a)} Grenze` });
    }
  }
  // dimensions
  k.iso.masse.push({ a: [-ue, T + ue, 0], b: [B + ue, T + ue, 0], dir: [0, 1, 0], ebene: 1 });
  k.iso.masse.push({ a: [B + ue, -ue, 0], b: [B + ue, T + ue, 0], dir: [1, 0, 0], ebene: 1 });
  k.iso.masse.push({ a: [-ue, T + ue, 0], b: [-ue, T + ue, H], dir: [-0.7071, 0.7071, 0], ebene: 1 });
  k.grundriss.masse.push({ a: [0, T], b: [B, T], seite: "unten", ebene: 1 });
  k.grundriss.masse.push({ a: [-ue, T], b: [B + ue, T], seite: "unten", ebene: 2 });
  for (let i = 0; i + 1 < ys.length; i++) k.grundriss.masse.push({ a: [B, ys[i] + st / 2], b: [B, ys[i + 1] + st / 2], seite: "rechts", ebene: 1 });
  k.grundriss.masse.push({ a: [B + ue, -ue], b: [B + ue, T + ue], seite: "rechts", ebene: 2 });
  k.ansicht.masse.push({ a: [0, 0], b: [0, H - d], seite: "links", ebene: 1, text: `${massText(H - d)} licht` });
  k.ansicht.masse.push({ a: [0, 0], b: [0, H], seite: "links", ebene: 2 });
  k.ansicht.masse.push({ a: [-ue, 0], b: [B + ue, 0], seite: "unten", ebene: 1 });
  return k;
}

/** @param {Record<string, any>} p @returns {Koerper} */
function schrankKoerper(p) {
  const k = leer(1.0);
  const B = p.breite, T = p.tiefe, H = p.hoehe, n = p.faecher, m = p.boeden, s = p.sockel;
  const d = 0.025;   // board thickness 25 mm [ASSUMED] usual carcass board (19 mm + edge / 25 mm shelf)
  if (p.wand !== false) {
    // the wall it stands against and the floor — context, drawn light
    k.boxen.push(box(-0.3, B + 0.3, -0.12, 0, 0, H + 0.25, { rolle: "wand", ton: 0.06 }));
    k.flaechen.push({ pts: [[-0.3, 0, 0], [B + 0.3, 0, 0], [B + 0.3, T + 0.5, 0], [-0.3, T + 0.5, 0]], ton: 0.04, in: ["iso"] });
  }
  const fach = (/** @type {number} */ i) => [B * i / n, B * (i + 1) / n];
  if (p.offen) {
    for (let i = 0; i <= n; i++) {
      const x = i === n ? B - d : i * (B - d) / n;
      k.boxen.push(box(x, x + d, 0, T, 0, H, { ton: 0.14 }));
    }
    for (let i = 0; i < n; i++) {
      const xa = i * (B - d) / n + d, xb = (i + 1) * (B - d) / n;
      for (let j = 0; j <= m + 1; j++) {
        const z = j === 0 ? 0 : j === m + 1 ? H - d : (H - d) * j / (m + 1);
        k.boxen.push(box(xa, xb, 0, T, z, z + d, { ton: 0.1 }));
      }
    }
    k.boxen.push(box(0, B, -0.008, 0, 0, H, { ton: 0.08, nur: "2d" }));   // back panel (plan / elevation only)
  } else {
    /** @type {Array<{a: P3, b: P3, strich?: boolean}>} */
    const details = [];
    for (let i = 1; i < n; i++) details.push({ a: [B * i / n, T, s + 0.005], b: [B * i / n, T, H - 0.005] });
    // handle strips next to the door joints (grip-less: a short line marks the opening edge)
    for (let i = 0; i < n; i++) {
      const xg = i % 2 === 0 ? fach(i)[1] - 0.05 : fach(i)[0] + 0.05;
      details.push({ a: [xg, T, s + (H - s) * 0.45], b: [xg, T, s + (H - s) * 0.55] });
    }
    if (s > 0) k.boxen.push(box(0.03, B - 0.03, 0, T - 0.05, 0, s, { ton: 0.3 }));
    k.boxen.push(box(0, B, 0, T, s, H, { ton: 0.1, details }));
    // inner shelves only in the plan cut and dashed in the elevation (behind the doors)
    for (let i = 1; i <= m; i++) {
      const z = s + (H - s) * i / (m + 1);
      k.ansicht.linien.push({ a: [0.03, z], b: [B - 0.03, z], strich: "strich", breite: "duenn" });
    }
  }
  k.iso.masse.push({ a: [0, T, 0], b: [B, T, 0], dir: [0, 1, 0], ebene: 1 });
  k.iso.masse.push({ a: [B, 0, 0], b: [B, T, 0], dir: [1, 0, 0], ebene: 1 });
  k.iso.masse.push({ a: [0, T, 0], b: [0, T, H], dir: [-0.7071, 0.7071, 0], ebene: 1 });
  if (n > 1) for (let i = 0; i < n; i++) k.grundriss.masse.push({ a: [fach(i)[0], T], b: [fach(i)[1], T], seite: "unten", ebene: 1 });
  k.grundriss.masse.push({ a: [0, T], b: [B, T], seite: "unten", ebene: n > 1 ? 2 : 1 });
  k.grundriss.masse.push({ a: [B, 0], b: [B, T], seite: "rechts", ebene: 1 });
  if (n > 1) for (let i = 0; i < n; i++) k.ansicht.masse.push({ a: [fach(i)[0], 0], b: [fach(i)[1], 0], seite: "unten", ebene: 1 });
  k.ansicht.masse.push({ a: [0, 0], b: [B, 0], seite: "unten", ebene: n > 1 ? 2 : 1 });
  if (s > 0) {
    k.ansicht.masse.push({ a: [B, 0], b: [B, s], seite: "rechts", ebene: 1 });
    k.ansicht.masse.push({ a: [B, s], b: [B, H], seite: "rechts", ebene: 1 });
  }
  k.ansicht.masse.push({ a: [B, 0], b: [B, H], seite: "rechts", ebene: s > 0 ? 2 : 1 });
  return k;
}

/** @param {Record<string, any>} p @returns {Koerper} */
function ofenKoerper(p) {
  const k = leer(1.0);
  const B = p.breite, T = p.tiefe, H = p.hoehe, RH = p.raumhoehe, w = p.wand_abstand;
  const kamin = p.variante === "kaminofen";
  // context: the wall with the chimney behind the stove, the floor in front. Room width 2,40 m, floor depth 2,00 m [ASSUMED] sketch frame.
  const raumB = Math.max(2.4, B + 1.6), x0 = (raumB - B) / 2, xm = x0 + B / 2;
  const sk = 0.4;   // chimney 40 × 40 cm, one flue (system chimney) [ASSUMED]
  k.boxen.push(box(0, raumB, -0.12, 0, 0, RH, { rolle: "wand", ton: 0.05 }));
  k.boxen.push(box(xm - sk / 2, xm + sk / 2, -0.38, 0.02, 0, RH, { rolle: "wand", ton: 0.12 }));   // 2 cm proud of the wall
  k.texte3d.push({ p: [xm, -0.2, RH + 0.12], text: "Schornstein", anker: "middle", klein: true });
  k.flaechen.push({ pts: [[0, 0, 0], [raumB, 0, 0], [raumB, 2.0, 0], [0, 2.0, 0]], ton: 0.04, in: ["iso"] });
  const y0 = Math.max(w, 0.02), y1 = y0 + T;
  if (kamin) {
    if (p.glasplatte !== false) {
      // floor protection in front of the stove: ≥ 50 cm to the front, ≥ 30 cm to the sides (MFeuV § 4 Abs. 7 / DIN 18896) [ASSUMED] plate size
      const gx0 = x0 - 0.3, gx1 = x0 + B + 0.3, gy1 = y1 + 0.5;
      k.flaechen.push({ pts: [[gx0, 0, 0.004], [gx1, 0, 0.004], [gx1, gy1, 0.004], [gx0, gy1, 0.004]], ton: 0.1, strich: false, in: ["iso", "grundriss"] });
      k.grundriss.masse.push({ a: [gx0, gy1], b: [gx1, gy1], seite: "unten", ebene: 2, text: `Glasplatte ${massText(gx1 - gx0)}` });
    }
    const tuer = [{ a: /** @type {P3} */ ([x0 + 0.08, y1, 0.35]), b: /** @type {P3} */ ([x0 + B - 0.08, y1, 0.35]) },
      { a: /** @type {P3} */ ([x0 + B - 0.08, y1, 0.35]), b: /** @type {P3} */ ([x0 + B - 0.08, y1, H - 0.2]) },
      { a: /** @type {P3} */ ([x0 + B - 0.08, y1, H - 0.2]), b: /** @type {P3} */ ([x0 + 0.08, y1, H - 0.2]) },
      { a: /** @type {P3} */ ([x0 + 0.08, y1, H - 0.2]), b: /** @type {P3} */ ([x0 + 0.08, y1, 0.35]) }];
    k.boxen.push(box(x0, x0 + B, y0, y1, 0, H, { ton: 0.6, toene: { oben: 0.5, vorn: 0.62, seite: 0.75 }, details: tuer }));
    // flue pipe Ø 150 mm (drawn square): up from the stove, then back into the chimney
    const r = 0.06, ry = y0 + T / 2, oben = H + Math.max(p.rohr, 0.3);
    k.boxen.push(box(xm - r, xm + r, ry - r, ry + r, H, oben, { ton: 0.45 }));
    k.boxen.push(box(xm - r, xm + r, 0, ry + r, oben - 2 * r, oben, { ton: 0.45 }));
    k.ansicht.masse.push({ a: [x0 + B, 0], b: [x0 + B, oben], seite: "rechts", ebene: 2, text: `${massText(oben)} Rohr` });
  } else {
    // tiled stove: plinth, tiled body with joints, fire door, cornice
    const sockel = 0.12, gesims = 0.07, z1 = H - gesims;
    /** @type {Array<{a: P3, b: P3}>} */
    const fugen = [];
    const nz = Math.max(2, Math.round((z1 - sockel) / 0.3));
    for (let i = 1; i < nz; i++) {
      const z = sockel + (z1 - sockel) * i / nz;
      fugen.push({ a: [x0 + 0.05, y1 - 0.05, z], b: [x0 + B - 0.05, y1 - 0.05, z] }, { a: [x0 + B - 0.05, y0, z], b: [x0 + B - 0.05, y1 - 0.05, z] });
    }
    const nx = Math.max(2, Math.round((B - 0.1) / 0.22));
    for (let i = 1; i < nx; i++) {
      const x = x0 + 0.05 + (B - 0.1) * i / nx;
      fugen.push({ a: [x, y1 - 0.05, sockel], b: [x, y1 - 0.05, z1] });
    }
    const tb = Math.min(0.4, B * 0.4), tx = xm - tb / 2;
    k.boxen.push(box(x0, x0 + B, y0, y1, 0, sockel, { ton: 0.3 }));
    k.boxen.push(box(x0 + 0.05, x0 + B - 0.05, y0, y1 - 0.05, sockel, z1, { ton: 0.1, details: fugen }));
    k.boxen.push(box(tx, tx + tb, y1 - 0.05, y1 - 0.04, 0.35, 0.75, { ton: 0.85 }));
    k.boxen.push(box(x0, x0 + B, y0, y1, z1, H, { ton: 0.3 }));
    k.ansicht.masse.push({ a: [x0 + B, 0], b: [x0 + B, sockel], seite: "rechts", ebene: 1 });
    k.ansicht.masse.push({ a: [x0 + B, sockel], b: [x0 + B, H], seite: "rechts", ebene: 1 });
  }
  if (mitSicherheitspaket(p)) {
    // safety package: differential-pressure switch with sensor on the wall, switching the bathroom fans; combustion air duct from outside
    const sx = Math.max(0.15, x0 - 0.55);
    k.boxen.push(box(sx, sx + 0.16, 0, 0.04, 1.55, 1.75, { ton: 0.5 }));
    k.texte3d.push({ p: [sx + 0.25, 0.02, 1.9], text: "Unterdruckwächter mit Sensor", anker: "start", klein: true });
    k.linien3d.push({ a: [sx + 0.08, 0.04, 1.55], b: [sx + 0.08, 0.04, 0.1], strich: "strich", breite: "duenn", oben: true });
    k.texte3d.push({ p: [sx - 0.05, 0.3, 0.75], text: "schaltet die Badlüfter ab", anker: "end", klein: true, warn: true });
    k.linien3d.push({ a: [x0 + 0.15, 2.0, 0.01], b: [x0 + 0.15, y1 - 0.05, 0.01], breite: "dick" });
    k.texte3d.push({ p: [x0 - 0.6, 2.15, 0], text: "Verbrennungsluft von außen mit Motorklappe", anker: "end", klein: true });
    k.grundriss.linien.push({ a: [x0 + 0.15, 2.0], b: [x0 + 0.15, y1], strich: "strich", breite: "mittel" });
    k.grundriss.texte.push({ p: [sx + 0.08, -0.35], text: "UDW", anker: "middle", klein: true });
    k.ansicht.texte.push({ p: [sx + 0.08, 1.85], text: "Unterdruckwächter", anker: "middle", klein: true });
  }
  k.iso.masse.push({ a: [x0, y1, 0], b: [x0 + B, y1, 0], dir: [0, 1, 0], ebene: 1 });
  k.iso.masse.push({ a: [x0 + B, y0, 0], b: [x0 + B, y1, 0], dir: [1, 0, 0], ebene: 1 });
  k.iso.masse.push({ a: [x0, y1, 0], b: [x0, y1, H], dir: [-0.7071, 0.7071, 0], ebene: 1 });
  k.grundriss.masse.push({ a: [x0, y1], b: [x0 + B, y1], seite: "unten", ebene: 1 });
  k.grundriss.masse.push({ a: [x0 + B, y0], b: [x0 + B, y1], seite: "rechts", ebene: 1 });
  if (w > 0) k.grundriss.masse.push({ a: [x0 + B, 0], b: [x0 + B, y0], seite: "rechts", ebene: 1 });
  k.ansicht.masse.push({ a: [x0, 0], b: [x0 + B, 0], seite: "unten", ebene: 1 });
  k.ansicht.masse.push({ a: [x0 + B, 0], b: [x0 + B, H], seite: "rechts", ebene: kamin ? 1 : 2 });
  k.ansicht.masse.push({ a: [0, 0], b: [0, RH], seite: "links", ebene: 1, text: `${massText(RH)} Raum` });
  return k;
}

/** Gap drawn between two pieces of a broken fence run, m in the drawing (stands for the part left out). */
const BRUCH_LUECKE_M = 1.2;
/**
 * The pieces of a long fence run shown in a cut-out: the first and last two fields and the gate with one field on each side,
 * overlapping pieces joined. `x` maps a place on the real run to the drawing (a place inside a gap falls on its left edge).
 * @param {Record<string, any>} p effective fence parameters @param {ReturnType<typeof zaunTeilung>} teilung
 * @returns {{stuecke: Array<{x0: number, x1: number}>, x: (x: number) => number}} pieces on the real run, m
 */
function zaunStuecke(p, { felder, tor }) {
  const L = p.laenge, n = felder.length;
  const roh = [{ x0: 0, x1: felder[Math.min(1, n - 1)]?.x1 ?? L }, { x0: felder[Math.max(0, n - 2)]?.x0 ?? 0, x1: L }];
  if (tor) roh.push({ x0: Math.max(0, tor.x0 - p.feldbreite), x1: Math.min(L, tor.x1 + p.feldbreite) });
  /** @type {Array<{x0: number, x1: number}>} */
  const stuecke = [];
  for (const r of roh.sort((a, b) => a.x0 - b.x0)) {
    const l = stuecke[stuecke.length - 1];
    if (l && r.x0 <= l.x1 + BRUCH_LUECKE_M) l.x1 = Math.max(l.x1, r.x1); else stuecke.push({ ...r });
  }
  const x = (/** @type {number} */ v) => {
    let u = 0;
    for (const r of stuecke) {
      if (v < r.x0 - 1e-6) return u - BRUCH_LUECKE_M;
      if (v <= r.x1 + 1e-6) return u + v - r.x0;
      u += r.x1 - r.x0 + BRUCH_LUECKE_M;
    }
    return u - BRUCH_LUECKE_M;
  };
  return { stuecke, x };
}

/**
 * @param {Record<string, any>} p effective fence parameters
 * @param {boolean} [ausschnitt] plan and elevation show the ends and the gate with break lines between them (finding A-10: a run too long
 *   for the sheet); every dimension still states the real length
 * @returns {Koerper}
 */
function zaunKoerper(p, ausschnitt = false) {
  const k = leer(0.6);
  const h = p.hoehe, pk = 0.06, pt = 0.04;   // post 60 × 40 mm
  const teilung = zaunTeilung(p);
  const { felder, tor, pfosten } = teilung;
  // --- plan and elevation: the whole run, or its ends and the gate ---------------------------------------------------------
  const { stuecke, x: X } = ausschnitt ? zaunStuecke(p, teilung) : { stuecke: [{ x0: 0, x1: p.laenge }], x: (/** @type {number} */ v) => v };
  const gebrochen = stuecke.length > 1;
  if (gebrochen) { k.grundriss.titel = "Grundriss (Ausschnitt)"; k.ansicht.titel = "Ansicht von vorn (Ausschnitt)"; }
  /** real length as the text of a dimension; undefined = the drawn length is the real one @param {number} a @param {number} b */
  const wahr = (a, b) => (gebrochen ? massText(b - a) : undefined);
  const im = (/** @type {number} */ x) => stuecke.some((r) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6);
  for (const f of felder) {
    for (const r of stuecke) {
      const a = Math.max(f.x0 + pk / 2, r.x0), b = Math.min(f.x1 - pk / 2, r.x1);
      if (b - a > 1e-3) k.boxen.push(box(X(a), X(b), -0.01, 0.01, 0.05, h, { ton: 0.12, nur: "2d" }));
    }
  }
  for (const x of pfosten.filter(im)) k.boxen.push(box(X(x) - pk / 2, X(x) + pk / 2, -pt / 2, pt / 2, 0, h + 0.05, { ton: 0.8, nur: "2d" }));
  // break lines (DIN ISO 128: thin zigzag line) at both edges of each gap, in plan and elevation
  for (let i = 0; i + 1 < stuecke.length; i += 1) {
    for (const x of [X(stuecke[i].x1) + 0.12, X(stuecke[i + 1].x0) - 0.12]) {
      const zug = (/** @type {number} */ v0, /** @type {number} */ v1) => [[0, 0], [0, 0.42], [0.1, 0.46], [-0.1, 0.54], [0, 0.58], [0, 1]].map(([u, v]) => [x + u, v0 + v * (v1 - v0)]);
      for (const [ziel, pts] of /** @type {Array<[Linie2[], number[][]]>} */ ([[k.grundriss.linien, zug(-0.4, 0.4)], [k.ansicht.linien, zug(0, h + 0.15)]])) {
        for (let n = 0; n + 1 < pts.length; n += 1) ziel.push({ a: pts[n], b: pts[n + 1], breite: "duenn" });
      }
    }
  }
  const E = X(p.laenge);
  if (tor) {
    const tb = tor.x1 - tor.x0, t0 = X(tor.x0), t1 = X(tor.x1);
    k.boxen.push(box(t0 + pk / 2 + 0.02, t1 - pk / 2 - 0.02, 0.01, 0.04, 0.05, h, { ton: 0.08, nur: "2d" }));
    k.ansicht.linien.push({ a: [t0 + pk, 0.05], b: [t1 - pk, h], breite: "duenn" });
    // swing into the plot (+y = garden side): quarter circle from the hinge post
    /** @type {number[][]} */
    const bogen = [];
    for (let i = 0; i <= 12; i++) { const w = (Math.PI / 2) * i / 12; bogen.push([t0 + tb * Math.cos(w), tb * Math.sin(w)]); }
    for (let i = 0; i + 1 < bogen.length; i++) k.grundriss.linien.push({ a: bogen[i], b: bogen[i + 1], breite: "duenn", strich: "strich" });
    k.grundriss.linien.push({ a: [t0, 0], b: [t0, tb], breite: "mittel" });
    k.grundriss.texte.push({ p: [t0 + tb / 2, tb + 0.35], text: "Tor öffnet zum Grundstück", anker: "middle", klein: true });
    k.grundriss.masse.push({ a: [0, 0], b: [t0, 0], seite: "oben", ebene: 1, text: wahr(0, tor.x0) });
    k.grundriss.masse.push({ a: [t0, 0], b: [t1, 0], seite: "oben", ebene: 1, text: `Tor ${massText(tb)}` });
    k.grundriss.masse.push({ a: [t1, 0], b: [E, 0], seite: "oben", ebene: 1, text: wahr(tor.x1, p.laenge) });
    k.ansicht.masse.push({ a: [t0, 0], b: [t1, 0], seite: "unten", ebene: 1, text: `Tor ${massText(tb)}` });
    if (tor.x0 > 0.01) k.ansicht.masse.push({ a: [0, 0], b: [t0, 0], seite: "unten", ebene: 1, text: wahr(0, tor.x0) });
    if (p.laenge - tor.x1 > 0.01) k.ansicht.masse.push({ a: [t1, 0], b: [E, 0], seite: "unten", ebene: 1, text: wahr(tor.x1, p.laenge) });
  }
  if (p.grenze?.name) k.grundriss.texte.push({ p: [E / 2, -0.6], text: `${p.grenze.name} ${massText(p.laenge)} m`, anker: "middle", klein: true });
  k.grundriss.linien.push({ a: [-0.5, -0.12], b: [E + 0.5, -0.12], strich: "strichpunkt", breite: "duenn" });
  k.grundriss.masse.push({ a: [0, 0], b: [E, 0], seite: "oben", ebene: tor ? 2 : 1, text: wahr(0, p.laenge) });
  k.ansicht.masse.push({ a: [0, 0], b: [E, 0], seite: "unten", ebene: tor ? 2 : 1, text: wahr(0, p.laenge) });
  k.ansicht.masse.push({ a: [0, 0], b: [0, h], seite: "links", ebene: 1 });

  // --- isometry: a cut-out (Musterhaus: "Ausschnitt") — up to three fields before the gate, the gate, one field after it ---------
  const vorTor = tor ? felder.filter((f) => f.x1 <= tor.x0 + 1e-6).slice(-3) : felder.slice(0, 4);
  const nachTor = tor ? felder.filter((f) => f.x0 >= tor.x1 - 1e-6).slice(0, 1) : [];
  const teile = [...vorTor, ...(tor ? [tor] : []), ...nachTor];
  const ab = teile.length ? teile[0].x0 : 0;
  const bis = teile.length ? teile[teile.length - 1].x1 : p.laenge;
  k.iso.titel = bis - ab < p.laenge - 0.01 ? "Isometrie (Ausschnitt)" : "Isometrie";
  k.flaechen.push({ pts: [[-0.5, -0.8, 0], [bis - ab + 0.5, -0.8, 0], [bis - ab + 0.5, 0.8, 0], [-0.5, 0.8, 0]], ton: 0.04, in: ["iso"] });
  const isoPfosten = new Set();
  for (const f of teile) {
    const x0 = f.x0 - ab, x1 = f.x1 - ab, istTor = tor && f.x0 === tor.x0;
    for (const x of [x0, x1]) {
      const key = r2(x);
      if (isoPfosten.has(key)) continue;
      isoPfosten.add(key);
      k.boxen.push(box(x - pk / 2, x + pk / 2, -pt / 2, pt / 2, 0, h + 0.05, { ton: 0.8, nur: "iso" }));
    }
    /** @type {Array<{a: P3, b: P3}>} */
    const gitter = [];
    const xa = x0 + pk / 2 + (istTor ? 0.03 : 0), xb = x1 - pk / 2 - (istTor ? 0.03 : 0);
    for (let x = xa + 0.2; x < xb - 0.05; x += 0.2) gitter.push({ a: [x, 0.01, 0.06], b: [x, 0.01, h] });
    for (const z of [0.06 + (h - 0.06) / 3, 0.06 + 2 * (h - 0.06) / 3]) gitter.push({ a: [xa, 0.01, z], b: [xb, 0.01, z] });
    if (istTor) gitter.push({ a: [xa, 0.01, 0.06], b: [xb, 0.01, h] });
    k.boxen.push(box(xa, xb, -0.01, 0.01, 0.05, h, { ton: istTor ? 0.2 : 0.06, details: gitter, nur: "iso" }));
  }
  const ersteBreite = teile.find((f) => !(tor && f.x0 === tor.x0));
  if (ersteBreite) k.iso.masse.push({ a: [ersteBreite.x0 - ab, 0, 0], b: [ersteBreite.x1 - ab, 0, 0], dir: [0, 1, 0], ebene: 1 });
  if (tor) k.iso.masse.push({ a: [tor.x0 - ab, 0, 0], b: [tor.x1 - ab, 0, 0], dir: [0, 1, 0], ebene: 1, text: `Tor ${massText(tor.x1 - tor.x0)}` });
  k.iso.masse.push({ a: [bis - ab, 0, 0], b: [bis - ab, 0, h], dir: [0.7071, -0.7071, 0], ebene: 1 });
  return k;
}

/**
 * The component as 3D boxes plus context, view extras and dimension specs (metres). See the typedef Koerper.
 * @param {Pick<Blatt, "art"|"parameter">} blatt
 * @param {{ausschnitt?: boolean}} [opt] ausschnitt: a long fence shows its ends and the gate with break lines in plan and elevation
 * @returns {Koerper}
 */
export function koerper(blatt, opt = {}) {
  const p = wirksameParameter(blatt);
  if (blatt.art === "carport") return carportKoerper(p);
  if (blatt.art === "schrank") return schrankKoerper(p);
  if (blatt.art === "ofen") return ofenKoerper(p);
  return zaunKoerper(p, !!opt.ausschnitt);
}

// ------------------------------------------------------------------------------------------------------------------------------
// Spec text, checks, price
// ------------------------------------------------------------------------------------------------------------------------------

/**
 * Short spec text of the sheet (German document text, like LV texts): one sentence per line.
 * @param {Pick<Blatt, "art"|"parameter"|"notiz">} blatt
 * @returns {string[]}
 */
export function beschreibung(blatt) {
  const p = wirksameParameter(blatt);
  /** @type {string[]} */
  const z = [];
  if (blatt.art === "carport") {
    const ue = zahl(p.ueberstand, 0.15), st = Math.round(zahl(p.pfosten_kante, 0.12) * 100);
    z.push(`${p.stellplaetze === 1 ? "Einzelcarport" : `Carport für ${p.stellplaetze} Stellplätze`} ${massText(p.breite)} × ${massText(p.tiefe)} m, Höhe ${massText(p.hoehe)} m (lichte Höhe ${massText(p.hoehe - zahl(p.dach_dicke, 0.2))} m).`);
    z.push(`${p.material}; Pfosten ${st} × ${st} cm auf Punktfundamenten, offen ohne Wände.`);
    z.push(`Dachfläche ${massText((p.breite + 2 * ue) * (p.tiefe + 2 * ue))} m²; Abstand zur Grundstücksgrenze (${p.grenze_seite || "vorn"}) ${massText(p.grenzabstand)} m.`);
  } else if (blatt.art === "schrank") {
    z.push(`${p.offen ? "Regal offen" : "Einbauschrank nach Maß"} ${massText(p.breite)} × ${massText(p.tiefe)} × ${massText(p.hoehe)} m (B × T × H).`);
    z.push(p.offen
      ? `${p.faecher} ${p.faecher === 1 ? "Fach" : "Fächer"} à ${massText(p.breite / p.faecher)} m, je ${p.boeden} Einlegeböden.`
      : `${p.faecher} ${p.faecher === 1 ? "Drehtür" : "Drehtüren"} à ${massText(p.breite / p.faecher)} m, je Fach ${p.boeden} Einlegeböden, Sockel ${Math.round(p.sockel * 100)} cm.`);
    z.push(`${p.material}.`);
  } else if (blatt.art === "ofen") {
    const kamin = p.variante === "kaminofen";
    z.push(kamin
      ? `Kaminofen raumluftunabhängig ${massText(p.breite)} × ${massText(p.tiefe)} × ${massText(p.hoehe)} m, Stahl mit Glastür, DIBt-Zulassung für den Betrieb mit Lüftungsanlage.`
      : `Kachelofen vom Ofenbauer gesetzt ${massText(p.breite)} × ${massText(p.tiefe)} × ${massText(p.hoehe)} m, Grund- oder Warmluftofen, Keramik.`);
    if (p.schornstein === "neu") z.push(`Schornstein einzügig (Systemschornstein), ca. ${massText(p.schornstein_laenge)} m.`);
    else z.push("Anschluss an vorhandenen Schornstein.");
    if (kamin && p.glasplatte !== false) z.push("Glas-Bodenplatte als Funkenschutz vor dem Ofen.");
    if (mitSicherheitspaket(p)) z.push("Wegen der Abluftventilatoren in Bad/WC: Unterdruckwächter mit Sensor (schaltet die Lüfter ab) und Verbrennungsluft von außen mit Motorklappe.");
  } else {
    const { felder, tor } = zaunTeilung(p);
    z.push(`Zaun ${massText(p.laenge)} m${p.grenze?.name ? ` entlang ${p.grenze.name}` : ""}, Höhe ${massText(p.hoehe)} m, ${felder.length} ${felder.length === 1 ? "Feld" : "Felder"} à höchstens ${massText(p.feldbreite)} m.`);
    z.push(`${p.material}.`);
    if (tor) z.push(`Tor ${massText(tor.x1 - tor.x0)} × ${massText(p.hoehe)} m, ${tor.x1 - tor.x0 > 1.5 ? "Einfahrtstor zweiflügelig" : "einflügelig"}, Rahmen mit Stabfüllung, Schloss, Bodenanschlag; öffnet zum Grundstück.`);
  }
  const notiz = String(blatt.notiz || "").trim();
  if (notiz) z.push(notiz);
  return z;
}

/**
 * Checks of the sheet. All are warnings (stufe "warn") or notes ("info"): they name a rule the architect weighs for the site — the
 * tab never refuses a drawing, because state law, development plan and chimney sweep decide, not the tool.
 * @param {Pick<Blatt, "art"|"parameter">} blatt
 * @returns {Array<{stufe: "warn"|"info", text: string}>}
 */
export function hinweise(blatt) {
  const p = wirksameParameter(blatt);
  /** @type {Array<{stufe: "warn"|"info", text: string}>} */
  const h = [];
  if (blatt.art === "carport") {
    // warn, not fail: border garages/carports are privileged up to 9 m length and 3 m mean wall height (e.g. Art. 6 Abs. 7 BayBO,
    // § 6 Abs. 8 MBO) — beyond that the distance areas apply; the state law of the site decides
    const laengeAnGrenze = p.grenze_seite === "links" || p.grenze_seite === "rechts" ? p.tiefe : p.breite;
    if (p.grenzabstand < 3 && (laengeAnGrenze > 9 || p.hoehe > 3)) {
      h.push({ stufe: "warn", text: "Grenzbebauung: Länge an der Grenze über 9 m oder Höhe über 3 m – Abstandsflächen nach Landesbauordnung prüfen (z. B. Art. 6 Abs. 7 BayBO)." });
    }
    // warn: many development plans and parking statutes ask for a storage space of 3 m in front of garages/carports towards the street
    if (p.grenze_seite === "vorn" && p.grenzabstand < 3) h.push({ stufe: "warn", text: "Abstand zur Straßengrenze unter 3,00 m – Stauraum nach Bebauungsplan / Garagenverordnung prüfen." });
  } else if (blatt.art === "ofen") {
    // warn: room-air-dependent fireplaces in rooms with extract fans need a safety device (MFeuV § 4 Abs. 2) — the chimney sweep accepts it
    if (p.badluefter && !mitSicherheitspaket(p)) {
      h.push({ stufe: "warn", text: "Abluftventilatoren im Haus, aber kein Unterdruckwächter: Feuerstätte und Lüftung brauchen eine Sicherheitseinrichtung (MFeuV § 4 Abs. 2)." });
    }
    if (!p.badluefter) h.push({ stufe: "info", text: "Keine Badlüfter angegeben – ob ein Unterdruckwächter nötig ist, entscheidet der Bezirkskaminkehrer." });
  } else if (blatt.art === "zaun") {
    // warn: front-garden fences are often limited (e.g. ≤ 1,25 m transparent) by the development plan or a local statute
    if (p.hoehe > 1.25) h.push({ stufe: "info", text: "Zaunhöhe über 1,25 m – Festsetzungen des Bebauungsplans / der Einfriedungssatzung prüfen." });
  } else if (blatt.art === "schrank") {
    if (!p.offen && p.breite / p.faecher > 0.65) h.push({ stufe: "info", text: "Türbreite über 65 cm – Drehtüren werden schwer; mehr Fächer oder Schiebetüren erwägen." });
  }
  return h;
}

/**
 * @typedef {{text: string, menge: number, einheit: string, ep: number, netto: number, haupt: boolean}} Posten
 * @typedef {{posten: Posten[], netto: number, ust: number, brutto: number, quelle: "saetze"|"vorlage"|"lv", lv: {id: string, oz: string, text: string}|null, fehlt_lv: boolean}} Preis
 */

/**
 * The template price of a sheet while its dimensions are those of the template, else null.
 * @param {Pick<Blatt, "art"|"parameter"|"festpreis">} blatt
 * @returns {Festpreis|null}
 */
export function gueltigerFestpreis(blatt) {
  const f = blatt?.festpreis;
  if (!f || !Number.isFinite(f.ep) || f.ep < 0) return null;
  const p = wirksameParameter(blatt);
  return Object.entries(f.masse || {}).every(([k, v]) => p[k] === v) ? f : null;
}

/**
 * True when an LV position was made from the template price of this sheet (lvPositionAusBlatt) and still has the text of the template.
 * @param {Pick<Blatt, "festpreis">} blatt @param {any} pos LVPosition record @returns {boolean}
 */
const ausVorlagenpreis = (blatt, pos) => !!blatt?.festpreis && pos?.quelle === "bauteil"
  && String(pos.short_text || pos.title || "") === blatt.festpreis.text;

/**
 * True when the extras of the sheet (gate …) are already part of the price of its LV position. This is a fact of the POSITION, not of
 * the current dimensions: a changed panel width must not add the gate a second time (finding BIB-2). Positions carry
 * `nebenposten_enthalten` since then; older ones are recognised by their origin and the text of the template.
 * @param {Pick<Blatt, "festpreis">} blatt @param {any} pos LVPosition record @returns {boolean}
 */
const nebenpostenEnthalten = (blatt, pos) => (typeof pos?.nebenposten_enthalten === "boolean" ? pos.nebenposten_enthalten
  : ausVorlagenpreis(blatt, pos) && !!blatt.festpreis?.alles && zahl(blatt.festpreis.masse?.tor_breite, 0) > 0);

/**
 * Warning (German = i18n key) when the dimensions no longer are those of the office template whose price the sheet uses or used. With
 * a linked position only while that still has the text AND the unit price of the template: once the user corrected it, it is settled.
 * @param {Pick<Blatt, "art"|"parameter"|"lv_id"|"festpreis">} blatt
 * @param {any[]} [lvPositionen] LVPosition records of the project
 * @returns {string|null}
 */
export function vorlagenHinweis(blatt, lvPositionen = []) {
  if (!blatt?.festpreis || gueltigerFestpreis(blatt)) return null;
  const pos = blatt.lv_id ? (Array.isArray(lvPositionen) ? lvPositionen : []).find((x) => x && x.id === blatt.lv_id) : null;
  if (!pos) return "Maße geändert – der Preis der Bürovorlage gilt nicht mehr, gerechnet wird mit Einheitspreisen.";
  const unveraendert = ausVorlagenpreis(blatt, pos) && Math.abs(Number(pos.unit_price) - blatt.festpreis.ep) < 0.005;
  return unveraendert ? "Maße geändert – die LV-Position gilt noch für die Maße der Bürovorlage. Text und Preis im LV prüfen." : null;
}

/** @param {string} text @param {number} menge @param {string} einheit @param {number} ep @param {boolean} haupt @returns {Posten} */
const posten = (text, menge, einheit, ep, haupt) => ({ text, menge: r2(menge), einheit, ep, netto: Math.round(r2(menge) * ep * 100) / 100, haupt });

/**
 * Price of the sheet: net from the unit rates and the parameters; with a linked LV position the main items are replaced by that
 * position (quantity × unit price of the LV), the extras (safety package, chimney, gate …) stay unless the position already contains
 * them (nebenpostenEnthalten). Gross = net × (1 + UST_SATZ).
 * @param {Pick<Blatt, "art"|"parameter"|"saetze"|"lv_id"|"festpreis">} blatt
 * @param {any[]} [lvPositionen] LVPosition records of the project
 * @returns {Preis} euros
 */
export function preis(blatt, lvPositionen = []) {
  const p = wirksameParameter(blatt), s = wirksameSaetze(blatt);
  /** @type {Posten[]} */
  let liste = [];
  if (blatt.art === "carport") {
    const ue = zahl(p.ueberstand, 0.15);
    const nY = p.tiefe > 5 ? 3 : 2, nX = p.breite > 7.5 ? 3 : 2;
    liste.push(posten("Carport-Dach mit Pfetten, Abdichtung, Rinne", (p.breite + 2 * ue) * (p.tiefe + 2 * ue), "m²", s.dach_m2, true));
    liste.push(posten("Pfosten mit Punktfundament", nX * nY, "St", s.pfosten_st, true));
  } else if (blatt.art === "schrank") {
    liste.push(posten(p.offen ? "Regal offen, Ansichtsfläche" : "Einbauschrank, Frontfläche", p.breite * p.hoehe, "m²", p.offen ? s.offen_m2 : s.front_m2, true));
    if (p.boeden > 0) liste.push(posten("Einlegeböden", p.faecher * p.boeden, "St", s.boden_st, true));
  } else if (blatt.art === "ofen") {
    liste.push(posten(p.variante === "kaminofen" ? "Kaminofen raumluftunabhängig, geliefert und angeschlossen" : "Kachelofen, gesetzt", 1, "St", s.ofen_st, true));
    if (p.variante === "kaminofen" && p.glasplatte !== false) liste.push(posten("Glas-Bodenplatte", 1, "St", s.glasplatte_st, false));
    if (mitSicherheitspaket(p)) liste.push(posten("Unterdruckwächter mit Sensor, Verbrennungsluft, Anschluss", 1, "psch", s.sicherheit_psch, false));
    if (p.schornstein === "neu" && p.schornstein_laenge > 0) liste.push(posten("Schornstein einzügig", p.schornstein_laenge, "m", s.schornstein_m, false));
  } else {
    const { tor } = zaunTeilung(p);
    const tb = tor ? tor.x1 - tor.x0 : 0;
    liste.push(posten(`Zaun H ${massText(p.hoehe)} m inkl. Pfosten`, p.laenge - tb, "m", s.zaun_m, true));
    if (tor) liste.push(posten(`Tor ${massText(tb)} × ${massText(p.hoehe)} m`, 1, "St", s.tor_st, false));
  }
  const neben = liste.filter((x) => !x.haupt);
  const fest = gueltigerFestpreis(blatt);
  if (fest) {
    const menge = fest.einheit === "m" ? zahl(p.laenge, 1) : 1;
    liste = [posten(fest.text, menge, fest.einheit, fest.ep, true), ...(fest.alles ? [] : neben)];
  }
  /** @type {Preis["lv"]} */
  let lv = null;
  let fehlt = false;
  if (blatt.lv_id) {
    const pos = (Array.isArray(lvPositionen) ? lvPositionen : []).find((x) => x && x.id === blatt.lv_id);
    if (pos) {
      const menge = Number(pos.quantity), ep = Number(pos.unit_price);
      const text = String(pos.short_text || pos.title || "LV-Position");
      lv = { id: pos.id, oz: String(pos.oz ?? ""), text };
      liste = [posten(`LV ${lv.oz} ${text}`.trim(), Number.isFinite(menge) ? menge : 1, String(pos.unit || "St"), Number.isFinite(ep) ? ep : 0, true),
        ...(nebenpostenEnthalten(blatt, pos) ? [] : neben)];
    } else fehlt = true;
  }
  const netto = Math.round(liste.reduce((a, x) => a + x.netto, 0) * 100) / 100;
  const ust = Math.round(netto * UST_SATZ * 100) / 100;
  return { posten: liste, netto, ust, brutto: Math.round((netto + ust) * 100) / 100, quelle: lv ? "lv" : fest ? "vorlage" : "saetze", lv, fehlt_lv: fehlt };
}

/** Euros for the sheet: "12.345 €". @param {number} v euros @returns {string} */
export const euroText = euro;

// ------------------------------------------------------------------------------------------------------------------------------
// Sources: new sheet, template, project furniture, parcel, rooms
// ------------------------------------------------------------------------------------------------------------------------------

/**
 * A new sheet of a type with its default title.
 * @param {BauteilArt} art
 * @param {{id?: string, variante?: string}} [opt] id (default: time based), stove variant
 * @returns {Blatt}
 */
export function neuesBlatt(art, opt = {}) {
  const id = opt.id || `bt-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
  const titel = art === "carport" ? "Carport doppelt" : art === "schrank" ? "Einbauschrank" : art === "ofen" ? (opt.variante === "kaminofen" ? "Kaminofen" : "Kachelofen") : "Zaun mit Tor";
  return { id, art, titel, parameter: art === "ofen" && opt.variante ? { variante: opt.variante } : {}, saetze: {}, lv_id: null, notiz: "" };
}

/**
 * Links one sheet of the layer to an LV position and leaves everything else as it is NOW — for a write after waiting for the server,
 * when title, dimensions or the sheet list may have changed (finding A-11).
 * @template {{blaetter?: any[]}|null|undefined} T
 * @param {T} layer bauteilblatt_layer @param {string} blattId @param {string} lvId @returns {T} the same object when the sheet is gone
 */
export function mitLvPosition(layer, blattId, lvId) {
  const liste = Array.isArray(layer?.blaetter) ? layer.blaetter : [];
  if (!liste.some((b) => b?.id === blattId)) return layer;
  return /** @type {T} */ ({ ...layer, blaetter: liste.map((b) => (b?.id === blattId ? { ...b, lv_id: lvId } : b)) });
}

/**
 * A sheet copied as variant B of an A/B comparison: own id and title, no partner, and NOT linked to the LV position of the original —
 * a linked position fixes quantity and price of the main item, so the difference would stay 0 € whatever size B gets (finding A-6).
 * A template price stays; it drops out by itself once the dimensions change (gueltigerFestpreis).
 * @param {Blatt} blatt original sheet @param {{id: string, titel: string}} neu @returns {Blatt} deep copy
 */
export function variantenKopie(blatt, { id, titel }) {
  return { ...structuredClone(blatt), id, titel, vergleich_mit: null, lv_id: null };
}

/**
 * A sheet from an object template of the library (objektVorlagen.js): its dimensions, and for an office template its price (the base
 * templates keep the unit rates, which are calibrated to their guide prices and follow every change of the dimensions).
 * @param {{schluessel: string, art: string, titel: string, parameter: Record<string, any>, herkunft?: string, lv?: {kurztext?: string, einheit?: string, din276?: string, ep_netto?: number}}} v
 * @param {{id?: string}} [opt]
 * @returns {Blatt}
 */
export function blattAusVorlage(v, opt = {}) {
  const art = /** @type {BauteilArt} */ (v.art);
  const b = neuesBlatt(art, { id: opt.id, variante: /^(kaminofen|kachelofen)(-|$)/.exec(v.schluessel)?.[1] }); // a derived template keeps the key of its origin as prefix
  const pv = v.parameter || {};
  /** @type {Record<string, any>} */
  const parameter = { ...b.parameter };
  if (art === "zaun") Object.assign(parameter, { laenge: pv.laenge, hoehe: pv.hoehe, feldbreite: pv.feldbreite, tor_breite: pv.torBreite ?? 0 });
  else if (art === "schrank") Object.assign(parameter, { breite: pv.breite, tiefe: pv.tiefe, hoehe: pv.hoehe, offen: !!pv.offen, boeden: pv.boeden, faecher: Math.max(1, Math.round(Number(pv.breite) / 0.6)) });
  else if (art === "ofen") Object.assign(parameter, { breite: pv.breite, tiefe: pv.tiefe, hoehe: pv.hoehe, rohr: pv.rohr });
  else Object.assign(parameter, { stellplaetze: pv.stellplaetze, breite: pv.breite, tiefe: pv.tiefe, hoehe: pv.hoehe });
  for (const k of Object.keys(parameter)) if (parameter[k] === undefined) delete parameter[k];
  const blatt = { ...b, titel: v.titel, parameter, quelle: `vorlage:${v.schluessel}` };
  const ep = v.lv?.ep_netto;
  if (v.herkunft !== "buero" || typeof ep !== "number" || !Number.isFinite(ep)) return blatt;
  const p = wirksameParameter(blatt);
  const { laenge: _laenge, ...masse } = Object.fromEntries(Object.keys(parameter).map((k) => [k, p[k]])); // a price per metre holds for any length
  return { ...blatt, festpreis: { text: v.lv?.kurztext || v.titel, einheit: v.lv?.einheit || "St", ep, din276: v.lv?.din276 || "", masse, alles: art === "zaun" } };
}

/** Cost group and trade of an object in the LV; groups as in the base stock (objektVorlagen.js). */
const LV_ART = Object.freeze({ carport: { din276: "541", trade: "Zimmerarbeiten" }, schrank: { din276: "371", trade: "Tischlerarbeiten" }, ofen: { din276: "421", trade: "Ofenbau" }, zaun: { din276: "531", trade: "Metallbauarbeiten" } });

/**
 * The main item of a sheet as LV position (extras such as chimney or safety package stay on the sheet). Number: the next free one of
 * section 90, the section of the objects taken over from sheets. Link the sheet to the created record afterwards (`lv_id`).
 * `nebenposten_enthalten` = the unit price includes the extras of the sheet (fence template with its gate); preis() reads it.
 * @param {Blatt} blatt
 * @param {any[]} [positionen] LVPosition records of the project
 * @returns {Record<string, any>} record without id and project_id
 */
export function lvPositionAusBlatt(blatt, positionen = []) {
  const haupt = preis({ ...blatt, lv_id: null }).posten.filter((x) => x.haupt);
  const fest = gueltigerFestpreis(blatt);
  const eine = haupt.length === 1 ? haupt[0] : null;
  const nr = Math.max(0, ...(Array.isArray(positionen) ? positionen : []).map((x) => Number(/^90\.(\d+)$/.exec(String(x?.oz ?? ""))?.[1]) || 0)) + 1;
  const titel = fest?.text || blatt.titel;
  const mitNeben = !!fest?.alles && preis({ ...blatt, lv_id: null, festpreis: null }).posten.some((x) => !x.haupt);
  return {
    oz: `90.${String(nr).padStart(2, "0")}`, trade: LV_ART[blatt.art].trade, title: titel, short_text: titel, long_text: beschreibung(blatt).join("\n"),
    unit: eine ? eine.einheit : "psch", quantity: eine ? eine.menge : 1, unit_price: eine ? eine.ep : Math.round(haupt.reduce((a, x) => a + x.netto, 0) * 100) / 100,
    din276: fest?.din276 || LV_ART[blatt.art].din276, ust_satz: UST_SATZ, mengen_modus: "handeingabe", handeingabe_grund: `Bauteilzeichnung „${blatt.titel}“`,
    preis_herkunft: fest || Object.keys(blatt.saetze || {}).length ? "buero" : "annahme", quelle: "bauteil",
    nebenposten_enthalten: mitNeben,
  };
}

/** Furniture types that are cupboards or shelves (built-in ids, or a name that says so). @param {{id?: string, name?: string}} t */
const istSchrank = (t) => /schrank|regal|garderobe|kammer/i.test(`${t?.id || ""} ${t?.name || ""}`) && !/kühl|kuehl/i.test(`${t?.id || ""} ${t?.name || ""}`);

/**
 * The cupboards and shelves of the project furniture: every type used in `moeblierung` (and every own type in `moebel_eigene`) whose id
 * or name says cupboard / shelf. A placed piece may carry its own width / depth (moebelMass.js masseMit, 22b20050) — pieces are grouped
 * by type AND effective size, so a 1,15 × 0,30 shelf of the type "regal" is its own entry. The height is not in the furniture model and
 * defaults to 2,40 m (wardrobe) or 2,20 m (shelf) [ASSUMED].
 * @param {Record<string, Array<{typ: string, b?: unknown, t?: unknown}>>|null|undefined} moeblierung complexData.moeblierung
 * @param {Array<{id: string, name?: string, b?: number, t?: number}>} typen every known type (catalogue + own, alleKatalogTypen)
 * @param {Array<{id: string}>} [eigene] complexData.moebel_eigene (listed even when not placed, at the type size)
 * @returns {Array<{typ: string, name: string, b: number, t: number, anzahl: number, eigen: boolean, eigenesMass: boolean}>} sizes in metres
 */
export function schraenkeAusMoebel(moeblierung, typen, eigene = []) {
  const nachId = new Map((typen || []).map((t) => [t.id, t]));
  const eigenIds = new Set((eigene || []).map((e) => e?.id));
  /** @type {Map<string, {typ: string, name: string, b: number, t: number, anzahl: number, eigen: boolean, eigenesMass: boolean}>} */
  const gruppen = new Map();
  /** @param {string} id @param {{b?: unknown, t?: unknown}|null} item @param {number} n */
  const zaehlen = (id, item, n) => {
    const t = nachId.get(id);
    if (!t || !istSchrank(t)) return;
    const m = masseMit(item, /** @type {{b: number, t: number}} */ (t));
    if (!m || !(m.b > 0) || !(m.t > 0)) return;
    const key = `${id}|${m.b}|${m.t}`;
    const g = gruppen.get(key) || { typ: id, name: String(t.name || id), b: m.b, t: m.t, anzahl: 0, eigen: eigenIds.has(id), eigenesMass: m.eigen };
    g.anzahl += n;
    gruppen.set(key, g);
  };
  for (const liste of Object.values(moeblierung || {})) for (const it of Array.isArray(liste) ? liste : []) if (it?.typ) zaehlen(it.typ, it, 1);
  for (const id of eigenIds) if (![...gruppen.values()].some((g) => g.typ === id)) zaehlen(id, null, 0);
  return [...gruppen.values()].sort((a, b) => Number(b.eigen) - Number(a.eigen) || a.name.localeCompare(b.name, "de") || a.b - b.b);
}

/**
 * A cupboard sheet from a furniture type of the project (schraenkeAusMoebel entry).
 * @param {{typ: string, name: string, b: number, t: number}} m
 * @param {{id?: string}} [opt]
 * @returns {Blatt}
 */
export function schrankAusMoebel(m, opt = {}) {
  const offen = /regal/i.test(`${m.typ} ${m.name}`);
  const b = neuesBlatt("schrank", opt);
  return { ...b, titel: m.name, parameter: { breite: r2(m.b), tiefe: r2(m.t), hoehe: offen ? 2.2 : 2.4, offen, faecher: Math.max(1, Math.round(m.b / 0.55)) }, quelle: `moebel:${m.typ}` };
}

/**
 * Edges of the drawn parcel as boundaries: length and the compass side of the outer normal ("Nordgrenze" …). The canvas has north up
 * (y down = south), the parcel stores pixels and metres per pixel.
 * @param {{points?: Array<{x: number, y: number}|[number, number]>, m_per_px?: number}|null|undefined} parcel complexData.site_parcel
 * @returns {Array<{nr: number, name: string, laenge: number}>} lengths in metres, rounded to cm
 */
export function grenzenAusParzelle(parcel) {
  const pts = (parcel?.points || []).map((q) => (Array.isArray(q) ? { x: Number(q[0]), y: Number(q[1]) } : { x: Number(q?.x), y: Number(q?.y) }))
    .filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y));
  if (pts.length < 3) return [];
  const mpp = Number(parcel?.m_per_px) > 0 ? Number(parcel?.m_per_px) : 1;
  let flaeche = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; flaeche += a.x * b.y - b.x * a.y; }
  const SEITEN = ["Ostgrenze", "Südostgrenze", "Südgrenze", "Südwestgrenze", "Westgrenze", "Nordwestgrenze", "Nordgrenze", "Nordostgrenze"];
  /** @type {Map<string, number>} */
  const gezaehlt = new Map();
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    // outer normal in screen coordinates (y down): for a ring with positive shoelace sum (clockwise on screen) it is (dy, −dx)
    const [nx, ny] = flaeche > 0 ? [dy, -dx] : [-dy, dx];
    const winkel = Math.atan2(ny, nx);   // 0 = east, +π/2 = south (y down)
    const sektor = ((Math.round(winkel / (Math.PI / 4)) % 8) + 8) % 8;
    const basis = SEITEN[sektor];
    const n = (gezaehlt.get(basis) || 0) + 1;
    gezaehlt.set(basis, n);
    return { nr: i + 1, name: n > 1 ? `${basis} ${n}` : basis, laenge: r2(Math.hypot(dx, dy) * mpp) };
  });
}

/**
 * Bathroom / WC rooms of the project (rooms whose name says so) — the hint that extract fans are likely. Windowless bathrooms always
 * have one (DIN 18017-3); bathrooms with windows often too. [ASSUMED] name match only; the architect ticks the box. German compounds
 * end in the room word (Kinderbad, Elternbad, Gästedusche), so "bad" counts at the end of a word and at its start (Badbereich,
 * Badvorraum), not inside one (Schwimmbadtechnik) and not in Badminton; "WCs" counts like "WC".
 * @param {Array<{name?: string}>|null|undefined} raeume zones of the building programme
 * @returns {number} count of bath / WC / shower rooms
 */
export function badluefterAusRaeumen(raeume) {
  return (Array.isArray(raeume) ? raeume : []).filter((r) => /bad(?![a-zäöüß])|(^|[^a-zäöüß])bad(?!minton)|bade?(zimmer|raum)|dusch|toilette|wcs?(?![a-zäöüß])/i.test(String(r?.name || ""))).length;
}
