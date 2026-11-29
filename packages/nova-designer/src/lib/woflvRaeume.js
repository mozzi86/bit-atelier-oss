// Living area after WoFlV from the generated rooms (run-B review round 3, finding 1).
//
// Why: the workshop summed the room ZONES as living area. The zones tile the whole footprint — the outer line of the building and the
// basis of the BGF in the massing studio, the site planning and the project overview — so the "WoFlV" came out as BGF minus the stair
// zones (EFH 11.40 × 10.20 m, 2 storeys: 221 m² of 233 m² BGF above ground, 95 %). WoFlV § 3 Abs. 1 measures the CLEAR dimensions
// between the building parts. Here every zone loses its share of the walls (werkstattWaende): the exterior wall fully (the footprint
// is the outer edge and the walls lie inside — decision D-BW-02, 13.11.2026; same basis as the BGF), a partition by half its
// thickness; then
//  - stairs with more than three risers and their landings do not count (§ 3 Abs. 3 Nr. 2) — a workshop stair zone connects two
//    storeys, so it always has more than three risers [ASSUMED];
//  - § 4 Nr. 1/2: clear height ≥ 2 m fully, 1 m … < 2 m half, < 1 m not at all (clear height per storey from the caller; unknown = fully,
//    flagged);
//  - balconies/terraces (§ 4 Nr. 4: as a rule a quarter, at most half) and sloping ceilings stay with woflvFlaeche (wohnungsTypen.js),
//    which the caller feeds with the net rooms of this module.
// Wording checked against gesetze-im-internet.de/woflv §§ 2–4 on 12.11.2026.
//
// In:  zones (tesseliere shape: points [{x,z}] m, level, name, we, art, raumart), the unit id, the workshop walls (werkstattWaende of the
//      SAME zones, a/b in m, dicke_m, huelle, zonen = names), a clear-height reader (level → m or null).
// Out: plain numbers in m² and one row per room; pure, node-testable.

const EPS = 1e-3;
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** WoFlV reference of the stair deduction (shown next to the figure). */
export const TREPPEN_GRUND = "Treppen mit über drei Steigungen und deren Treppenabsätze (§ 3 Abs. 3 Nr. 2 WoFlV)";

function flaeche(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  return pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + (num(p.x) * num(q.z) - num(q.x) * num(p.z)); }, 0) / 2;
}

/** Pieces of one zone edge covered by walls of that zone: [{s0, s1, o}] along the edge (m), o = inward offset (m). */
function stueckeAufKante(a, b, waendeDerZone) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  if (l < EPS) return { l: 0, stuecke: [] };
  const ux = dx / l, uz = dz / l;
  const stuecke = [];
  for (const w of waendeDerZone) {
    const abst = (p) => Math.abs((num(p.x) - a.x) * uz - (num(p.z) - a.z) * ux);
    if (abst(w.a) > EPS || abst(w.b) > EPS) continue;
    const gx = num(w.b.x) - num(w.a.x), gz = num(w.b.z) - num(w.a.z), lg = Math.hypot(gx, gz);
    if (lg < EPS || Math.abs((ux * gx + uz * gz) / lg) < 1 - 1e-6) continue;
    const s = (p) => (num(p.x) - a.x) * ux + (num(p.z) - a.z) * uz;
    const s0 = Math.max(0, Math.min(s(w.a), s(w.b))), s1 = Math.min(l, Math.max(s(w.a), s(w.b)));
    if (s1 - s0 < EPS) continue;
    stuecke.push({ s0, s1, o: w.huelle ? num(w.dicke_m) : num(w.dicke_m) / 2 });
  }
  return { l, stuecke };
}

/**
 * Net (clear) area of one zone: zone polygon minus its wall shares. Exact for rectilinear zones (offset strips minus/plus the corner
 * squares at convex/reflex corners); other shapes get the strips only [ASSUMED close enough for a concept plan].
 * @param {{name: string, level: number, points: Array<{x: number, z: number}>}} zone
 * @param {Array<{level: number, huelle: boolean, dicke_m: number, zonen: string[], a: {x: number, z: number}, b: {x: number, z: number}}>} waende
 * @returns {{brutto_m2: number, wand_m2: number, netto_m2: number}}
 */
