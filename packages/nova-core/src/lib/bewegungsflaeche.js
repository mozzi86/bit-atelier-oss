// bewegungsflaeche.js — movement area ("Bewegungsfläche") per furniture / sanitary type and its collision check (W-1118-11, work
// plan 3.2).
//
// Before: every type with a user side got one flat 1,00 m band (ASR A1.2, moebel.js bewegungsflaecheRect), whatever the object. The
// user wish W-1118-11 asks for the values a housing plan is drawn with: WC 0,80 × 0,75, washbasin 0,90 × 0,75, shower / tub
// 0,80–0,90 × 0,75, 1,20 in front of kitchen counters, side distances (WC–wall 0,25, washbasin–WC 0,20 …) — DIN 18022 — and, for
// barrier-free flats, the squares of DIN 18040-2 (1,20 / 1,50 m).
//
// ONE pure module, no imports: the office plan (@designer, MoeblierungsPlan / vektorPlan) and the client portal (W-1118-22, it has no
// furniture catalogue) call the same function. The norm values are keyed by the catalogue type id (moebel.js); the dimensions of a
// piece come WITH the piece (b, t), so this module never needs the catalogue.
//
// Geometry as in moebel.js / bauherrMoeblierung.js: x/y = centre in METRES in the room's plan coordinates (y is the model's z),
// rotation 0 | 90 | 180 | 270 clockwise in quarter turns, b = width along the front, t = depth; at rotation 0 the FRONT faces +y,
// "links" is −x, "hinten" is −y (the back stands at the wall). All areas are axis-parallel rectangles because pieces only turn in
// quarter turns.
//
// Norm sources (every value is a guide value — [ASSUMED] — until the project checks it against the norm text it is bound to):
//   DIN 18022:1989-11 "Küchen, Bad und WC im Wohnungsbau" — WITHDRAWN (2007) without successor, still the usual planning basis for
//     movement areas in front of sanitary objects (≥ 0,75 m deep) and kitchen counters (1,20 m) and for the side distances.
//   DIN 18011:1967 "Stellflächen, Abstände und Bewegungsflächen im Wohnungsbau" — WITHDRAWN, usual basis for living rooms.
//   Lösungskatalog Blatt 07 (75-09) — the values moebel.js WOHN_GRUPPE already uses (beds, cupboards, sofa, dining table).
//   ASR A1.2 — workplaces: 1,00 m in front of the user side (the band the office catalogue always had).
//   DIN 18040-2:2011-09 — barrier-free flats: level "B" (barrier-free usable) 1,20 × 1,20 m, level "R" (wheelchair) 1,50 × 1,50 m in
//     front of objects; beside the WC for "R" 0,90 m wide and 0,70 m deep. Movement areas MAY overlap each other (DIN 18040-2 and
//     DIN 18022 both allow it) — never with a body or a door swing.
//
// Checks only WARN (the caller colours and lists them), never refuse a place: a movement area is a planning recommendation of a
// withdrawn or a not-introduced norm, the planner decides — a hard block would put the software's reading above the architect's.
//
// In:  one piece (id, typ, b, t, x, y, rot), its room outline, the surroundings (walls, door swings, other pieces, level).
// Out: bewegungsflaecheBerechnen() → {flaeche, teile, kollisionen, …}; helpers for the swing of a door and the norm of a type.

/** @typedef {{x: number, y: number}} P plan point in metres (y = model z) */
/** @typedef {{x0: number, y0: number, x1: number, y1: number}} Box axis-parallel rectangle in metres */
/**
 * @typedef {object} Moebel a placed piece as the caller holds it
 * @property {string} id
 * @property {string} typ catalogue type id (moebel.js)
 * @property {number} b width along the front in metres
 * @property {number} t depth in metres
 * @property {number} x centre x in metres
 * @property {number} y centre y in metres (model z)
 * @property {number} [rot] 0 | 90 | 180 | 270 degrees clockwise
 * @property {boolean} [benutzerseite] own types without a norm entry: true ⇒ the ASR A1.2 band of 1,00 m in front
 */
/**
 * @typedef {object} Seite one part of a movement area in the item frame
 * @property {"vorn"|"hinten"|"links"|"rechts"} seite
 * @property {number} tiefe metres away from the body
 * @property {number} [breite] metres along the body side (front/back), centred; default and minimum = the body side
 * @property {number} [laenge] metres along the body side for "links"/"rechts", measured from the back; default = t
 * @property {"haupt"|"fest"} rolle "haupt" grows to the DIN 18040-2 square at level B/R, "fest" stays in every level
 */
