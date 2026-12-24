// Plan 2030 D6 — light and timber framing: from the wall type to studs and quantities. Catalogue types carry `staenderwerk` on their
// cavity layers (profile, centre distance); the app's "Holzrahmen" build-up has none and gets an assumed one. Concept quantities for
// the estimate, no structural design and no installation plan of a manufacturer.
//
// In:  wall records (a, b in m, height, katalog_typ | composite) and their openings {u_m (middle from a), breite_m, hoehe_m}.
// Out: staenderTyp(), wandStaender(), staenderMengen(), staenderwerkAusPlan() (the same from the plan model). Pure; the catalogue must be loaded (katalog/index.js ladeKatalog).
import { katalogTyp } from "./katalog/index.js";
import { geschosseAus, wandHoehe } from "./hoehen.js";
import { oeffnungsMasse } from "./oeffnungen.js";

/** Stud frame of the app's build-up "timber" [ASSUMED: structural timber 6/20 at 62.5 cm]. */
export const HOLZ_STANDARD = Object.freeze({ profil: "KVH 6/20", achsabstand_m: 0.625 });
/** Storey wall height without a stored one, m [ASSUMED]. */
const HOEHE_STANDARD_M = 3;
/** Bearing of a header on each side of an opening, m [ASSUMED]. */
export const STURZ_AUFLAGER_M = 0.1;

const zahl = (/** @type {any} */ v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * Stud frame of a wall's type, or null for a solid wall.
 * @param {{katalog_typ?: string, composite?: string|null}} el
 * @returns {{name: string, rahmen: Array<{profil: string, achsabstand_m: number}>, platten_lagen: number, daemmung_m: number}|null}
 */
export function staenderTyp(el) {
  const typ = el?.katalog_typ ? katalogTyp(el.katalog_typ) : null;
  if (typ) {
    const rahmen = typ.schichten.filter((s) => s.staenderwerk).map((s) => {
      const w = /** @type {any} */ (s.staenderwerk);
      return { profil: String(w.profil || "?"), achsabstand_m: zahl(w.achsabstand_m, 0.625), dicke_m: s.dicke_m };
    });
    if (!rahmen.length) return null;
    return {
      name: typ.kurzname, rahmen,
      platten_lagen: typ.schichten.filter((s) => !s.staenderwerk && !/luft/.test(s.baustoff)).length,
      daemmung_m: typ.schichten.filter((s) => s.rolle === "Insulation").reduce((a, s) => a + s.dicke_m, 0),
    };
  }
  if (el?.composite !== "timber") return null;
  return { name: "Holzrahmen (30 cm)", rahmen: [{ ...HOLZ_STANDARD }], platten_lagen: 2, daemmung_m: 0.2 };
}

/**
 * Studs of one wall. Studs at the centre distance from the wall start plus one at the end; openings take out the studs inside them and
 * get one jamb stud on each side, a header above and, for windows, a sill piece.
 * @param {{laenge_m: number, hoehe_m: number, achsabstand_m: number, oeffnungen?: Array<{u_m: number, breite_m: number, hoehe_m: number, bruestung_m?: number}>}} w
 * @returns {{positionen_m: number[], anzahl: number, staender_lfm: number, gurt_lfm: number, sturz_lfm: number, oeffnung_m2: number}}
 */
export function wandStaender({ laenge_m, hoehe_m, achsabstand_m, oeffnungen = [] }) {
  const e = Math.max(0.2, achsabstand_m), l = Math.max(0, laenge_m);
  const raster = [];
  for (let x = 0; x < l - 0.05; x += e) raster.push(r2(x));
  raster.push(r2(l));
  const loecher = oeffnungen.map((o) => ({ ...o, von: Math.max(0, o.u_m - o.breite_m / 2), bis: Math.min(l, o.u_m + o.breite_m / 2) })).filter((o) => o.bis > o.von);
  const positionen = raster.filter((x) => !loecher.some((o) => x > o.von + 1e-6 && x < o.bis - 1e-6));
  for (const o of loecher) for (const x of [r2(o.von), r2(o.bis)]) if (!positionen.some((p) => Math.abs(p - x) < 0.02)) positionen.push(x);
  positionen.sort((a, b) => a - b);
  const sturz = loecher.reduce((s, o) => s + (o.bis - o.von + 2 * STURZ_AUFLAGER_M) * (zahl(o.bruestung_m) > 0 ? 2 : 1), 0);
  const unterbrochen = loecher.filter((o) => !(zahl(o.bruestung_m) > 0)).reduce((s, o) => s + (o.bis - o.von), 0);
  return {
    positionen_m: positionen,
    anzahl: positionen.length,
    staender_lfm: r2(positionen.length * hoehe_m),
    gurt_lfm: r2(2 * l - unterbrochen), // bottom and top track / plate; the bottom one is cut out at doors
    sturz_lfm: r2(sturz),
    oeffnung_m2: r2(loecher.reduce((s, o) => s + (o.bis - o.von) * Math.min(o.hoehe_m, hoehe_m), 0)),
  };
}

/**
 * Quantities per wall type over all framed walls.
 * @param {any[]} waende @param {(w: any) => Array<{u_m: number, breite_m: number, hoehe_m: number, bruestung_m?: number}>} oeffnungenVon
 * @returns {Array<{typ: string, profil: string, achsabstand_m: number, waende: number, laenge_m: number, flaeche_m2: number, staender: number,
 *   staender_lfm: number, gurt_lfm: number, sturz_lfm: number, platten_m2: number, daemmung_m3: number}>} one row per type and frame
 */
export function staenderMengen(waende, oeffnungenVon = () => []) {
  /** @type {Map<string, any>} */
  const zeilen = new Map();
  for (const w of Array.isArray(waende) ? waende : []) {
    const typ = staenderTyp(w);
    if (!typ || !w.a || !w.b) continue;
    const laenge = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z), hoehe = zahl(w.height, HOEHE_STANDARD_M);
    const offen = oeffnungenVon(w);
    typ.rahmen.forEach((r, i) => {
      const s = wandStaender({ laenge_m: laenge, hoehe_m: hoehe, achsabstand_m: r.achsabstand_m, oeffnungen: offen });
      const key = `${typ.name}|${r.profil}|${i}`;
      const z = zeilen.get(key) || { typ: typ.name, profil: r.profil, achsabstand_m: r.achsabstand_m, waende: 0, laenge_m: 0, flaeche_m2: 0, staender: 0, staender_lfm: 0, gurt_lfm: 0, sturz_lfm: 0, platten_m2: 0, daemmung_m3: 0 };
      const netto = Math.max(0, laenge * hoehe - s.oeffnung_m2);
      z.waende += 1; z.laenge_m += laenge; z.staender += s.anzahl; z.staender_lfm += s.staender_lfm; z.gurt_lfm += s.gurt_lfm; z.sturz_lfm += s.sturz_lfm;
      // area, boards and insulation belong to the wall, not to each of its frames: counted with the first one
      if (i === 0) { z.flaeche_m2 += netto; z.platten_m2 += netto * typ.platten_lagen; z.daemmung_m3 += netto * typ.daemmung_m; }
      zeilen.set(key, z);
    });
  }
  return [...zeilen.values()].map((z) => ({ ...z, laenge_m: r2(z.laenge_m), flaeche_m2: r2(z.flaeche_m2), staender_lfm: r2(z.staender_lfm), gurt_lfm: r2(z.gurt_lfm), sturz_lfm: r2(z.sturz_lfm), platten_m2: r2(z.platten_m2), daemmung_m3: r2(z.daemmung_m3) }));
}