export function nettoFlaecheZone(zone, waende) {
  const pts = (zone?.points || []).map((p) => ({ x: num(p.x), z: num(p.z) }));
  const signiert = flaeche(pts);
  const brutto = Math.abs(signiert);
  const eigene = (Array.isArray(waende) ? waende : []).filter((w) => w && w.level === zone.level && Array.isArray(w.zonen) && w.zonen.includes(zone.name));
  if (pts.length < 3 || !eigene.length) return { brutto_m2: brutto, wand_m2: 0, netto_m2: brutto };
  const n = pts.length;
  const kanten = pts.map((p, i) => stueckeAufKante(p, pts[(i + 1) % n], eigene));
  let abzug = 0;
  for (const k of kanten) for (const s of k.stuecke) abzug += (s.s1 - s.s0) * s.o;
  // corner squares: offset of the piece ending at the vertex (incoming edge) × piece starting there (outgoing edge)
  for (let i = 0; i < n; i++) {
    const ein = kanten[(i - 1 + n) % n], aus = kanten[i];
    const o1 = ein.stuecke.find((s) => Math.abs(s.s1 - ein.l) < EPS)?.o ?? 0;
    const o2 = aus.stuecke.find((s) => s.s0 < EPS)?.o ?? 0;
    if (!o1 || !o2) continue;
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const kreuz = (p1.x - p0.x) * (p2.z - p1.z) - (p1.z - p0.z) * (p2.x - p1.x);
    if (Math.abs(kreuz) < 1e-9) continue;
    abzug += (Math.sign(kreuz) === Math.sign(signiert) ? -1 : 1) * o1 * o2;
  }
  const wand = Math.min(brutto, Math.max(0, abzug));
  return { brutto_m2: brutto, wand_m2: wand, netto_m2: brutto - wand };
}

/**
 * True when the unit has generated ROOMS (zones with a room kind `art`), false for the band zones of the tessellation without rooms
 * (then only the flat value — "Pauschale" — is possible).
 * @param {Array<any>} zonen
 * @param {string} we
 */
export function hatRaumZonen(zonen, we) {
  return (Array.isArray(zonen) ? zonen : []).some((z) => z && String(z.we) === String(we) && z.raumart !== "balkon" && typeof z.art === "string" && z.art !== "");
}

/** § 4 Nr. 1/2 WoFlV factor for a clear height in m (null = unknown → 1). */
export function hoehenFaktor(h) {
  if (h == null || !Number.isFinite(Number(h))) return 1;
  const x = Number(h);
  return x >= 2 ? 1 : x >= 1 ? 0.5 : 0;
}

/**
 * Living area of one unit from its rooms (see file head). The figures add up: brutto − wand − treppe − hoehe = wohnflaeche.
 * @param {{zonen: Array<any>, we: string, waende: Array<any>, lichteHoehe?: (level: number) => number|null}} q
 * @returns {{methode: "raeume", wohnflaeche_m2: number, brutto_m2: number, wand_m2: number, treppe_m2: number, hoehe_m2: number,
 *   treppenGrund: string, raeume: Array<{name: string, level: number, art: string, brutto_m2: number, wand_m2: number, netto_m2: number,
 *   lichteHoehe_m: number|null, faktor: number, flaeche_m2: number}>, treppen: Array<{name: string, level: number, brutto_m2: number,
 *   wand_m2: number, netto_m2: number}>}} areas in m²; raeume[].flaeche_m2 = credited area (net × height factor)
 */
