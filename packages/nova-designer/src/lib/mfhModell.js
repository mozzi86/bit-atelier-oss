// Plan 2030 D5 — massing body → multi-family building: the apartment layout of the workshop solver on the body's footprint, the rule
// windows of every room, the roof form and the stairs in the stair cores, as a PROPOSAL a person takes over. Rooms, walls and doors are
// not stored a second time: they stay the derivation of the workshop layer (werkstattBauteile), which this proposal switches on.
// Second part: furnished variants per flat (standard / barrier-free B / R) from the one auto-furnishing (wohnMoebel).
//
// In:  programme values (footprint m, storeys, heights), the stored BimModel record, roof choice. Out: mfhVorschlag() = {ok, patch,
//      zonen, wohnungen, kennzahlen, hinweise}, zonenNachUebernahme(), moebelVarianten(), moeblierungMitVarianten(), mfhMitMoebel(),
//      programmStand(). Pure — no React, no network.
import { createBuildingModel } from "@core/lib/buildingModel";
import { geschosseAus, geschosshoehe } from "@core/lib/bauteil/hoehen.js";
import { naechsteFreieIdx } from "@core/lib/abgleich/idxListen.js";
import { oeffnungsMasse } from "@core/lib/bauteil/oeffnungen.js";
import { treppeUBerechnen, istUTreppe, TREPPE_U, STANDARD_AUGE_M } from "@core/lib/bauteil/treppeU.js";
import { groesstesRechteck, inLokal, inWelt, punktImPolygon, rahmen } from "@core/lib/formGeometrie.js";
import { werkstattTueren } from "@core/lib/werkstattBauteile";
import { werkstattErgebnisAusLayer } from "./useWerkstattRehydrate.js";
import { istWerkstattZone } from "./tesselierung.js";
import { WERKSTATT_DEFAULT } from "./werkstattDefaults.js";
import { nordwinkelFuer } from "./nordwinkel.js";
import { fensterJeRaum } from "./autoOpenings.js";
import { oeffnungenAmRaum } from "./raumOeffnungen.js";
import { autoMoeblierung, bauteilTuerenFuerZone, fensterSegmente, istAutoItem } from "./wohnMoebel.js";
import { moebelFuerZone, mitMoebelFuerZone, zoneKey } from "./moebel.js";

/** Access types with a stair core that this proposal keeps; every other stored type becomes "mfh". */
const MFH_TYPEN = ["mfh", "spaenner"];
/** Widest stair flight proposed, m [ASSUMED: usual flight in a small apartment house; DIN 18065 asks ≥ 1.00 m there]. */
export const LAUF_MAX_M = 1.2;
/** Narrowest stair flight proposed, m [ASSUMED DIN 18065 minimum for buildings with more than two dwellings]. */
export const LAUF_MIN_M = 1.0;
/** Furnishing variants: movement-area level of DIN 18040-2 (values in accessibility.js). */
export const MOEBEL_VARIANTEN = Object.freeze(["standard", "B", "R"]);

/** @typedef {{x: number, z: number}} Pkt */

/**
 * Centre, main axis and extents of a room polygon (the axis is its longest edge, so rotated buildings work).
 * @param {Pkt[]} points m
 * @returns {{mitte: Pkt, winkel_grad: number, lang_m: number, kurz_m: number}}
 */
function achsRahmen(points) {
  let best = { l: -1, ex: 1, ez: 0 };
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    if (l > best.l + 1e-9) best = { l, ex: (q.x - p.x) / l, ez: (q.z - p.z) / l };
  });
  const u = points.map((p) => p.x * best.ex + p.z * best.ez), v = points.map((p) => -p.x * best.ez + p.z * best.ex);
  const du = Math.max(...u) - Math.min(...u), dv = Math.max(...v) - Math.min(...v);
  const mu = (Math.max(...u) + Math.min(...u)) / 2, mv = (Math.max(...v) + Math.min(...v)) / 2;
  const mitte = { x: mu * best.ex - mv * best.ez, z: mu * best.ez + mv * best.ex };
  const winkel = (Math.atan2(best.ez, best.ex) * 180) / Math.PI;
  return du >= dv ? { mitte, winkel_grad: winkel, lang_m: du, kurz_m: dv } : { mitte, winkel_grad: winkel + 90, lang_m: dv, kurz_m: du };
}

/**
 * Largest rectangle inside a core that is not a rectangle itself (L-shape beside a lift), in the direction of its longest edge.
 * @param {Pkt[]} points m
 * @returns {Pkt[]|null} four corners, or null when no part is wide enough for two flights
 */