/**
 * @typedef {object} Norm movement-area rule of one type
 * @property {string} quelle key of QUELLEN
 * @property {Seite[]} seiten empty = the type needs no own area
 * @property {{wand: number, objekt: number}} [abstand] side distances in metres (DIN 18022): to a wall, to another object
 * @property {boolean} [sanitaer] sanitary object: at level B/R the main area becomes a full square
 * @property {Seite[]} [seitenR] extra parts at level "R" only (beside the WC)
 * @property {boolean} [frei] the body may stand in the movement area of another piece (chair at its table, bedside table)
 * @property {boolean} [ohneBoden] hangs from the ceiling — no body on the floor (clothes line)
 */
/**
 * @typedef {object} Kollision
 * @property {"wand"|"tuer"|"moebel"|"flaeche"} art wand = room outline or a wall, tuer = a door swing, moebel = the body of another
 *   piece, flaeche = this body stands in the movement area of another piece
 * @property {string} id id of the wall / door / other piece; for the room outline the room id or "raum"
 * @property {"flaeche"|"koerper"|"abstand"} grund what collides: the movement area, the body, or the side distance (DIN 18022)
 */

/**
 * @typedef {object} RaumKontext what the room is used for — it picks the norm of the office types (Musterhaus review 15.12.2026, item 8)
 * @property {"wohnen"|"arbeit"} nutzung dwelling ⇒ DIN 18011 / 18022 / Blatt 07 values; workplace ⇒ ASR A1.2 (1,00 m user side)
 * @property {boolean} abstell storage room / walk-in closet: shelves and cupboards keep only a passage in front (ABSTELL_TIEFE_M)
 */

/** Source texts of the norm values (shown in the UI next to a warning). */
export const QUELLEN = Object.freeze({
  din18022: "DIN 18022 (zurückgezogen, übliche Planungsgrundlage)",
  din18011: "DIN 18011 (zurückgezogen, übliche Planungsgrundlage)",
  blatt07: "Lösungskatalog Blatt 07 (Richtwert)",
  asr: "ASR A1.2",
  din18040: "DIN 18040-2",
});

/**
 * Levels of the check. "standard" = DIN 18022 / DIN 18011 / ASR values; "B" barrier-free usable, "R" wheelchair accessible
 * (DIN 18040-2). Square edge in metres the main area grows to.
 */
export const BEWEGUNG_STUFEN = Object.freeze({ standard: 0, B: 1.2, R: 1.5 });

/** Touching is no overlap: areas closer than this (m) count as touching. [ASSUMED 5 mm — half a drawing pen at 1:50] */
const EPS = 0.005;

