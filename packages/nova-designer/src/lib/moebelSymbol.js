// moebelSymbol.js — plan symbol of a furniture type as drawing primitives (plan 115-11, D-115-22/-46).
//
// ONE pure function for every place that draws furniture in plan: the catalogue tile (MoebelSymbolBild.jsx →
// KatalogPanel), the furnishing plan (MoebelSchicht.jsx) and, later, the PDF/DXF plan (symbolLinien() gives plain
// polylines in metres, no SVG needed). Ported from the unfinished branch wf/w115-11-moebel (15.11.) onto main.
//
// Drafting convention (115-CONTEXT D-115-22/-24/-25, skill bit-zeichnung ZEICH-08): fine lines, no filled
// coloured boxes; the object outline is the stronger line ("kontur"), everything inside is "fein"; sanitary
// objects are drawn in blue. Appliances carry their usual abbreviation (WM, TR, KS).
//
// Frame of a symbol ("object frame"), all values in METRES:
//   origin = centre of the footprint b × t, x to the right (−b/2 … +b/2), y towards the FRONT / user side
//   (−t/2 = back, at the wall; +t/2 = front) — the same frame as the item at rot 0 in moebel.js (front = +y,
//   a bed's head end = back). rahmenDrehen() turns a frame point by the item rotation (0/90/180/270°,
//   clockwise in the plan, y pointing down the sheet).
//
// In:  a catalogue type ({id, b, t, kategorie}) or its id. Out: {b, t, farbe, generisch, primitive}.
// No React, no DOM, no three.js — node-testable (tests/unit/moebelKatalog-11511.test.js).

import { REGEL_FARBEN } from "@core/lib/plan/ansichtszustand.js";
import { moebelById } from "@designer/lib/moebel";

/**
 * Colour keys of furniture lines → print hex. No new colours: both are the plan values that already exist
 * (ansichtszustand.js REGEL_FARBEN = print hex of the app tokens): furniture = the plan's dark grey
 * ("vordergrund"), sanitary = the blue of the token `--hinweis` (D-115-22 "Sanitärobjekte in Blau, fein").
 * On screen with a themed background the renderer may map the keys to tokens instead (MoebelSymbol.jsx).
 * @type {Readonly<{moebel: string, sanitaer: string}>}
 */
export const MOEBEL_STRICHFARBE = Object.freeze({ moebel: REGEL_FARBEN.vordergrund, sanitaer: REGEL_FARBEN.hinweis });

/**
 * One drawing primitive in the object frame (metres). `strich`: "kontur" = object outline (stronger line),
 * "fein" = inner detail (fine line), "gestrichelt" = fine dashed (edge without an upstand).
 * - linie:     x1, y1, x2, y2
 * - rechteck:  x, y = corner with the smallest x and y; b (along x), t (along y); r = corner radius
 * - kreis:     x, y = centre; r
 * - ellipse:   x, y = centre; rx, ry
 * - bogen:     x, y = centre; r; von, bis in DEGREES (0° = +x, growing towards +y / the front)
 * - linienzug: punkte [[x, y], …]; zu = closed
 * - text:      x, y = centre; text; h = letter height in metres (always upright on the sheet)
 * @typedef {{art: "linie"|"rechteck"|"kreis"|"ellipse"|"bogen"|"linienzug"|"text", strich: "kontur"|"fein"|"gestrichelt",
 *   x?: number, y?: number, x1?: number, y1?: number, x2?: number, y2?: number, b?: number, t?: number, r?: number,
 *   rx?: number, ry?: number, von?: number, bis?: number, punkte?: Array<[number, number]>, zu?: boolean,
 *   text?: string, h?: number}} MoebelPrimitiv
 */

/**
 * Symbol of one type.
 * @typedef {object} MoebelSymbol
 * @property {number} b footprint width in m (along x)
 * @property {number} t footprint depth in m (along y)
 * @property {"moebel"|"sanitaer"} farbe colour key (MOEBEL_STRICHFARBE)
 * @property {boolean} generisch true = no own symbol (custom type, door, unknown): plain outline only
 * @property {MoebelPrimitiv[]} primitive primitives in the object frame, metres
 */

// ---- primitive builders (all metres, object frame) ------------------------------------------------------