function freierTeil(points) {
  const r = rahmen((achsRahmen(points).winkel_grad * Math.PI) / 180);
  const min = 2 * LAUF_MIN_M + STANDARD_AUGE_M;
  const f = groesstesRechteck(points.map((p) => inLokal(p, r)), { tiefeMin: min, laengeMin: min });
  return f && [{ x: f.x0, z: f.z0 }, { x: f.x1, z: f.z0 }, { x: f.x1, z: f.z1 }, { x: f.x0, z: f.z1 }].map((p) => inWelt(p, r));
}

/** Do the segments a–b and c–d cross in a point inside both? @param {Pkt} a @param {Pkt} b @param {Pkt} c @param {Pkt} d */
function kreuzen(a, b, c, d) {
  const seite = (/** @type {Pkt} */ p, /** @type {Pkt} */ q, /** @type {Pkt} */ r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  return seite(a, b, c) * seite(a, b, d) < 0 && seite(c, d, a) * seite(c, d, b) < 0;
}

/**
 * Does the whole stair stand inside the core? The outline is drawn in by 0.5 % first, so a stair touching the wall line counts as inside.
 * @param {any} t two-flight stair record @param {number} hoehe_m storey height, m @param {Pkt[]} points core, m
 */
function treppeInnen(t, hoehe_m, points) {
  const u = treppeUBerechnen(t, hoehe_m).umriss;
  const m = { x: u.reduce((s, p) => s + p.x, 0) / u.length, z: u.reduce((s, p) => s + p.z, 0) / u.length };
  const innen = u.map((p) => ({ x: m.x + (p.x - m.x) * 0.995, z: m.z + (p.z - m.z) * 0.995 }));
  // corners alone are not enough: the notch of an L can cut into an edge between two inner corners
  return innen.every((p) => punktImPolygon(points, p.x, p.z))
    && !innen.some((p, i) => points.some((c, k) => kreuzen(p, innen[(i + 1) % innen.length], c, points[(k + 1) % points.length])));
}

/**
 * A two-flight stair with landing centred in a stair core, or null when the core is too small. In a core that is not a rectangle
 * (the lift sits in a notch) the stair goes to the largest free rectangle.
 * @param {{points: Pkt[], level: number}} kern stair room
 * @param {number} hoehe_m storey height, m
 * @param {number} idx
 */
export function treppeImKern(kern, hoehe_m, idx) {
  const t = treppeMittig(kern.points, kern.level, hoehe_m, idx);
  if (t && treppeInnen(t, hoehe_m, kern.points)) return t;
  const teil = freierTeil(kern.points);
  const u = teil && treppeMittig(teil, kern.level, hoehe_m, idx);
  return u && treppeInnen(u, hoehe_m, kern.points) ? u : null;
}

/**
 * The stair centred in the bounding frame of a polygon, or null when the frame is too small.
 * @param {Pkt[]} points m @param {number} level @param {number} hoehe_m storey height, m @param {number} idx
 */
function treppeMittig(points, level, hoehe_m, idx) {
  const r = achsRahmen(points);
  // 1 cm on each side stays free for the walls of the core
  const breite = Math.min(LAUF_MAX_M, Math.floor(((r.kurz_m - STANDARD_AUGE_M - 0.02) / 2) * 100) / 100);
  if (breite < LAUF_MIN_M) return null;
  const probe = { level, art: TREPPE_U, start: { x: 0, z: 0 }, richtung_grad: Math.round(r.winkel_grad * 100) / 100, breite_m: breite, auge_m: STANDARD_AUGE_M, wende: "links" };
  const e = treppeUBerechnen(probe, hoehe_m);
  const laenge = e.laeufe[0].laenge_m + breite; // flight 1 + landing (depth = flight width)
  if (laenge > r.lang_m + 1e-6) return null;
  const a = (probe.richtung_grad * Math.PI) / 180, dx = Math.cos(a), dz = Math.sin(a);
  // left of the ascent is (dz, −dx) in plan coordinates (treppeU.js); flight 2 lies there
  const q = (breite + STANDARD_AUGE_M) / 2;
  const start = { x: Math.round((r.mitte.x - (dx * laenge) / 2 - dz * q) * 1000) / 1000, z: Math.round((r.mitte.z - (dz * laenge) / 2 + dx * q) * 1000) / 1000 };
  return { ...probe, start, _idx: idx };
}

/** Fields that say nothing about a hand edit: numbers and GUIDs the studio gives, and the mark itself. */
const OHNE_BEDEUTUNG = ["_idx", "guid", "wirt_guid", "mfh_stand"];

/** Content of a window or stair as one text, without OHNE_BEDEUTUNG. @param {any} el @returns {string} */
const inhalt = (el) => JSON.stringify(Object.keys(el).filter((k) => !OHNE_BEDEUTUNG.includes(k) && el[k] !== undefined).sort().map((k) => [k, el[k]]));

/**
 * Splits stored elements into those of an earlier proposal and those of the person. The mark `mfh_stand` holds the content as proposed:
 * whatever way an element was changed or copied elsewhere since, it no longer matches and belongs to the person.
 * @param {any[]} liste @returns {{eigene: any[], erzeugt: Map<string, any>}} erzeugt: content → element
 */
function nachHerkunft(liste) {
  /** @type {Map<string, any>} */
  const erzeugt = new Map();
  const eigene = liste.filter((el) => {
    if (!el?.mfh_stand || el.mfh_stand !== inhalt(el)) return true;
    erzeugt.set(el.mfh_stand, el);
    return false;
  });
  return { eigene, erzeugt };
}

/** Does a placed opening lie on a wall of the hull? @param {any} o @param {any[]} walls model.walls, m */
function aufWand(o, walls) {
  const w = walls.find((x) => x.level === o.level && x.edge === o.edge);
  if (!w) return false;
  const l = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z), halb = oeffnungsMasse(o).w / 2;
  return !(o.u - halb < -0.01 || o.u + halb > l + 0.01);
}