// ---- norm values per type -----------------------------------------------------------------------------------------------------
// [ASSUMED] every value below; the comment names where it comes from. Keys = moebel.js type ids. A type that is not listed has
// no own area (an own type with benutzerseite true gets the ASR band, see normFuer).
const v = (/** @type {number} */ tiefe, /** @type {number} */ breite) => /** @type {Seite} */ ({ seite: "vorn", tiefe, breite, rolle: "haupt" });
const vorn = (/** @type {number} */ tiefe) => /** @type {Seite} */ ({ seite: "vorn", tiefe, rolle: "haupt" });
// DIN 18022 Bild/Tab. "Bewegungsflächen" (via W-1118-11): ≥ 0,75 m deep; widths WC 0,80, washbasin 0,90, shower 0,80, tub 0,90
const WC = /** @type {Norm} */ ({
  quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.8)],
  // DIN 18022 side distances (W-1118-11): WC side face to a wall 0,25 m, to another object 0,20 m
  abstand: { wand: 0.25, objekt: 0.2 },
  // DIN 18040-2, level R: beside the WC 0,90 m wide and 0,70 m deep (from the back wall), both sides
  seitenR: [{ seite: "links", tiefe: 0.9, laenge: 0.7, rolle: "fest" }, { seite: "rechts", tiefe: 0.9, laenge: 0.7, rolle: "fest" }],
});
// washbasin: side face to a wall 0,20 m, to another object 0,20 m (DIN 18022)
const WT = /** @type {Norm} */ ({ quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.9)], abstand: { wand: 0.2, objekt: 0.2 } });
const DUSCHE = /** @type {Norm} */ ({ quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.8)] });
const WANNE = /** @type {Norm} */ ({ quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.9)] });
// DIN 18022: 1,20 m in front of kitchen counters and appliances
const KUECHE = /** @type {Norm} */ ({ quelle: "din18022", seiten: [vorn(1.2)] });
// DIN 18022: 0,90 m in front of washing machine / dryer (loading door) — width 0,90 [ASSUMED: a person kneeling in front]
const WM = /** @type {Norm} */ ({ quelle: "din18022", seiten: [v(0.9, 0.9)] });
// Blatt 07 / DIN 18011: 0,90 in front of cupboards (doors swing), 0,80 in front of seats
const SCHRANK = /** @type {Norm} */ ({ quelle: "blatt07", seiten: [vorn(0.9)] });
const SITZ = /** @type {Norm} */ ({ quelle: "blatt07", seiten: [vorn(0.8)] });
// ASR A1.2: 1,00 m user area in front of workplaces / office cupboards (the band of moebel.js BEWEGUNG_TIEFE)
const BUERO = /** @type {Norm} */ ({ quelle: "asr", seiten: [vorn(1.0)] });
// building services: 0,80 m maintenance access in front [ASSUMED; the product sheet gives the real value]
const TECHNIK = /** @type {Norm} */ ({ quelle: "din18022", seiten: [vorn(0.8)] });
// pieces without an own area that may stand in another one's area (chair at its table, low pieces)
const FREI = /** @type {Norm} */ ({ quelle: "din18011", seiten: [], frei: true });
// Blatt 07: 0,80 m all round a dining table (chairs + passage); front grows at B/R, the other sides stay
const ESSTISCH = /** @type {Norm} */ ({
  quelle: "blatt07", frei: true,
  seiten: [vorn(0.8), { seite: "hinten", tiefe: 0.8, rolle: "fest" }, { seite: "links", tiefe: 0.8, rolle: "fest" }, { seite: "rechts", tiefe: 0.8, rolle: "fest" }],
});
// dining group WITH chairs (the chairs are in the footprint): 0,60 m passage behind the chairs front and back [ASSUMED DIN 18011 order]
const ESSGRUPPE = /** @type {Norm} */ ({ quelle: "din18011", seiten: [vorn(0.6), { seite: "hinten", tiefe: 0.6, rolle: "fest" }] });
// beds: Blatt 07 one long side 0,90 for a single bed; double beds both long sides 0,70 [ASSUMED DIN 18011 order 0,60–0,75]
const EINZELBETT = /** @type {Norm} */ ({ quelle: "blatt07", seiten: [{ seite: "links", tiefe: 0.9, rolle: "haupt" }] });
const DOPPELBETT = /** @type {Norm} */ ({ quelle: "din18011", seiten: [{ seite: "links", tiefe: 0.7, rolle: "haupt" }, { seite: "rechts", tiefe: 0.7, rolle: "fest" }] });

/** @type {Readonly<Record<string, Norm>>} type id → norm */
export const BEWEGUNG_NORM = Object.freeze({
  // sanitary
  wc_becken: WC,
  waschtisch: WT, waschtisch_80: WT, waschtisch_100: WT, doppelwaschtisch: WT,
  dusche_80: DUSCHE, dusche_90: DUSCHE, dusche_100: DUSCHE, dusche_120: DUSCHE,
  badewanne: WANNE, badewanne_180: WANNE,
  urinal: /** @type {Norm} */ ({ quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.6)] }), // width 0,60 [ASSUMED]
  ausgussbecken: /** @type {Norm} */ ({ quelle: "din18022", sanitaer: true, seiten: [v(0.75, 0.6)] }), // as urinal [ASSUMED]
  // kitchen
  kuechenzeile: KUECHE, kuechenzeile_240: KUECHE, kuechenzeile_300: KUECHE, unterschrank_60: KUECHE,
  arbeitsflaeche_90: KUECHE, arbeitsflaeche_120: KUECHE, spuele_60: KUECHE, spuele_100: KUECHE,
  kochfeld_60: KUECHE, kochfeld_80: KUECHE, hochschrank_60: KUECHE, kuehlschrank: KUECHE, kuehlschrank_hoch: KUECHE,
  // island: working side and the passage behind it [ASSUMED both 1,20]
  kuecheninsel: /** @type {Norm} */ ({ quelle: "din18022", seiten: [vorn(1.2), { seite: "hinten", tiefe: 1.2, rolle: "fest" }] }),
  // utility / services
  waschmaschine: WM, trockner: WM,
  waescheleine_decke: /** @type {Norm} */ ({ quelle: "din18011", seiten: [], frei: true, ohneBoden: true }),
  warmwasserspeicher: TECHNIK, pufferspeicher: TECHNIK, waermepumpe_innen: TECHNIK,
  // living
  sofa_2: SITZ, sofa_3: SITZ, ecksofa: SITZ, sessel: SITZ,
  couchtisch: FREI, nachttisch: FREI, tv_lowboard: /** @type {Norm} */ ({ quelle: "din18011", seiten: [] }),
  wohnregal: SCHRANK, // open shelf like a cupboard [ASSUMED]
  kachelofen: /** @type {Norm} */ ({ quelle: "din18011", seiten: [vorn(0.8)] }), // stoking door [ASSUMED]; fire distances are not modelled
  esstisch_4: ESSTISCH, esstisch_6: ESSTISCH, essgruppe_4: ESSGRUPPE, essgruppe_6: ESSGRUPPE,
  einzelbett: EINZELBETT, einzelbett_100: EINZELBETT, doppelbett: DOPPELBETT, doppelbett_160: DOPPELBETT, doppelbett_200: DOPPELBETT,
  schrank_100: SCHRANK, schrank_150: SCHRANK, schrank_200: SCHRANK, schrank_250: SCHRANK, schrank_300: SCHRANK,
  schreibtisch_kind: /** @type {Norm} */ ({ quelle: "blatt07", seiten: [vorn(0.9)] }),
  // office (ASR A1.2) — the band the office catalogue always had
  schreibtisch: BUERO, doppeltisch: BUERO, besprechungstisch: BUERO, aktenschrank: BUERO, regal: BUERO,
  buerostuhl: FREI, stuhl: FREI, rollcontainer: FREI,
  tisch: /** @type {Norm} */ ({ quelle: "din18011", seiten: [] }), garderobe: /** @type {Norm} */ ({ quelle: "din18011", seiten: [] }),
});