/** @returns {MoebelPrimitiv} */
const L = (/** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ x2, /** @type {number} */ y2, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => ({ art: "linie", x1, y1, x2, y2, strich });
/** Rectangle by corner. @returns {MoebelPrimitiv} */
const RE = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ b, /** @type {number} */ t, r = 0, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => ({ art: "rechteck", x, y, b, t, r, strich });
/** Rectangle by centre. @returns {MoebelPrimitiv} */
const RM = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ b, /** @type {number} */ t, r = 0, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => RE(cx - b / 2, cy - t / 2, b, t, r, strich);
/** Footprint outline. @returns {MoebelPrimitiv} */
const UMRISS = (/** @type {number} */ B, /** @type {number} */ T, r = 0, /** @type {MoebelPrimitiv["strich"]} */ strich = "kontur") => RM(0, 0, B, T, r, strich);
/** @returns {MoebelPrimitiv} */
const K = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => ({ art: "kreis", x, y, r, strich });
/** @returns {MoebelPrimitiv} */
const E = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => ({ art: "ellipse", x, y, rx, ry, strich });
/** @returns {MoebelPrimitiv} */
const BOGEN = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, /** @type {number} */ von, /** @type {number} */ bis, /** @type {MoebelPrimitiv["strich"]} */ strich = "fein") => ({ art: "bogen", x, y, r, von, bis, strich });
/** @returns {MoebelPrimitiv} */
const TEXT = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ text, /** @type {number} */ h) => ({ art: "text", x, y, text, h, strich: "fein" });

// ---- forms ---------------------------------------------------------------------------------------------
// Every form takes the footprint B × T in metres and returns primitives inside it. Detail sizes are
// [ASSUMED] drawing sizes of the usual 1:50 / 1:100 symbols (pillow 0,42 m deep, sofa back 0,22 m …).

/** Bed: outline, pillow(s) at the head end (back), blanket edge with a folded corner. */
function bett(/** @type {number} */ B, /** @type {number} */ T, /** @type {number} */ kissen) {
  const hx = B / 2, hy = T / 2;
  const rand = 0.08, luecke = 0.06, tiefe = 0.42;
  const breite = (B - 2 * rand - (kissen - 1) * luecke) / kissen;
  const p = [UMRISS(B, T, 0.02)];
  for (let i = 0; i < kissen; i++) p.push(RE(-hx + rand + i * (breite + luecke), -hy + rand, breite, tiefe, 0.06));
  const decke = -hy + rand + tiefe + 0.12; // blanket edge below the pillows
  const ecke = Math.min(0.4, B * 0.3);
  p.push(L(-hx, decke, hx, decke), L(hx - ecke, decke, hx, decke + ecke));
  return p;
}

/** Sofa / armchair: outline, back rest along the back, arm rests at both sides, seat cushions. */
function sofa(/** @type {number} */ B, /** @type {number} */ T, /** @type {number} */ sitze, arm = 0.18, ruecken = 0.22) {
  const hx = B / 2, hy = T / 2;
  const p = [UMRISS(B, T, 0.06)];
  const yr = -hy + ruecken;
  p.push(L(-hx + arm, yr, hx - arm, yr), L(-hx + arm, yr, -hx + arm, hy), L(hx - arm, yr, hx - arm, hy));
  for (let i = 1; i < sitze; i++) {
    const x = -hx + arm + (i * (B - 2 * arm)) / sitze;
    p.push(L(x, yr, x, hy));
  }
  return p;
}

/** One chair at (cx, cy): seat with rounded corners and the back-rest line; `seite` −1 = back at −y, +1 = back at +y. */
function stuhlTeil(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ b, /** @type {number} */ t, /** @type {number} */ seite) {
  const yl = cy + seite * (t / 2 - 0.07);
  return [RM(cx, cy, b, t, 0.05, "kontur"), L(cx - b / 2 + 0.04, yl, cx + b / 2 - 0.04, yl)];
}

/** Dining group: table in the middle, `personen`/2 chairs along each long side (inside the footprint). */
function essgruppe(/** @type {number} */ B, /** @type {number} */ T, /** @type {number} */ personen) {
  const hx = B / 2, hy = T / 2;
  const stuhl = 0.42, zone = 0.45; // chair 0,42 × 0,42 in a 0,45 m strip per long side [ASSUMED]
  const p = [RM(0, 0, B, T - 2 * zone, 0.02, "kontur")];
  const jeSeite = Math.max(1, Math.round(personen / 2));
  for (let k = 0; k < jeSeite; k++) {
    const x = -hx + ((k + 0.5) * B) / jeSeite;
    p.push(...stuhlTeil(x, -hy + stuhl / 2, stuhl, stuhl, -1), ...stuhlTeil(x, hy - stuhl / 2, stuhl, stuhl, 1));
  }
  return p;
}