/**
 * Quantities of the building model: drawn walls with their openings and the hull walls. A placed opening usually stores only its type,
 * so its size comes from oeffnungsMasse (own size first, then the type). The openings of the hull are placed per edge and not taken out.
 * Drawn walls get their height from wandHoehe: a wall linked to its storey follows a storey height changed after drawing.
 * @param {{customWalls?: any[], customWindows?: any[], model?: any, storeyHeight?: number, geschosse?: any}} plan usePlanModel result (lengths in m)
 * @returns {ReturnType<typeof staenderMengen>}
 */
export function staenderwerkAusPlan(plan) {
  const huelle = (plan?.model?.walls || []).map((/** @type {any} */ w) => ({ a: w.a, b: w.b, height: w.height, composite: w.composite, huelle: true }));
  const gs = geschosseAus(plan);
  const gezeichnet = (plan?.customWalls || []).map((/** @type {any} */ w) => ({ ...w, height: wandHoehe(w, gs) }));
  return staenderMengen([...gezeichnet, ...huelle], (w) => (w.huelle ? [] : (plan?.customWindows || [])
    .filter((/** @type {any} */ o) => o.wallIdx === w._idx)
    .map((/** @type {any} */ o) => {
      const m = oeffnungsMasse(o);
      return { u_m: o.u, breite_m: m.w, hoehe_m: m.h, bruestung_m: o.kind === "door" ? 0 : m.sill }; // a hole above the floor has a sill too
    })));
}