export function woflvAusRaeumen({ zonen, we, waende, lichteHoehe = () => null }) {
  const eigene = (Array.isArray(zonen) ? zonen : []).filter((z) => z && String(z.we) === String(we) && z.raumart !== "balkon");
  const raeume = [], treppen = [];
  for (const z of eigene) {
    const n = nettoFlaecheZone(z, waende);
    if (z.art === "treppe") { treppen.push({ name: z.name, level: z.level, ...n }); continue; }
    const h = lichteHoehe(z.level);
    const lichteHoehe_m = h == null || !Number.isFinite(Number(h)) ? null : Number(h);
    const faktor = hoehenFaktor(lichteHoehe_m);
    raeume.push({ name: z.name, level: z.level, art: z.art, ...n, lichteHoehe_m, faktor, flaeche_m2: n.netto_m2 * faktor });
  }
  const summe = (l, k) => l.reduce((s, r) => s + r[k], 0);
  const wohnflaeche = summe(raeume, "flaeche_m2");
  return {
    methode: "raeume",
    wohnflaeche_m2: wohnflaeche,
    brutto_m2: summe(raeume, "brutto_m2") + summe(treppen, "brutto_m2"),
    wand_m2: summe(raeume, "wand_m2") + summe(treppen, "wand_m2"),
    treppe_m2: summe(treppen, "netto_m2"),
    hoehe_m2: summe(raeume, "netto_m2") - wohnflaeche,
    treppenGrund: TREPPEN_GRUND,
    raeume, treppen,
  };
}

/** Net area from which a kitchen counts as a room (Wohnküche) [ASSUMED rule of thumb; no statutory value]. */
export const WOHNKUECHE_MIN_M2 = 12;

/**
 * Room count ("Zimmer") of a unit from its generated rooms — the usual German counting: habitable rooms (living/dining, bedrooms,
 * children's rooms: art "aufenthalt") count; a kitchen only as a Wohnküche from WOHNKUECHE_MIN_M2 net on; bath/WC, hall, utility
 * room (HWR), storage and stairs never.
 * @param {Array<{name: string, art?: string, netto_m2?: number, flaeche_m2?: number}>} raeume rows of woflvAusRaeumen
 * @returns {{anzahl: number, namen: string[]}}
 */
export function zimmerAusRaeumen(raeume) {
  const namen = (Array.isArray(raeume) ? raeume : [])
    .filter((r) => r && (r.art === "aufenthalt" || (r.art === "kueche" && num(r.netto_m2, num(r.flaeche_m2)) >= WOHNKUECHE_MIN_M2 - 1e-9)))
    .map((r) => String(r.name));
  return { anzahl: namen.length, namen };
}

/**
 * Figures of one unit TYPE for the unit card (D-BW-02 follow-up): from the WoFlV-from-rooms result of its units (the same value as the
 * WoFlV card); the catalogue values only when no unit of the type has rooms.
 * @param {{key: string, flaeche_m2?: number, zimmer?: number}} eintrag unit type of the workshop
 * @param {Array<{typKey?: string, methode?: string, wohnflaeche_m2?: number, netto?: {raeume: Array<any>}|null}>} woflvJeWe
 * @returns {{quelle: "raeume"|"katalog", flaeche_m2: number, zimmer: number|string, we: number}} zimmer is "min–max" when units differ
 */
export function einheitKennzahlen(eintrag, woflvJeWe) {
  const wes = (Array.isArray(woflvJeWe) ? woflvJeWe : []).filter((w) => w && w.typKey === eintrag?.key && w.methode === "raeume" && w.netto);
  if (!wes.length) return { quelle: "katalog", flaeche_m2: num(eintrag?.flaeche_m2), zimmer: num(eintrag?.zimmer), we: 0 };
  const flaeche = wes.reduce((a, w) => a + num(w.wohnflaeche_m2), 0) / wes.length;
  const z = wes.map((w) => zimmerAusRaeumen(w.netto.raeume).anzahl);
  const lo = Math.min(...z), hi = Math.max(...z);
  return { quelle: "raeume", flaeche_m2: flaeche, zimmer: lo === hi ? lo : `${lo}–${hi}`, we: wes.length };
}