/** Wardrobe / coat rack: outline, clothes rail along the middle, slanted hangers. */
function schrank(/** @type {number} */ B, /** @type {number} */ T) {
  const hx = B / 2, hy = T / 2;
  const p = [UMRISS(B, T), L(-hx + 0.04, 0, hx - 0.04, 0)];
  const n = Math.max(2, Math.round(B / 0.25) - 1);
  const halb = Math.max(0.08, hy - 0.1);
  for (let i = 0; i < n; i++) {
    const x = -hx + ((i + 0.5) * B) / n;
    p.push(L(x - 0.03, -halb, x + 0.03, halb));
  }
  return p;
}

/** Shelf: outline and upright divisions about every 0,40 m. */
function regal(/** @type {number} */ B, /** @type {number} */ T) {
  const hx = B / 2, hy = T / 2;
  const p = [UMRISS(B, T)];
  const n = Math.max(2, Math.round(B / 0.4));
  for (let i = 1; i < n; i++) p.push(L(-hx + (i * B) / n, -hy, -hx + (i * B) / n, hy));
  return p;
}

/** Desk: outline, screen at the back, keyboard in front of it. */
function schreibtisch(/** @type {number} */ B, /** @type {number} */ T) {
  const hy = T / 2;
  return [UMRISS(B, T, 0.02), RM(0, -hy + 0.14, Math.min(0.55, B * 0.4), 0.04), RM(0, -hy + 0.36, 0.4, 0.13, 0.01)];
}

/** Sink bowl with drain and tap at (cx, 0); optional drainer grooves from x = von to x = bis. */
function spuelbecken(/** @type {number} */ cx, /** @type {number|null} */ von = null, /** @type {number|null} */ bis = null) {
  const p = [RM(cx, 0.02, 0.4, 0.36, 0.06), K(cx, 0.02, 0.025), K(cx, -0.22, 0.025), L(cx, -0.195, cx, -0.1)];
  if (von != null && bis != null && bis - von > 0.1) for (let i = 0; i < 4; i++) p.push(L(von, -0.1 + i * 0.08, bis, -0.1 + i * 0.08));
  return p;
}

/** Hob at (cx, cy): plate with four rings (two large, two small). */
function kochfeld(/** @type {number} */ cx, /** @type {number} */ cy, b = 0.56, t = 0.48) {
  return [
    RM(cx, cy, b, t, 0.02),
    K(cx - b / 4, cy - t / 4, 0.065), K(cx + b / 4, cy - t / 4, 0.085),
    K(cx - b / 4, cy + t / 4, 0.085), K(cx + b / 4, cy + t / 4, 0.065),
  ];
}

/** Tall unit: cell from x0 to x1 over the full depth with both diagonals (drafting sign of a full-height cabinet). */
function hochschrankZelle(/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ T) {
  const hy = T / 2;
  return [L(x0, -hy, x1, hy), L(x0, hy, x1, -hy)];
}

/** Kitchen row: outline, worktop front edge, sink with drainer at the left, hob, from 2,90 m a tall unit at the right end. */
function kuechenzeile(/** @type {number} */ B, /** @type {number} */ T) {
  const hx = B / 2, hy = T / 2;
  const hoch = B >= 2.9; // [ASSUMED] a row of 3,00 m ends in a 0,60 m tall unit (fridge)
  const p = [UMRISS(B, T), L(-hx, hy - 0.03, hoch ? hx - 0.6 : hx, hy - 0.03)];
  p.push(...spuelbecken(-hx + 0.36, -hx + 0.62, -hx + 1.0));
  const kochX = hoch ? hx - 0.93 : B >= 2.3 ? hx - 0.9 : hx - 0.33;
  p.push(...kochfeld(kochX, -0.01));
  if (hoch) p.push(L(hx - 0.6, -hy, hx - 0.6, hy), ...hochschrankZelle(hx - 0.6, hx, T));
  return p;
}