// ---- room context (Musterhaus review 15.12.2026, item 8) ---------------------------------------------------------------------------
// ASR A1.2 is the workplace rule. In a dwelling the office types (desk, shelf, filing cabinet, own types with a user side) take the
// dwelling values instead: Blatt 07 / DIN 18011 0,90 m in front of cupboards and desks, a meeting table like a dining table.
const WOHN_STATT_ASR = /** @type {Readonly<Record<string, Norm>>} */ (Object.freeze({
  besprechungstisch: ESSTISCH,
}));
const WOHN_ASR_ERSATZ = /** @type {Norm} */ ({ quelle: "blatt07", seiten: [vorn(0.9)] });
/** Passage in front of shelves and cupboards in a storage room / walk-in closet. [ASSUMED DIN 18011 order: 0,60 m clear passage] */
export const ABSTELL_TIEFE_M = 0.6;
const ABSTELL = /** @type {Norm} */ ({ quelle: "din18011", seiten: [vorn(ABSTELL_TIEFE_M)] });
// shelves and cupboards (the types that line a storage room); own types count when they have a user side
const ABLAGE = new Set(["regal", "aktenschrank", "wohnregal", "schrank_100", "schrank_150", "schrank_200", "schrank_250", "schrank_300"]);

/** Room names of a workplace. [ASSUMED] the office group of moebel.js raumGruppeFuerName plus practice / workshop / lab names */
const ARBEIT_RE = /büro|buero|besprech|konferenz|empfang|sekretariat|archiv|praxis|werkstatt|labor/;
/** Room names of a dwelling — they stay a dwelling in a project of workplaces too (caretaker's flat, flats over a shop). [ASSUMED]
 *  "Eltern…" counts except the parents' rooms of a school or day nursery (Elternsprechzimmer, Elterncafé); "Kinder" only alone (Kindergarten). */
const WOHN_RE = /wohn|schlaf|kinder(zimmer|bad)|^kind(er)?(\s*\d+)?$|^(?:bad[\s-]+)?eltern(?:[\s-]*bad)?(?:\s*\d+)?$|gästezimmer|gaestezimmer|hotelzimmer|apartment|appartement/;
/** Room names of a storage room or walk-in closet. [ASSUMED] */
const ABSTELL_RE = /abstell|vorrat|speis|ankleide|begehbar|schrankraum|lager|kellerraum|^keller(\s*\d.*)?$/;

/**
 * The context of a room: its usage (explicit field `nutzung` "wohnen" / "arbeit" wins, else from the name: office names ⇒ work,
 * dwelling names ⇒ dwelling, everything else ⇒ `vorgabe`, by default dwelling — the plan of 15.12.2026 leads dwellings with DIN 18011 / 18022) and whether it is a storage room.
 * @param {{name?: string, nutzung?: string, abstell?: boolean}|null|undefined} raum
 * @param {"wohnen"|"arbeit"} [vorgabe] usage of a room whose name says nothing: the building type of the project
 *   (bauaufgaben.raumNutzungFuerProjekt); every reader of one project passes the same one, else tab and sheet differ
 * @returns {RaumKontext}
 */