/**
 * The proposal. Writes nothing. Windows and stairs of an earlier proposal are replaced, what the person placed or changed stays.
 * @param {{programm: any, satz: any, dachform?: string|null, dachneigung?: number|null, nordwinkel?: number|null}} opt programm = building programme store
 *   (footprintM, storeys, storeyHeight, geschosse, achseM); satz = stored BimModel record or null; dachneigung in degrees;
 *   nordwinkel = north angle of the project, degrees (applies while the workshop layer has none)
 */
export function mfhVorschlag({ programm, satz, dachform = null, dachneigung = null, nordwinkel = null }) {
  const fp = programm?.footprintM;
  if (!Array.isArray(fp) || fp.length < 3) return { ok: false, error: "Noch kein Baukörper — zuerst im Massing-Studio einen Grundriss zeichnen." };
  const alt = satz?.werkstatt_layer || {};
  const layer = { ...WERKSTATT_DEFAULT, ...alt, typ: MFH_TYPEN.includes(alt.typ) ? alt.typ : "mfh", angewendet: true, regeln: { ...(alt.regeln || {}), fensterJeRaum: true } };
  const erg = werkstattErgebnisAusLayer({ ...layer, nordwinkel: nordwinkelFuer({ projekt: nordwinkel, layer: layer.nordwinkel }).winkel }, programm);
  const zonen = erg.zonen || [];
  const wohnungen = erg.weListe || [];
  if (!wohnungen.length) return { ok: false, error: "In diesen Baukörper passt keine Wohnung — Grundriss vergrößern oder den Wohnungsmix in der Werkstatt ändern." };

  const form = dachform || satz?.dachform || "flach";
  const neigung = dachneigung ?? satz?.dachneigung ?? 30;
  const model = createBuildingModel({
    footprintM: fp, storeys: programm.storeys, storeyHeight: programm.storeyHeight, geschosse: programm.geschosse,
    wallThickness: satz?.envThickness, wallComposite: satz?.envComposite, huelleBezug: satz?.huelle_bezug, dachform: form, dachneigung: neigung,
  });
  // openings placed by hand stay and block the rule on their spot; the entrance door stays a rule of the studio (not stored)
  const oeffnungen = nachHerkunft(Array.isArray(satz?.envOpenings) ? satz.envOpenings : []);
  const vorhanden = oeffnungen.eigene;
  let idx = naechsteFreieIdx(satz || {});
  let neueFenster = 0, neueTreppen = 0;
  /** The stored element when the proposal repeats it (keeps number and GUID), else a new marked one. @param {Map<string, any>} erzeugt @param {any} el */
  const uebernehmen = (erzeugt, el) => {
    const stand = inhalt(el), alt = erzeugt.get(stand);
    erzeugt.delete(stand);
    return alt || { ...el, _idx: idx++, mfh_stand: stand };
  };
  const fenster = fensterJeRaum(zonen, model.walls, satz?.entranceCfg ? { entrance: satz.entranceCfg } : {}, vorhanden.map((o) => ({ ...o, width: o.width ?? 1, height: o.height ?? 1.4 })))
    .filter((o) => o.kind === "window")
    .map((o) => {
      const vorher = idx;
      const f = uebernehmen(oeffnungen.erzeugt, { level: o.level, edge: o.edge, kind: "window", u: Math.round(o.u * 1000) / 1000, width: Math.round(o.width * 100) / 100, height: o.height, sill: o.sill });
      if (idx > vorher) neueFenster++;
      return f;
    });

  const hinweise = [...(erg.hinweise || [])];
  const gs = geschosseAus(programm);
  const alleTreppen = Array.isArray(satz?.customStairs) ? satz.customStairs : [];
  const { eigene: treppen, erzeugt: alteTreppen } = nachHerkunft(alleTreppen);
  const neu = [];
  let zuKlein = 0, ragtHinaus = false;
  const oberstes = Math.max(1, Math.round(programm.storeys || 1)) - 1;
  // the stairs stand above each other: one frame per core, taken from the top storey (no entrance extension there)
  for (const kern of zonen.filter((z) => z.raumart === "treppenraum" && z.level === oberstes)) {
    for (let level = 0; level < oberstes; level++) {
      const t = treppeImKern({ points: kern.points, level }, geschosshoehe(level, gs), idx);
      if (!t) { zuKlein++; break; }
      // a stair the person placed in this core wins
      const da = treppen.find((x) => x.level === level && x.start && Math.hypot(x.start.x - t.start.x, x.start.z - t.start.z) < 3);
      if (da) { if (istUTreppe(da) && !treppeInnen(da, geschosshoehe(level, gs), kern.points)) ragtHinaus = true; continue; }
      const { _idx, ...ohneIdx } = t, vorher = idx;
      neu.push(uebernehmen(alteTreppen, ohneIdx));
      if (idx > vorher) neueTreppen++;
    }
  }
  if (satz?.customZones?.length || satz?.customWalls?.length) hinweise.push("Schon gezeichnete Wände und Räume bleiben stehen und können die neue Aufteilung überlagern.");
  if (zuKlein) hinweise.push("Ein Treppenraum ist für eine zweiläufige Treppe zu klein — Treppe dort von Hand setzen.");
  // what is left in the two maps belongs to an earlier proposal and has no place in this one
  if (oeffnungen.erzeugt.size || alteTreppen.size) hinweise.push("Fenster und Treppen aus einem früheren Vorschlag, die nicht mehr passen, werden entfernt.");
  // basements are not part of this model, their openings are not judged
  if (vorhanden.some((o) => o.level >= 0 && !aufWand(o, model.walls))) hinweise.push("Vorhandene Fenster oder Türen liegen hinter dem Wandende oder auf einer Wand, die es nicht mehr gibt — im BIM-Studio prüfen.");
  if (ragtHinaus || treppen.some((t) => t.level > oberstes)) hinweise.push("Eine vorhandene Treppe ragt aus dem Treppenraum oder steht in einem Geschoss, das es nicht mehr gibt — im BIM-Studio prüfen.");

  return {
    ok: true,
    zonen,
    wohnungen,
    layer,
    patch: {
      werkstatt_layer: layer,
      envOpenings: [...vorhanden, ...fenster],
      autoFenster: { ...(satz?.autoFenster || {}), aus: true },
      dachform: form,
      dachneigung: neigung,
      ...(neu.length || alleTreppen.length > treppen.length ? { customStairs: [...treppen, ...neu] } : {}),
    },
    kennzahlen: {
      geschosse: oberstes + 1,
      wohnungen: wohnungen.length,
      raeume: zonen.filter((z) => z.we && z.raumart !== "balkon").length,
      tueren: werkstattTueren(zonen).length,
      fenster: neueFenster,
      treppen: neueTreppen,
    },
    hinweise,
  };
}