/** Washbasin(s): outline with rounded corners, oval bowl, drain and tap per bowl. */
function waschtisch(/** @type {number} */ B, /** @type {number} */ T, /** @type {number} */ becken) {
  const hx = B / 2, hy = T / 2;
  const p = [UMRISS(B, T, 0.05)];
  for (let i = 0; i < becken; i++) {
    const x = -hx + ((i + 0.5) * B) / becken;
    p.push(E(x, 0.03, Math.min(0.21, B / becken / 2 - 0.07), hy - 0.11), K(x, 0.03, 0.018), K(x, -hy + 0.06, 0.022));
  }
  return p;
}

/** Base unit / worktop run: outline and the worktop front edge. */
function arbeitsflaeche(/** @type {number} */ B, /** @type {number} */ T) {
  return [UMRISS(B, T), L(-B / 2, T / 2 - 0.03, B / 2, T / 2 - 0.03)];
}

/** Bathtub: outline, inner tub with rounded ends, drain at the right end. */
function badewanne(/** @type {number} */ B, /** @type {number} */ T) {
  return [UMRISS(B, T, 0.02), RM(0, 0, B - 0.14, T - 0.14, Math.min(0.22, (T - 0.14) / 2 - 0.02)), K(B / 2 - 0.3, 0, 0.03)];
}

/** Shower tray: outline, both diagonals (drafting sign of the tray) and the drain. */
function duschtasse(/** @type {number} */ B, /** @type {number} */ T) {
  return [UMRISS(B, T), L(-B / 2, -T / 2, B / 2, T / 2), L(-B / 2, T / 2, B / 2, -T / 2), K(0, 0, 0.05, "kontur")];
}

/** Appliance: housing outline, drum circle, abbreviation. */
function geraet(/** @type {number} */ B, /** @type {number} */ T, /** @type {string} */ kuerzel, trommel = true) {
  const p = [UMRISS(B, T, 0.02)];
  if (trommel) p.push(K(0, 0, Math.min(B, T) / 2 - 0.1));
  p.push(TEXT(0, 0, kuerzel, 0.16));
  return p;
}

/**
 * Type id → form. Types that share a form differ by their footprint only. Ids of moebel.js (MOEBEL_KATALOG,
 * WOHN_GRUPPE, WOHN_ERGAENZUNG); a type that is not listed (custom type, door) gets the generic outline.
 * @type {Record<string, (B: number, T: number) => MoebelPrimitiv[]>}
 */