export function raumKontext(raum, vorgabe = "wohnen") {
  const name = String(raum?.name || "").trim().toLowerCase();
  const n = String(raum?.nutzung || "").toLowerCase();
  const nutzung = n === "wohnen" || n === "arbeit" ? n : n === "arbeitsstaette" || n === "arbeitsstätte" ? "arbeit" : ARBEIT_RE.test(name) ? "arbeit" : WOHN_RE.test(name) ? "wohnen" : vorgabe;
  return { nutzung, abstell: typeof raum?.abstell === "boolean" ? raum.abstell : ABSTELL_RE.test(name) };
}

/**
 * The movement-area rule of a piece: the norm entry of its type; an own type without an entry gets the ASR A1.2 band of 1,00 m when
 * it has a user side, else none. With a room context: in a dwelling the ASR types take the dwelling values, in a storage room
 * shelves and cupboards keep only the passage of ABSTELL_TIEFE_M.
 * @param {{typ?: string, benutzerseite?: boolean}|null|undefined} moebel
 * @param {RaumKontext|null} [kontext] null = as before (catalogue value, ASR for office types)
 * @returns {Norm|null} null when the piece needs no area and has no rule
 */
export function normFuer(moebel, kontext = null) {
  const typ = String(moebel?.typ || "");
  const eigen = BEWEGUNG_NORM[typ];
  const n = eigen || (moebel?.benutzerseite ? /** @type {Norm} */ ({ quelle: "asr", seiten: [vorn(1.0)] }) : null);
  if (!n || !kontext) return n;
  if (kontext.abstell && (ABLAGE.has(typ) || (!eigen && moebel?.benutzerseite))) return ABSTELL;
  if (kontext.nutzung === "wohnen" && n.quelle === "asr") return WOHN_STATT_ASR[typ] || WOHN_ASR_ERSATZ;
  return n;
}

// ---- geometry -----------------------------------------------------------------------------------------------------------------

/** Quarter turn of a rotation value (anything else → 0). @param {unknown} rot @returns {0|90|180|270} */
function viertel(rot) {
  const n = ((Math.round(Number(rot) / 90) * 90) % 360 + 360) % 360;
  return /** @type {0|90|180|270} */ (Number.isFinite(n) ? n : 0);
}

/**
 * A rectangle of the item frame (a across, d from back to front) as a plan box. The item frame turns clockwise in quarter turns:
 * a point (a, d) turns k times to (−d, a) — the same rule as exposeMoebel.moebelPunkt, so front (0, +d) lies at −x for 90°.
 * @param {{x: number, y: number, rot: number}} m @param {number} a0 @param {number} a1 @param {number} d0 @param {number} d1
 * @returns {Box}
 */
function boxImPlan(m, a0, a1, d0, d1) {
  const ecken = [[a0, d0], [a1, d1]].map(([a, d]) => {
    let x = a, y = d;
    for (let k = 0; k < m.rot / 90; k += 1) [x, y] = [-y, x];
    return { x: m.x + x, y: m.y + y };
  });
  return { x0: Math.min(ecken[0].x, ecken[1].x), y0: Math.min(ecken[0].y, ecken[1].y), x1: Math.max(ecken[0].x, ecken[1].x), y1: Math.max(ecken[0].y, ecken[1].y) };
}

/** Box as a closed polygon, counter-clockwise in the plan (x right, y down on screen: clockwise as seen). @param {Box} b @returns {P[]} */
const boxPolygon = (b) => [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
const r3 = (/** @type {number} */ n) => Math.round(n * 1000) / 1000;
const rundeBox = (/** @type {Box} */ b) => ({ x0: r3(b.x0), y0: r3(b.y0), x1: r3(b.x1), y1: r3(b.y1) });

/** Two boxes overlap by more than EPS in both axes (touching is no overlap). @param {Box} p @param {Box} q */
function boxenUeberlappen(p, q) {
  return p.x0 < q.x1 - EPS && q.x0 < p.x1 - EPS && p.y0 < q.y1 - EPS && q.y0 < p.y1 - EPS;
}

/** Point strictly inside a polygon (ray casting; on the edge is undefined — callers shrink first). @param {P} p @param {ReadonlyArray<P>} poly */
function punktInnen(p, poly) {
  let innen = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) innen = !innen;
  }
  return innen;
}

/** Segment a–b meets the (closed) box (Liang–Barsky clipping). @param {P} a @param {P} b @param {Box} k */
function segmentTrifftBox(a, b, k) {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - k.x0], [dx, k.x1 - a.x], [-dy, a.y - k.y0], [dy, k.y1 - a.y]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