/**
 * Rooms of the building programme after a takeover: the workshop rooms above ground are replaced by those of the proposal. Rooms
 * drawn by hand stay, and so do cellar and garage (workshop rooms below ground), which the proposal does not lay out.
 * @param {any[]|null|undefined} vorhanden zones of the store @param {any[]} neu zones of the proposal
 */
export function zonenNachUebernahme(vorhanden, neu) {
  return [...(Array.isArray(vorhanden) ? vorhanden : []).filter((z) => !istWerkstattZone(z) || z.level < 0), ...neu];
}

/** Occupants of a flat: from its unit type in the mix, else 2 [ASSUMED]. @param {any} layer @param {any} we */
function personenVon(layer, we) {
  const typ = (layer?.einheiten || []).find((e) => e.key === we.typKey || e.basisKey === we.typKey);
  return Number(typ?.personen) > 0 ? Number(typ.personen) : 2;
}

/**
 * Furnishes every flat in every variant. Rooms with furniture placed by hand keep it; automatic items are replaced.
 * @param {{zonen: any[], wohnungen: any[], layer: any, moeblierung: any, plan: any}} opt plan = {walls, envOpenings, entranceCfg,
 *   autoFenster} of the proposal (walls in m)
 * @returns {Array<{we: string, level: number, personen: number, varianten: Record<string, {moebel: number, hinweise: string[], raeume: Array<{zone: any, items: any[]}>}>}>}
 */