const FORMEN = {
  // bedroom
  einzelbett: (B, T) => bett(B, T, 1),
  einzelbett_100: (B, T) => bett(B, T, 1),
  doppelbett_160: (B, T) => bett(B, T, 2),
  doppelbett: (B, T) => bett(B, T, 2),
  doppelbett_200: (B, T) => bett(B, T, 2),
  nachttisch: (B, T) => [UMRISS(B, T), K(0, 0, Math.min(B, T) * 0.22)],
  schrank_100: schrank, schrank_150: schrank, schrank_200: schrank, schrank_250: schrank, schrank_300: schrank,
  garderobe: schrank,
  // living room
  sofa_2: (B, T) => sofa(B, T, 2),
  sofa_3: (B, T) => sofa(B, T, 3),
  sessel: (B, T) => sofa(B, T, 1, 0.16, 0.2),
  couchtisch: (B, T) => [UMRISS(B, T, 0.03), RM(0, 0, B - 0.12, T - 0.12, 0.02)],
  tv_lowboard: (B, T) => [UMRISS(B, T), RM(0, -T / 2 + 0.12, Math.min(1.1, B - 0.3), 0.05, 0.01)],
  // corner sofa: L of a 0,90 m deep seat along the back and along the left side [ASSUMED depth as sofa_3]
  ecksofa: (B, T) => {
    const hx = B / 2, hy = T / 2, s = Math.min(0.9, T / 2, B / 2);
    return [
      { art: "linienzug", strich: "kontur", zu: true, punkte: [[-hx, -hy], [hx, -hy], [hx, -hy + s], [-hx + s, -hy + s], [-hx + s, hy], [-hx, hy]] },
      L(-hx + 0.22, -hy + 0.22, hx - 0.18, -hy + 0.22), L(-hx + 0.22, -hy + 0.22, -hx + 0.22, hy),
    ];
  },
  // tiled stove: outline, inner fire box, fire door at the front
  kachelofen: (B, T) => [UMRISS(B, T, 0.03), RM(0, -0.05, B - 0.3, T - 0.35, 0.02), L(-0.2, T / 2 - 0.03, 0.2, T / 2 - 0.03)],
  wohnregal: regal, regal,
  aktenschrank: (B, T) => [UMRISS(B, T), L(-B / 2, T / 2, B / 2, -T / 2)],
  // dining and tables
  essgruppe_4: (B, T) => essgruppe(B, T, 4),
  essgruppe_6: (B, T) => essgruppe(B, T, 6),
  esstisch_4: (B, T) => [UMRISS(B, T, 0.02)],
  esstisch_6: (B, T) => [UMRISS(B, T, 0.02)],
  tisch: (B, T) => [UMRISS(B, T, 0.02)],
  besprechungstisch: (B, T) => [UMRISS(B, T, 0.05)],
  // work
  schreibtisch, schreibtisch_kind: schreibtisch,
  doppeltisch: (B, T) => [
    UMRISS(B, T, 0.02), L(-B / 2, 0, B / 2, 0),
    RM(0, -0.14, 0.55, 0.04), RM(0, 0.14, 0.55, 0.04), RM(0, -0.38, 0.4, 0.13, 0.01), RM(0, 0.38, 0.4, 0.13, 0.01),
  ],
  buerostuhl: (B, T) => [RM(0, 0.03, B - 0.08, T - 0.1, 0.1, "kontur"), BOGEN(0, 0.03, Math.min(B, T) / 2 - 0.01, 200, 340, "kontur")],
  stuhl: (B, T) => stuhlTeil(0, 0, B - 0.04, T - 0.04, -1),
  rollcontainer: (B, T) => [UMRISS(B, T), L(-B / 2, T / 2 - 0.04, B / 2, T / 2 - 0.04)],
  // kitchen
  kuechenzeile, kuechenzeile_240: kuechenzeile, kuechenzeile_300: kuechenzeile,
  unterschrank_60: arbeitsflaeche, arbeitsflaeche_90: arbeitsflaeche, arbeitsflaeche_120: arbeitsflaeche,
  spuele_60: (B, T) => [UMRISS(B, T), L(-B / 2, T / 2 - 0.03, B / 2, T / 2 - 0.03), ...spuelbecken(0)],
  spuele_100: (B, T) => [UMRISS(B, T), L(-B / 2, T / 2 - 0.03, B / 2, T / 2 - 0.03), ...spuelbecken(-B / 2 + 0.3, -B / 2 + 0.56, B / 2 - 0.06)],
  kochfeld_60: (B, T) => [UMRISS(B, T), ...kochfeld(0, 0, Math.min(0.5, B - 0.1), Math.min(0.46, T - 0.14))],
  kochfeld_80: (B, T) => [UMRISS(B, T), ...kochfeld(0, 0, Math.min(0.7, B - 0.1), Math.min(0.46, T - 0.14))],
  hochschrank_60: (B, T) => [UMRISS(B, T), ...hochschrankZelle(-B / 2, B / 2, T)],
  kuehlschrank: (B, T) => geraet(B, T, "KS", false),
  kuehlschrank_hoch: (B, T) => [UMRISS(B, T), ...hochschrankZelle(-B / 2, B / 2, T), TEXT(0, 0, "KS", 0.14)],
  kuecheninsel: (B, T) => [UMRISS(B, T), ...kochfeld(-B / 4, 0), ...spuelbecken(B / 4)],
  // bathroom (sanitary colour through the type's category)
  badewanne: badewanne, badewanne_180: badewanne,
  dusche_80: duschtasse, dusche_90: duschtasse, dusche_100: duschtasse,
  // floor-level: no tray edge ⇒ dashed outline, falls as diagonals, channel drain at the back
  dusche_120: (B, T) => [UMRISS(B, T, 0, "gestrichelt"), L(-B / 2, -T / 2, B / 2, T / 2), L(-B / 2, T / 2, B / 2, -T / 2), RM(0, -T / 2 + 0.1, B * 0.6, 0.07, 0.01, "kontur")],
  waschtisch: (B, T) => waschtisch(B, T, 1),
  waschtisch_80: (B, T) => waschtisch(B, T, 1),
  waschtisch_100: (B, T) => waschtisch(B, T, 1),
  doppelwaschtisch: (B, T) => waschtisch(B, T, 2),
  // slop sink: outline and a deep square basin
  ausgussbecken: (B, T) => [UMRISS(B, T, 0.03), RM(0, 0.02, B - 0.1, T - 0.12, 0.04), K(0, 0.02, 0.025)],
  // WC: cistern at the back, bowl as an ellipse, seat opening
  wc_becken: (B, T) => {
    const k = Math.min(0.16, T * 0.3), ry = (T - k) / 2;
    return [RE(-B / 2, -T / 2, B, k, 0.02, "kontur"), E(0, -T / 2 + k + ry, B / 2 - 0.03, ry, "kontur"), E(0, -T / 2 + k + ry + 0.02, B / 2 - 0.1, ry - 0.08)];
  },
  urinal: (B, T) => [RE(-B / 2 + 0.03, -T / 2, B - 0.06, 0.1, 0.02, "kontur"), E(0, -T / 2 + 0.1 + (T - 0.12) / 2, B / 2 - 0.05, (T - 0.12) / 2, "kontur"), K(0, 0.06, 0.03)],
  waschmaschine: (B, T) => geraet(B, T, "WM"),
  trockner: (B, T) => geraet(B, T, "TR"),
  // utility and services: ceiling clothes line dashed (above head height, nothing on the floor), round tanks, heat pump
  waescheleine_decke: (B, T) => [UMRISS(B, T, 0, "gestrichelt"), L(-B / 2, -T / 6, B / 2, -T / 6, "gestrichelt"), L(-B / 2, T / 6, B / 2, T / 6, "gestrichelt")],
  warmwasserspeicher: (B, T) => [K(0, 0, Math.min(B, T) / 2, "kontur"), TEXT(0, 0, "WW", 0.14)],
  pufferspeicher: (B, T) => [K(0, 0, Math.min(B, T) / 2, "kontur"), TEXT(0, 0, "PS", 0.14)],
  waermepumpe_innen: (B, T) => geraet(B, T, "WP", false),
};