/** Box shrunk by EPS on every side (null when nothing is left). @param {Box} b @returns {Box|null} */
function geschrumpft(b) {
  const k = { x0: b.x0 + EPS, y0: b.y0 + EPS, x1: b.x1 - EPS, y1: b.y1 - EPS };
  return k.x0 < k.x1 && k.y0 < k.y1 ? k : null;
}

/**
 * The interior of a box and a polygon overlap (touching is no overlap). Works for concave polygons: an edge crosses the shrunk box,
 * or the shrunk box lies wholly inside the polygon.
 * @param {Box} b @param {ReadonlyArray<P>} poly at least two points (two points = a line, e.g. a thin wall)
 */
function boxTrifftPolygon(b, poly) {
  const k = geschrumpft(b);
  if (!k || !poly || poly.length < 2) return false;
  const n = poly.length === 2 ? 1 : poly.length;
  for (let i = 0; i < n; i += 1) if (segmentTrifftBox(poly[i], poly[(i + 1) % poly.length], k)) return true;
  return poly.length >= 3 && punktInnen({ x: (k.x0 + k.x1) / 2, y: (k.y0 + k.y1) / 2 }, poly);
}

/** The box lies inside the room outline (its edge may touch the walls). @param {Box} b @param {ReadonlyArray<P>} umriss */
function boxImUmriss(b, umriss) {
  const k = geschrumpft(b);
  if (!k) return true;
  for (let i = 0; i < umriss.length; i += 1) if (segmentTrifftBox(umriss[i], umriss[(i + 1) % umriss.length], k)) return false;
  return punktInnen({ x: (k.x0 + k.x1) / 2, y: (k.y0 + k.y1) / 2 }, umriss);
}

/** Number or NaN. @param {unknown} z */
const zahl = (z) => (typeof z === "number" && Number.isFinite(z) ? z : Number.NaN);

/** A piece as the module computes with it (finite numbers, quarter turn), or null. @param {any} m */
function normiert(m) {
  const b = zahl(m?.b), t = zahl(m?.t), x = zahl(m?.x), y = zahl(m?.y);
  if (!(b > 0) || !(t > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { id: String(m?.id ?? ""), typ: String(m?.typ ?? ""), b, t, x, y, rot: viertel(m?.rot), benutzerseite: m?.benutzerseite === true };
}

/** Room outline as plan points: {umriss: [{x, y}]}, {points: [{x, z}]} or an array of either. @param {any} raum @returns {P[]} */
function umrissVon(raum) {
  const roh = Array.isArray(raum) ? raum : Array.isArray(raum?.umriss) ? raum.umriss : Array.isArray(raum?.points) ? raum.points : [];
  const p = roh.map((/** @type {any} */ q) => ({ x: zahl(q?.x), y: zahl(q?.y ?? q?.z) })).filter((/** @type {P} */ q) => Number.isFinite(q.x) && Number.isFinite(q.y));
  return p.length >= 3 ? p : [];
}

/**
 * Body box of a piece in plan metres.
 * @param {{b: number, t: number, x: number, y: number, rot?: number}} m
 * @returns {Box}
 */
export function koerperBox(m) {
  const n = { x: m.x, y: m.y, rot: viertel(m.rot) };
  return boxImPlan(n, -m.b / 2, m.b / 2, -m.t / 2, m.t / 2);
}

/**
 * The parts of the movement area of a piece as plan boxes (no collision check).
 * @param {Moebel} moebel
 * @param {"standard"|"B"|"R"} [stufe] DIN 18040-2 level; default "standard"
 * @param {RaumKontext|null} [kontext] room context (raumKontext); null = catalogue value
 * @returns {Array<{seite: string, rolle: string, box: Box}>} empty when the type needs none or the piece is not usable
 */
export function bewegungsTeile(moebel, stufe = "standard", kontext = null) {
  const m = normiert(moebel);
  const norm = m ? normFuer(m, kontext) : null;
  if (!m || !norm) return [];
  const S = BEWEGUNG_STUFEN[stufe] || 0;
  const seiten = [...norm.seiten, ...(stufe === "R" && norm.seitenR ? norm.seitenR : [])];
  const hb = m.b / 2, ht = m.t / 2;
  return seiten.map((s) => {
    let tiefe = s.tiefe, breite = s.breite;
    // DIN 18040-2: at level B/R the main area is at least S deep; in front of a sanitary object it is a full S × S square
    if (S && s.rolle === "haupt") { tiefe = Math.max(tiefe, S); if (norm.sanitaer) breite = Math.max(breite || 0, S); }
    let box;
    if (s.seite === "vorn" || s.seite === "hinten") {
      const w = Math.max(breite || 0, m.b) / 2;
      box = s.seite === "vorn" ? boxImPlan(m, -w, w, ht, ht + tiefe) : boxImPlan(m, -w, w, -ht - tiefe, -ht);
    } else {
      const l = s.laenge ?? m.t; // measured from the back (the WC transfer area of DIN 18040-2 is 0,70 deep from the wall)
      box = s.seite === "links" ? boxImPlan(m, -hb - tiefe, -hb, -ht, -ht + l) : boxImPlan(m, hb, hb + tiefe, -ht, -ht + l);
    }
    return { seite: s.seite, rolle: s.rolle, box: rundeBox(box) };
  });
}

/**
 * The swing of a door as a closed polygon: hinge plus the quarter arc of the leaf tip (convex, metres).
 * @param {{scharnier: P, bogen: ReadonlyArray<P>}} t hinge and arc points (moebel door items: wohnMoebel.tuerAufschlag; model doors:
 *   @core/lib/plan/tuerSymbol.js mapped to the plan)
 * @returns {P[]} empty when the input has no arc
 */
export function tuerAufschlagFlaeche(t) {
  const bogen = Array.isArray(t?.bogen) ? t.bogen.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)) : [];
  if (!t?.scharnier || bogen.length < 2) return [];
  return [{ x: t.scharnier.x, y: t.scharnier.y }, ...bogen.map((p) => ({ x: p.x, y: p.y }))];
}

