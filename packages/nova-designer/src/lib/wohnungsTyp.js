// wohnungsTyp.js — parametric apartment type (12.12.2026, PLAN-10X stage 2 / V3, model video V3: one plan stretching from ~49 to
// ~103 m² while the furniture moves with it). A type is the number of rooms and the width of the unit along the corridor; the depth
// is the bar depth (riegel.js, 7 m). The plan is built from that: a front strip at the corridor (hall, bath, kitchen) and a back
// strip at the facade (living, bedrooms). Every piece of furniture is anchored to a wall of its room, so it moves when the type is
// stretched and never leaves its room.
//
// In:  {zimmer 1…5, breite_m, tiefe_m}. Out: wohnungsTyp(), WOHNUNGSTYP_GRENZEN. Pure — no React, plan metres (x along the corridor,
// y from the corridor wall into the unit).
//
// Concept grid, not a WoFlV proof. [ASSUMED] office rules of thumb: front strip 2.4 m deep, bath 2.4 m wide, bedrooms 2.9–4.0 m wide
// (main bedroom ≥ 3.2 m for a double bed with 0.7 m on both sides), living room ≥ 3.6 m wide.

/** @typedef {{name: string, art: 'flur'|'bad'|'kochen'|'wohnen'|'schlafen', x: number, y: number, w: number, h: number}} Raum */
/** @typedef {{typ: 'bett_doppel'|'bett_einzel'|'schrank'|'sofa'|'esstisch'|'kuechenzeile'|'wanne'|'wc'|'waschtisch', raum: string, x: number, y: number, w: number, h: number}} Moebel */

const FRONT_TIEFE = 2.4;
const BAD_BREITE = 2.4;
const SCHLAF_MIN = 2.9;
const SCHLAF_MAX = 4.0;
const HAUPT_MIN = 3.2;
const WOHNEN_MIN = 3.6;
const KUECHE_MIN = 2.4;

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * Narrowest and widest sensible width per number of rooms, m: narrowest = all rooms at their minimum, widest = all at their maximum
 * plus a generous living room. The UI slider uses these bounds.
 * @param {number} zimmer
 * @returns {{min_m: number, max_m: number}}
 */
export function WOHNUNGSTYP_GRENZEN(zimmer) {
  const z = Math.max(1, Math.min(5, Math.round(zimmer)));
  const schlaf = z - 1;
  const min = Math.max(WOHNEN_MIN + (schlaf > 0 ? HAUPT_MIN + (schlaf - 1) * SCHLAF_MIN : 0), BAD_BREITE + KUECHE_MIN + 1.2);
  const max = WOHNEN_MIN * 2 + schlaf * SCHLAF_MAX;
  return { min_m: r2(min), max_m: r2(max) };
}

/**
 * The plan of one apartment type at a given width.
 * @param {{zimmer: number, breite_m: number, tiefe_m?: number}} e
 * @returns {{zimmer: number, breite_m: number, tiefe_m: number, flaeche_m2: number, raeume: Raum[], moebel: Moebel[]}}
 */
export function wohnungsTyp({ zimmer, breite_m, tiefe_m = 7 }) {
  const z = Math.max(1, Math.min(5, Math.round(Number(zimmer) || 1)));
  const g = WOHNUNGSTYP_GRENZEN(z);
  const B = Math.max(g.min_m, Math.min(g.max_m, Number(breite_m) || g.min_m));
  const T = Math.max(FRONT_TIEFE + 3, Number(tiefe_m) || 7);
  const hinten = T - FRONT_TIEFE;
  /** @type {Raum[]} */
  const raeume = [];
  /** @type {Moebel[]} */
  const moebel = [];

  // back strip: bedrooms take their share of the extra width up to their maximum, the living room takes the rest
  const schlaf = z - 1;
  const minSumme = schlaf > 0 ? HAUPT_MIN + (schlaf - 1) * SCHLAF_MIN : 0;
  const extra = Math.max(0, B - WOHNEN_MIN - minSumme);
  const jeSchlaf = schlaf > 0 ? Math.min(extra / (schlaf + 1), SCHLAF_MAX - SCHLAF_MIN) : 0;
  let x = 0;
  for (let i = 0; i < schlaf; i++) {
    const w = r2((i === 0 ? HAUPT_MIN : SCHLAF_MIN) + jeSchlaf);   // rounded before adding up: no overlap from rounding rests
    raeume.push({ name: i === 0 ? 'Schlafen' : `Zimmer ${i + 1}`, art: 'schlafen', x, y: FRONT_TIEFE, w, h: r2(hinten) });
    x = r2(x + w);
  }
  const wohnen = { name: 'Wohnen', art: /** @type {const} */ ('wohnen'), x: r2(x), y: FRONT_TIEFE, w: r2(B - x), h: r2(hinten) };
  raeume.push(wohnen);

  // front strip: bath at the start, kitchen in front of the living room, hall in between
  const kueche = Math.max(KUECHE_MIN, Math.min(wohnen.w, 3.6));
  raeume.push({ name: 'Bad', art: 'bad', x: 0, y: 0, w: BAD_BREITE, h: FRONT_TIEFE });
  const kuecheX = B - kueche;
  raeume.push({ name: 'Flur', art: 'flur', x: BAD_BREITE, y: 0, w: r2(kuecheX - BAD_BREITE), h: FRONT_TIEFE });
  raeume.push({ name: 'Kochen', art: 'kochen', x: r2(kuecheX), y: 0, w: r2(kueche), h: FRONT_TIEFE });

  // furniture, each anchored to a wall of its room (a = room)
  const setze = (/** @type {Moebel['typ']} */ typ, /** @type {Raum} */ a, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ dx, /** @type {number} */ dy) =>
    moebel.push({ typ, raum: a.name, x: r2(a.x + dx), y: r2(a.y + dy), w, h });
  for (const r of raeume) {
    if (r.art === 'schlafen') {
      const doppel = r.name === 'Schlafen';
      const bw = doppel ? 1.6 : 0.9;
      setze(doppel ? 'bett_doppel' : 'bett_einzel', r, bw, 2.0, (r.w - bw) / 2, r.h - 2.0);   // head at the facade wall, centred
      setze('schrank', r, Math.min(r.w - 0.2, 2.0), 0.6, 0.1, 0);                          // along the hall wall
    } else if (r.art === 'wohnen') {
      setze('sofa', r, 2.2, 0.9, r.w - 2.2 - 0.1, r.h - 0.9 - 0.3);                          // at the facade, towards the far wall
      setze('esstisch', r, 1.6, 0.9, Math.max(0.6, (r.w - 1.6) / 2 - 0.8), 0.8);              // near the kitchen
    } else if (r.art === 'kochen') {
      setze('kuechenzeile', r, r2(Math.min(r.w - 0.2, 3.0)), 0.6, 0.1, 0);                    // along the corridor wall
    } else if (r.art === 'bad') {
      setze('wanne', r, 1.7, 0.75, 0.1, r.h - 0.75);
      setze('wc', r, 0.4, 0.6, r.w - 0.5, 0);
      setze('waschtisch', r, 0.6, 0.45, 0.2, 0);
    }
  }
  return { zimmer: z, breite_m: r2(B), tiefe_m: r2(T), flaeche_m2: r2(B * T), raeume, moebel };
}