/**
 * Plan symbol of a furniture type: primitives in METRES in the object frame (origin = centre of the footprint,
 * +y = front / user side). Sanitary types (kategorie "sanitaer") carry the colour key "sanitaer", all others
 * "moebel". A type without an own form (custom type, door, unknown id with b/t) gets the plain outline and
 * `generisch: true`; the caller may then print the name into it.
 * @param {{id?: string, b: number, t: number, kategorie?: string}|string|null|undefined} typ catalogue type or its id
 * @returns {MoebelSymbol|null} null when the type is unknown or has no positive footprint
 */
export function moebelSymbol(typ) {
  const ty = typeof typ === "string" ? moebelById(typ) : typ;
  if (!ty || !(ty.b > 0) || !(ty.t > 0)) return null;
  const form = ty.id ? FORMEN[ty.id] : null;
  return {
    b: ty.b,
    t: ty.t,
    farbe: ty.kategorie === "sanitaer" ? "sanitaer" : "moebel",
    generisch: !form,
    primitive: form ? form(ty.b, ty.t) : [UMRISS(ty.b, ty.t)],
  };
}

/**
 * Turns a point of the object frame by the item rotation — the ONE rotation convention of symbol and 3D body:
 * clockwise in the plan (y down the sheet), so the front (+y) of rot 0 points to −x at 90°, −y at 180°, +x at
 * 270° (same as bewegungsflaecheRect in moebel.js). Other angles count as 0.
 * @param {number} x frame x in m
 * @param {number} y frame y in m
 * @param {number} [rot] 0 | 90 | 180 | 270 degrees
 * @returns {[number, number]} offset from the item centre in plan/zone coordinates, m
 */
export function rahmenDrehen(x, y, rot) {
  if (rot === 90) return [-y, x];
  if (rot === 180) return [-x, -y];
  if (rot === 270) return [y, -x];
  return [x, y];
}

/**
 * Points of a primitive as a polyline in the object frame — the form every output can draw (PDF, DXF, tests).
 * @param {MoebelPrimitiv} p primitive (metres)
 * @param {number} [segmente=24] segments of a full circle / ellipse
 * @returns {{punkte: Array<[number, number]>, zu: boolean}|null} null for text
 */