/**
 * Movement area of one piece and its collisions (W-1118-11). Pure; the caller colours and lists the result — every collision is a
 * WARNING (see file head: a planning recommendation, the architect decides).
 *
 * Rules:
 *   - the movement area (every part) must lie inside the room and must not touch a wall, a door swing or the BODY of another piece —
 *     unless that piece may stand in it (`frei`: a chair at its table, a bedside table);
 *   - movement areas of different pieces MAY overlap (DIN 18040-2, DIN 18022) — never reported;
 *   - the body must lie inside the room and touch no wall, door swing or other body, and must not stand in another piece's area
 *     (art "flaeche") unless it is `frei`;
 *   - WC and washbasin keep their side distances (DIN 18022) to walls and to other bodies (grund "abstand").
 *
 * @param {Moebel} moebel the piece: id, typ, b, t (m), x, y (m, centre), rot
 * @param {{id?: string, umriss?: P[], points?: Array<{x: number, z: number}>}|P[]|null} raum its room outline in plan metres; null =
 *   no room check
 * @param {object} [umgebung]
 * @param {ReadonlyArray<{id: string, a: P, b: P, dicke_m?: number}|{id: string, polygon: P[]}>} [umgebung.waende] walls inside or around the
 *   room (axis a–b with thickness, or the wall outline); the room outline itself is checked from `raum`
 * @param {ReadonlyArray<{id: string, flaeche?: P[], scharnier?: P, bogen?: P[]}>} [umgebung.tueren] door swings as polygons (or hinge +
 *   arc, see tuerAufschlagFlaeche)
 * @param {ReadonlyArray<Moebel>} [umgebung.moebel] the other pieces of the room (the piece itself is skipped by id)
 * @param {"standard"|"B"|"R"} [umgebung.stufe] DIN 18040-2 level, default "standard"
 * @param {RaumKontext|null} [umgebung.kontext] room context (raumKontext): usage and storage room; null = catalogue values
 * @returns {{flaeche: P[], teile: P[][], seiten: string[], quelle: string|null, stufe: string,
 *   kollisionen: Kollision[]}} flaeche = the main part as a polygon in metres (empty when the type needs no area); teile = every part
 *   (front, sides, beside the WC) as polygons — draw all of them; seiten = the side of each part; quelle = norm text (QUELLEN)
 */