export function moebelVarianten({ zonen, wohnungen, layer, moeblierung, plan }) {
  const tueren = werkstattTueren(zonen);
  return wohnungen.map((we) => {
    const personen = personenVon(layer, we);
    const raeume = zonen.filter((z) => z.we === we.we && z.level === we.level && z.raumart !== "balkon");
    const inputs = raeume.map((z) => ({ z, fenster: fensterSegmente(oeffnungenAmRaum(z, plan)), tueren: bauteilTuerenFuerZone(z, tueren) }));
    const varianten = Object.fromEntries(MOEBEL_VARIANTEN.map((stufe) => {
      let moebel = 0;
      /** @type {string[]} */
      const hinweise = [];
      const liste = [];
      for (const { z, fenster, tueren: t } of inputs) {
        const eigene = moebelFuerZone(moeblierung, z).filter((it) => !istAutoItem(it));
        const r = autoMoeblierung(z, { personen, stufe, vorhandene: eigene, fenster, tueren: t });
        if (eigene.length) continue;
        moebel += r.items.length;
        liste.push({ zone: z, items: r.items });
        // only what a room could not take — "no furnishing for bathrooms" and halls say nothing about the variant
        hinweise.push(...r.hinweise.filter((h) => !h.includes("keine Auto-Möblierung")).map((h) => `${String(z.name).replace(/ \(.*$/, "")}: ${h}`));
      }
      return [stufe, { moebel, hinweise, raeume: liste }];
    }));
    return { we: we.we, level: we.level, personen, varianten };
  });
}

/**
 * The furnishing with the chosen variant of every flat written in.
 * @param {any} moeblierung complexData.moeblierung @param {ReturnType<typeof moebelVarianten>} liste
 * @param {Record<string, string>} wahl flat key "level|we" → variant (absent = standard)
 */
export function moeblierungMitVarianten(moeblierung, liste, wahl = {}) {
  let out = moeblierung || {};
  for (const w of liste) {
    for (const { zone, items } of w.varianten[wahl[`${w.level}|${w.we}`] || "standard"].raeume) {
      if (items.length || (out[zoneKey(zone)] || []).length) out = mitMoebelFuerZone(out, zone, items);
    }
  }
  return out;
}

/**
 * The programme values a proposal was computed from, as one text: a proposal of another state is no longer shown or furnished.
 * The rooms (zones) are left out, so the takeover itself (which writes the rooms) does not outdate it.
 * @param {any} p building programme @returns {string}
 */
export const programmStand = (p) => JSON.stringify([p?.footprintM ?? null, p?.achseM ?? null, p?.storeys, p?.storeyHeight, p?.geschosse ?? null]);

/**
 * Proposal plus furnished variants for ONE state of the body — the card computes it for the preview and again at the takeover, so the
 * furniture always belongs to the rooms that were written.
 * @param {Parameters<typeof mfhVorschlag>[0] & {moeblierung?: any}} opt moeblierung = complexData.moeblierung
 * @returns {any} mfhVorschlag() plus {moebel, stand}, or its {ok: false, error}
 */
export function mfhMitMoebel({ moeblierung, ...opt }) {
  const r = mfhVorschlag(opt);
  if (!r.ok) return r;
  const { footprintM, storeys, storeyHeight, geschosse } = opt.programm;
  const patch = /** @type {any} */ (r.patch);
  const plan = { walls: createBuildingModel({ footprintM, storeys, storeyHeight, geschosse }).walls, envOpenings: patch.envOpenings, entranceCfg: opt.satz?.entranceCfg, autoFenster: patch.autoFenster };
  return { ...r, stand: programmStand(opt.programm), moebel: moebelVarianten({ zonen: r.zonen || [], wohnungen: r.wohnungen || [], layer: r.layer, moeblierung, plan }) };
}