export function primitivPunkte(p, segmente = 24) {
  const n = Math.max(8, Math.round(segmente));
  /** @type {Array<[number, number]>} */
  const pts = [];
  switch (p.art) {
    case "linie":
      return { punkte: [[p.x1, p.y1], [p.x2, p.y2]], zu: false };
    case "rechteck": {
      const r = Math.max(0, Math.min(p.r || 0, p.b / 2, p.t / 2));
      if (r === 0) return { punkte: [[p.x, p.y], [p.x + p.b, p.y], [p.x + p.b, p.y + p.t], [p.x, p.y + p.t]], zu: true };
      // four quarter arcs, clockwise on the sheet starting at the top-right corner
      const ecken = [[p.x + p.b - r, p.y + r, -90], [p.x + p.b - r, p.y + p.t - r, 0], [p.x + r, p.y + p.t - r, 90], [p.x + r, p.y + r, 180]];
      const q = Math.max(2, Math.round(n / 4));
      for (const [cx, cy, a0] of ecken) for (let i = 0; i <= q; i++) {
        const a = ((a0 + (90 * i) / q) * Math.PI) / 180;
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      return { punkte: pts, zu: true };
    }
    case "kreis":
    case "ellipse": {
      const rx = p.art === "kreis" ? p.r : p.rx, ry = p.art === "kreis" ? p.r : p.ry;
      for (let i = 0; i < n; i++) pts.push([p.x + rx * Math.cos((2 * Math.PI * i) / n), p.y + ry * Math.sin((2 * Math.PI * i) / n)]);
      return { punkte: pts, zu: true };
    }
    case "bogen": {
      const m = Math.max(2, Math.round((n * Math.abs(p.bis - p.von)) / 360));
      for (let i = 0; i <= m; i++) {
        const a = ((p.von + ((p.bis - p.von) * i) / m) * Math.PI) / 180;
        pts.push([p.x + p.r * Math.cos(a), p.y + p.r * Math.sin(a)]);
      }
      return { punkte: pts, zu: false };
    }
    case "linienzug":
      return { punkte: p.punkte || [], zu: !!p.zu };
    default:
      return null;
  }
}

/**
 * Bounding box of a primitive in the object frame (metres). Text counts with an estimated width of 0,7 × h per
 * letter [ASSUMED sans-serif capitals].
 * @param {MoebelPrimitiv} p
 * @returns {{minX: number, minY: number, maxX: number, maxY: number}}
 */
export function primitivGrenzen(p) {
  if (p.art === "text") {
    const halb = ((p.text || "").length * 0.7 * p.h) / 2;
    return { minX: p.x - halb, maxX: p.x + halb, minY: p.y - p.h / 2, maxY: p.y + p.h / 2 };
  }
  if (p.art === "kreis") return { minX: p.x - p.r, maxX: p.x + p.r, minY: p.y - p.r, maxY: p.y + p.r };
  if (p.art === "ellipse") return { minX: p.x - p.rx, maxX: p.x + p.rx, minY: p.y - p.ry, maxY: p.y + p.ry };
  const pts = primitivPunkte(p, 72)?.punkte || [];
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/**
 * The whole symbol as polylines in PLAN coordinates of a placed item — for outputs without SVG transforms
 * (PDF, DXF): frame points are turned by the item rotation and moved to the item centre. Text primitives come
 * back separately with their centre (always upright).
 * @param {MoebelSymbol} symbol result of moebelSymbol()
 * @param {{x: number, y: number, rot?: number}} [item] placed item (centre in m, zone coordinates); default: frame as is
 * @param {number} [segmente=24] segments of a full circle
 * @returns {{linien: Array<{punkte: Array<[number, number]>, zu: boolean, strich: string, farbe: string}>,
 *   texte: Array<{x: number, y: number, text: string, h: number, farbe: string}>}} metres
 */
export function symbolLinien(symbol, item = { x: 0, y: 0, rot: 0 }, segmente = 24) {
  /** @type {Array<{punkte: Array<[number, number]>, zu: boolean, strich: string, farbe: string}>} */
  const linien = [];
  /** @type {Array<{x: number, y: number, text: string, h: number, farbe: string}>} */
  const texte = [];
  const ort = (/** @type {number} */ fx, /** @type {number} */ fy) => {
    const [dx, dy] = rahmenDrehen(fx, fy, item.rot);
    return /** @type {[number, number]} */ ([item.x + dx, item.y + dy]);
  };
  for (const p of symbol?.primitive || []) {
    if (p.art === "text") {
      const [x, y] = ort(p.x, p.y);
      texte.push({ x, y, text: p.text || "", h: p.h, farbe: symbol.farbe });
      continue;
    }
    const z = primitivPunkte(p, segmente);
    if (z) linien.push({ punkte: z.punkte.map(([fx, fy]) => ort(fx, fy)), zu: z.zu, strich: p.strich, farbe: symbol.farbe });
  }
  return { linien, texte };
}