export function bewegungsflaecheBerechnen(moebel, raum, umgebung = {}) {
  const stufe = umgebung?.stufe === "B" || umgebung?.stufe === "R" ? umgebung.stufe : "standard";
  const kontext = umgebung?.kontext || null;
  const m = normiert(moebel);
  const norm = m ? normFuer(m, kontext) : null;
  const leer = { flaeche: [], teile: [], seiten: [], quelle: norm ? QUELLEN[/** @type {keyof typeof QUELLEN} */ (norm.quelle)] || null : null, stufe, kollisionen: [] };
  if (!m) return leer;
  const teile = bewegungsTeile(m, stufe, kontext);
  const umriss = umrissVon(raum);
  const raumId = String((!Array.isArray(raum) && raum && /** @type {any} */ (raum).id) || "raum");
  const andere = (umgebung?.moebel || []).map((o) => ({ roh: o, n: normiert(o) })).filter((o) => o.n && o.n.id !== m.id);
  const waende = (umgebung?.waende || []).map((w) => ({ id: String(w?.id ?? ""), poly: wandPolygon(w) })).filter((w) => w.poly.length >= 2);
  const tueren = (umgebung?.tueren || []).map((t) => ({ id: String(t?.id ?? ""), poly: Array.isArray(t?.flaeche) ? t.flaeche : tuerAufschlagFlaeche(/** @type {any} */ (t)) })).filter((t) => t.poly.length >= 3);

  /** @type {Kollision[]} */
  const kollisionen = [];
  const schon = new Set();
  const melde = (/** @type {Kollision["art"]} */ art, /** @type {string} */ id, /** @type {Kollision["grund"]} */ grund) => {
    const k = `${art}\u0000${id}\u0000${grund}`;
    if (!schon.has(k)) { schon.add(k); kollisionen.push({ art, id, grund }); }
  };
  /** walls, doors and the room for one box */
  const pruefeBau = (/** @type {Box} */ box, /** @type {Kollision["grund"]} */ grund) => {
    if (umriss.length && !boxImUmriss(box, umriss)) melde("wand", raumId, grund);
    for (const w of waende) if (boxTrifftPolygon(box, w.poly)) melde("wand", w.id, grund);
    for (const t of tueren) if (boxTrifftPolygon(box, t.poly)) melde("tuer", t.id, grund);
  };

  // 1. the movement area: room, walls, doors, bodies of the others (overlap with other AREAS is allowed — not checked)
  for (const teil of teile) {
    pruefeBau(teil.box, "flaeche");
    for (const o of andere) {
      const on = normFuer(o.n, kontext);
      if (on?.frei || on?.ohneBoden) continue; // a chair may stand at its table, a ceiling line has no floor body
      if (boxenUeberlappen(teil.box, koerperBox(/** @type {any} */ (o.n)))) melde("moebel", o.n.id, "flaeche");
    }
  }
  // 2. the body: room, walls, doors, other bodies, the areas of the others
  if (!norm?.ohneBoden) {
    const koerper = koerperBox(m);
    pruefeBau(koerper, "koerper");
    for (const o of andere) {
      const on = normFuer(o.n, kontext);
      if (!on?.ohneBoden && boxenUeberlappen(koerper, koerperBox(/** @type {any} */ (o.n)))) melde("moebel", o.n.id, "koerper");
      if (norm?.frei) continue;
      for (const ot of bewegungsTeile(/** @type {Moebel} */ (o.n), stufe, kontext)) if (boxenUeberlappen(koerper, ot.box)) { melde("flaeche", o.n.id, "koerper"); break; }
    }
  }
  // 3. side distances (DIN 18022): strips beside the left and right body face
  if (norm?.abstand) {
    const hb = m.b / 2, ht = m.t / 2, { wand, objekt } = norm.abstand;
    for (const s of [-1, 1]) {
      const stw = boxImPlan(m, s < 0 ? -hb - wand : hb, s < 0 ? -hb : hb + wand, -ht, ht);
      if (umriss.length && !boxImUmriss(stw, umriss)) melde("wand", raumId, "abstand");
      for (const w of waende) if (boxTrifftPolygon(stw, w.poly)) melde("wand", w.id, "abstand");
      const sto = boxImPlan(m, s < 0 ? -hb - objekt : hb, s < 0 ? -hb : hb + objekt, -ht, ht);
      for (const o of andere) {
        const on = normFuer(o.n, kontext);
        // the distance is between OBJECTS (WC, washbasin, tub …, kitchen not): only sanitary bodies count
        if (on?.sanitaer && boxenUeberlappen(sto, koerperBox(/** @type {any} */ (o.n)))) melde("moebel", o.n.id, "abstand");
      }
    }
  }
  return {
    flaeche: teile.length ? boxPolygon(teile[0].box) : [],
    teile: teile.map((x) => boxPolygon(x.box)),
    seiten: teile.map((x) => x.seite),
    quelle: leer.quelle,
    stufe,
    kollisionen,
  };
}

/**
 * Outline of a wall as given to bewegungsflaecheBerechnen: an explicit polygon, or the axis a–b widened by its thickness (a wall
 * without thickness stays the line a–b).
 * @param {any} w @returns {P[]}
 */
function wandPolygon(w) {
  if (Array.isArray(w?.polygon)) return w.polygon.filter((/** @type {any} */ p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  const a = w?.a, b = w?.b;
  if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite)) return [];
  const d = zahl(w?.dicke_m) > 0 ? w.dicke_m / 2 : 0;
  if (!d) return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (-(b.y - a.y) / L) * d, ny = ((b.x - a.x) / L) * d;
  return [{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }];
}
