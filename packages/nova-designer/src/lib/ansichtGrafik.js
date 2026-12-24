// Elevations of the building model (W-1118-23; first elevation graphic of the app — W-1118-21 step 2 listed "es gibt noch keine
// Ansichtsgrafik"). One builder for the screen (AnsichtSvg.jsx), the vector PDF and the plan set (vektorPlan.blattZeichnen): the same
// primitive list as the section (vektorPlan.schnittGrafik) — {art: "poly"|"text", …}, x = position on the drawing (m, left → right as the
// viewer sees it), z = −height (m), so the sheet code draws it upright without a second path.
//
// What an elevation shows here:
//   - the facades facing the viewer (outline of the hull from the lowest storey to the eaves, parapet of a flat roof) and the roof faces
//     and gables facing the viewer — drawn far to near with a white fill (painter's rule), so a nearer part hides a farther one;
//   - the openings of the facing hull walls (handed in by the studio from the same opening sizes as plan and 3D — read only here);
//   - the visible plinth ("Kellersockel") between the ground and ±0,00, tinted, with its top line at ±0,00;
//   - an outside stair in front of the entrance (gelaendeSockel.aussentreppeBedarf), each block projected as a rectangle;
//   - the terrain line in front of the facade (gelaendeSockel.fassadenProfil): new ground solid and thick, existing ground dashed when a
//     new one exists, cut and fill between them marked like the section; everything below the governing ground is covered white;
//   - level marks ±0,00, eaves, ridge, ground at both building corners (DIN 1356-1 triangle), the view name below;
//   - W-1118-24: light wells in front of the facing walls — the grating as a heavy line at its top (the ground), the well below the
//     ground as a dashed hidden outline.
//   - 115-06: the materials of the building model (`materialien`: facade, roof covering, plinth as catalogue keys) — a light tint of the
//     catalogue colour on facades, gables, roof faces and the plinth, plus the courses of a tiled roof (horizontal lines) or the joints
//     of a metal / timber cladding (vertical lines, materialZuweisung.ansichtSchraffur); black and white keeps white fills and no hatch.
// Not shown yet: dormers, canopies, chimney, roof overhang (the model has none), hidden-line removal between two facing wings of
// one depth range beyond the painter's rule.
//
// In: built model (createBuildingModel), global roof (globalesDach), direction, terrain height functions, openings, stair. Out: graphic
// {elemente, bbox, markiert}. Pure, no DOM.
import { ansichtRahmen, fassadenProfil, FASSADE_UEBERSTAND_M, SOCKEL_TOL_M } from "@core/lib/massing/gelaendeSockel.js";
import { aussenNormale } from "@core/lib/massing/gelaendePruefung.js";
import { profilFlaechen, ERDBAU_FARBE } from "@core/lib/massing/gelaendeEbenen.js";
import { globaleTraufhoehe_m } from "@core/lib/bauteil/ebenen.js";
import { schraffur45 } from "@core/lib/plan/brillen.js";
import { detailgradFuer } from "@core/lib/plan/massstab.js";
import { koteText } from "./schnittMasse.js";
import { baustoff } from "@core/lib/bauteil/erscheinung.js";
import { ansichtSchraffur, ansichtTon, parallelSchraffur } from "@core/lib/bauteil/materialZuweisung.js";

/** @typedef {import("@core/lib/massing/gelaendeSockel.js").Richtung} Richtung */
/** @typedef {{x: number, z: number}} PktXZ */
/** @typedef {(p: PktXZ) => number} HoeheFn */

/** Names of the four elevations (UI and title block; translated by the caller's t()). */
export const ANSICHT_NAMEN = Object.freeze({ sued: "Ansicht Süd", ost: "Ansicht Ost", nord: "Ansicht Nord", west: "Ansicht West" });
/** Tint of the visible plinth [ASSUMED: a stone grey that stays readable in a black-and-white print]. */
export const SOCKEL_FARBE = "#d6d3d1";
/** Fill of a window or door in elevation [ASSUMED: light glass grey, the 2D colour of the studio's glass]. */
const OEFFNUNG_FARBE = "#e2e8f0";
const WEISS = "#ffffff";
const STRICH = "#18181b";

/**
 * @typedef {object} AnsichtOeffnung   an opening of a hull wall, model metres
 * @property {PktXZ} a                 wall start
 * @property {PktXZ} b                 wall end
 * @property {number} u                middle of the opening along the wall from a, m
 * @property {number} breite_m         width, m
 * @property {number} unten_m          sill (door: threshold), m relative to ±0,00
 * @property {number} oben_m           head, m relative to ±0,00
 * @property {string} [art]            "window" | "door" | …
 * @property {number|null} [riegel_m]  108-04 / 124-10: transom of a fixed lower glazing, m relative to ±0,00; absent = none
 * @property {number[]} [pfosten_m]    Musterhaus 15.12.2026: casement posts, m from the opening start (the end nearer to a); absent = none
 */

/**
 * Elevation primitives in metres.
 * @param {{model: any, dach?: any, richtung: Richtung, gelaende?: {bestand?: HoeheFn|null, neu?: HoeheFn|null, annahme?: boolean}|null,
 *   oeffnungen?: AnsichtOeffnung[], treppe?: import("@core/lib/massing/gelaendeSockel.js").TreppenBedarf|null, treppeWand?: {a: PktXZ, b: PktXZ}|null,
 *   massstab?: number, sw?: boolean, layerVis?: Record<string, boolean>|null, t?: (s: string) => string,
 *   lichtschaechte?: Array<import("@core/lib/bauteil/lichtschacht.js").LichtschachtKoerper>|null,
 *   materialien?: {fassade?: string|null, dach?: string|null, sockel?: string|null}|null}} e  115-06: catalogue keys of the model's materials
 *   gelaende: governing height functions per layer (model metres, m relative to ±0,00); without any the ground is the flat line at ±0,00.
 *   annahme = the existing ground comes from the public elevation model (named so). treppe + treppeWand: the stair in front of the entrance
 *   and the wall it stands at. t: translator for the texts on the drawing (default: German as written).
 * @returns {{elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}|null, markiert: any[]}}
 */
export function ansichtGrafik({ model, dach = null, richtung, gelaende = null, oeffnungen = [], treppe = null, treppeWand = null, massstab = 100, sw = false, layerVis = null, t = (s) => s, lichtschaechte = null, materialien = null }) {
  const fp = Array.isArray(model?.footprint) ? model.footprint : [];
  if (fp.length < 3) return { elemente: [], bbox: null, markiert: [] };
  const zeige = (/** @type {string} */ id) => !layerVis || layerVis[id] !== false;
  const lg = detailgradFuer(massstab).linienGruppe;
  const k = massstab / 1000; // metres per mm on paper
  const R = ansichtRahmen(richtung);
  const Z = (/** @type {number} */ h) => 0 - h;
  /** @type {any[]} */
  const el = [];
  const poly = (/** @type {Array<{x: number, z: number}>} */ pts, /** @type {object} */ o) => el.push({ art: "poly", pts, fill: null, stroke: STRICH, breite_mm: lg.ansicht, ...o });
  const linie = (/** @type {Array<{x: number, z: number}>} */ pts, /** @type {number} */ breite_mm, /** @type {string} */ ebene, /** @type {string|undefined} */ dash = undefined) =>
    el.push({ art: "poly", pts, fill: null, stroke: STRICH, breite_mm, dash, offen: true, ebene });
  const sh = (/** @type {number} */ s, /** @type {number} */ h) => ({ x: s, z: Z(h) });

  // ---- terrain profiles in front of the facades (governing = new ground where one exists, else existing)
  const prB = gelaende?.bestand ? fassadenProfil(fp, gelaende.bestand, richtung) : null;
  const prN = gelaende?.neu ? fassadenProfil(fp, gelaende.neu, richtung) : null;
  const massgebend = prN || prB;
  const ss = fp.map(R.s);
  const von = Math.min(...ss), bis = Math.max(...ss);
  const bodenBei = (/** @type {number} */ s) => {
    if (!massgebend) return 0;
    const p = massgebend.punkte;
    for (let i = 1; i < p.length; i += 1) if (s <= p[i].s_m + 1e-9) return p[i].s_m === p[i - 1].s_m ? p[i].h_m : p[i - 1].h_m + ((p[i].h_m - p[i - 1].h_m) * (s - p[i - 1].s_m)) / (p[i].s_m - p[i - 1].s_m);
    return p[p.length - 1].h_m;
  };
  const bodenMin = massgebend ? Math.min(...massgebend.punkte.map((q) => q.h_m)) : 0;

  // ---- facades and roof faces facing the viewer, far to near (painter's rule)
  const wandOben = globaleTraufhoehe_m(model);
  const paraH = zeige("attika") && (!dach || !dach.ok || dach.form === "flach") ? Number(model.parapetHeight) || 0 : 0;
  // the hull reaches down to the lowest basement; a house without one stands on its foundation, which shows down to the ground [ASSUMED]
  const unten = Math.min(Number(model.fusshoehe_m) || 0, bodenMin - 0.3);
  /** @type {Array<{tiefe: number, pts: Array<{x: number, z: number}>, ebene: string}>} */
  const teile = [];
  const zum = (/** @type {PktXZ} */ n) => n.x * R.d.x + n.z * R.d.z;
  if (zeige("shell")) {
    fp.forEach((a, i) => {
      const b = fp[(i + 1) % fp.length];
      const n = aussenNormale(a, b, fp);
      if (!n || zum(n) <= 1e-3) return;
      const sa = R.s(a), sb = R.s(b);
      if (Math.abs(sb - sa) < 1e-6) return;
      teile.push({ tiefe: (R.t(a) + R.t(b)) / 2, pts: [sh(sa, unten), sh(sb, unten), sh(sb, wandOben + paraH), sh(sa, wandOben + paraH)], ebene: "fassade" });
    });
  }
  if (zeige("attika") && dach?.ok && dach.form !== "flach") {
    for (const f of dach.flaechen || []) {
      if (zum(f.normale) <= 1e-3) continue; // seen edge-on or from behind
      const pts = f.punkte3d.map((q) => sh(R.s(q), q.y));
      teile.push({ tiefe: f.punkte3d.reduce((s, q) => s + R.t(q), 0) / f.punkte3d.length, pts, ebene: f.art === "giebel" ? "fassade" : "dach" });
    }
  }
  teile.sort((p, q) => p.tiefe - q.tiefe);
  // 115-06: fill and hatch per material (none assigned or black and white: white, no hatch — the drawing before 115-06)
  const stoffVon = (/** @type {string|null|undefined} */ k) => (sw || !k ? null : baustoff(k));
  const optik = { fassade: stoffVon(materialien?.fassade), dach: stoffVon(materialien?.dach) };
  for (const p of teile) {
    const stoff = p.ebene === "dach" ? optik.dach : optik.fassade;
    poly(p.pts, { fill: (stoff && ansichtTon(stoff.farbe)) || WEISS, ebene: p.ebene });
    const richtung = ansichtSchraffur(stoff);
    // 2 mm on paper between the lines [ASSUMED drawing density], as thin lines over the fill; drawn right after the face, so a nearer face covers them
    if (richtung) for (const [a, b] of parallelSchraffur(p.pts, richtung, 2 * k)) linie([a, b], lg.duenn, p.ebene);
  }

  // ---- visible plinth: between the ground and ±0,00 over the building's width (the ground is read in front of the facade)
  if (zeige("shell") && massgebend && massgebend.punkte.some((q) => q.s_m >= von && q.s_m <= bis && q.h_m < -SOCKEL_TOL_M)) {
    const innen = massgebend.punkte.filter((q) => q.s_m > von + 1e-9 && q.s_m < bis - 1e-9);
    const unterkante = [{ s_m: von, h_m: bodenBei(von) }, ...innen, { s_m: bis, h_m: bodenBei(bis) }].map((q) => ({ s_m: q.s_m, h_m: Math.min(0, q.h_m) }));
    poly([sh(von, 0), sh(bis, 0), ...unterkante.reverse().map((q) => sh(q.s_m, q.h_m))], { fill: sw ? "#e7e5e4" : (ansichtTon(stoffVon(materialien?.sockel)?.farbe) || SOCKEL_FARBE), stroke: "none", breite_mm: 0, ebene: "sockel" });
    linie([sh(von, 0), sh(bis, 0)], lg.duenn, "sockel");
  }

  // ---- openings of the facing hull walls
  if (zeige("openings")) {
    for (const o of Array.isArray(oeffnungen) ? oeffnungen : []) {
      const n = aussenNormale(o.a, o.b, fp);
      if (!n || zum(n) <= 1e-3 || ![o.u, o.breite_m, o.unten_m, o.oben_m].every(Number.isFinite)) continue;
      const l = Math.hypot(o.b.x - o.a.x, o.b.z - o.a.z) || 1;
      const ex = (o.b.x - o.a.x) / l, ez = (o.b.z - o.a.z) / l;
      const s1 = R.s({ x: o.a.x + ex * (o.u - o.breite_m / 2), z: o.a.z + ez * (o.u - o.breite_m / 2) });
      const s2 = R.s({ x: o.a.x + ex * (o.u + o.breite_m / 2), z: o.a.z + ez * (o.u + o.breite_m / 2) });
      if (Math.abs(s2 - s1) < 1e-3) continue;
      poly([sh(s1, o.unten_m), sh(s2, o.unten_m), sh(s2, o.oben_m), sh(s1, o.oben_m)], { fill: sw ? WEISS : OEFFNUNG_FARBE, ebene: "oeffnung" });
      // 108-04 / 124-10: the transom of the fall-protecting fixed lower glazing, in view weight like the frame
      if (o.riegel_m != null && Number.isFinite(o.riegel_m)) linie([sh(s1, o.riegel_m), sh(s2, o.riegel_m)], lg.ansicht, "oeffnung");
      // Musterhaus 15.12.2026: casement posts over the full height, in view weight like the frame
      for (const p of Array.isArray(o.pfosten_m) ? o.pfosten_m : []) {
        if (!(p > 0 && p < o.breite_m)) continue;
        const sp = R.s({ x: o.a.x + ex * (o.u - o.breite_m / 2 + p), z: o.a.z + ez * (o.u - o.breite_m / 2 + p) });
        linie([sh(sp, o.unten_m), sh(sp, o.oben_m)], lg.ansicht, "oeffnung");
      }
    }
  }

  // ---- outside stair: visible from the front and from the sides (not from behind the house)
  if (zeige("shell") && treppe?.noetig && treppeWand) {
    const n = aussenNormale(treppeWand.a, treppeWand.b, fp);
    if (n && zum(n) > -0.3) {
      const bloecke = treppe.koerper.map((b) => {
        const s = b.ecken.map(R.s);
        return { tiefe: b.ecken.reduce((x, q) => x + R.t(q), 0) / b.ecken.length, s0: Math.min(...s), s1: Math.max(...s), u: b.unten_m, o: b.oben_m };
      }).sort((p, q) => p.tiefe - q.tiefe);
      for (const b of bloecke) poly([sh(b.s0, b.u), sh(b.s1, b.u), sh(b.s1, b.o), sh(b.s0, b.o)], { fill: WEISS, ebene: "treppe" });
      if (zeige("labels")) {
        const sMitte = (Math.min(...bloecke.map((b) => b.s0)) + Math.max(...bloecke.map((b) => b.s1))) / 2;
        el.push({ art: "text", x: sMitte, z: Z(bloecke[0].o) - 2.5 * k, text: `${treppe.stufen} ${t("Stg.")} ${(treppe.steigung_m * 100).toFixed(1).replace(".", ",")}/${Math.round(treppe.auftritt_m * 100)}`, groesse_mm: 2.5, ebene: "treppe" });
      }
    }
  }

  // ---- ground: cover everything below the governing ground, then the lines (new solid + thick, existing dashed under a new one)
  const tief = unten - 0.1; // the cover reaches just below the lowest drawn part (no empty band under the drawing)
  if (massgebend) {
    poly([...massgebend.punkte.map((q) => sh(q.s_m, q.h_m)), sh(massgebend.punkte[massgebend.punkte.length - 1].s_m, tief), sh(massgebend.punkte[0].s_m, tief)],
      { fill: WEISS, stroke: "none", breite_mm: 0, ebene: "gelaende" });
    if (prB && prN) {
      for (const f of profilFlaechen(prB.punkte, prN.punkte)) {
        const pts = f.pts.map((q) => sh(q.s_m, q.h_m));
        if (!sw) poly(pts, { fill: f.art === "abtrag" ? ERDBAU_FARBE.abtrag : ERDBAU_FARBE.auftrag, stroke: "none", breite_mm: 0, deckkraft: 0.6, ebene: `erdbau_${f.art}` });
        const spiegel = (/** @type {{x: number, z: number}} */ q) => ({ x: -q.x, z: q.z });
        const striche = f.art === "abtrag" ? schraffur45(pts, 2 * k) : schraffur45(pts.map(spiegel), 2 * k).map(([a, b]) => [spiegel(a), spiegel(b)]);
        for (const [a, b] of striche) linie([a, b], lg.duenn, `erdbau_${f.art}`);
      }
      linie(prB.punkte.map((q) => sh(q.s_m, q.h_m)), lg.duenn, "gelaende_bestand", "4 2");
    }
    linie(massgebend.punkte.map((q) => sh(q.s_m, q.h_m)), lg.schnitt, prN ? "gelaende_neu" : "gelaende_bestand");
  } else {
    poly([sh(von - FASSADE_UEBERSTAND_M, 0), sh(bis + FASSADE_UEBERSTAND_M, 0), sh(bis + FASSADE_UEBERSTAND_M, tief), sh(von - FASSADE_UEBERSTAND_M, tief)], { fill: WEISS, stroke: "none", breite_mm: 0, ebene: "gelaende" });
    linie([sh(von - FASSADE_UEBERSTAND_M, 0), sh(bis + FASSADE_UEBERSTAND_M, 0)], lg.schnitt, "gelaende");
  }

  // ---- W-1118-24: light wells of the facing walls, drawn over the ground cover: the hidden well dashed, the grating at its top heavy
  if (zeige("openings")) {
    for (const ls of Array.isArray(lichtschaechte) ? lichtschaechte : []) {
      if (zum(ls.normale) <= 1e-3) continue;
      const s = ls.aussen.map(R.s);
      const s0 = Math.min(...s), s1 = Math.max(...s);
      if (s1 - s0 < 1e-3) continue;
      poly([sh(s0, ls.boden_m - ls.wand_m), sh(s1, ls.boden_m - ls.wand_m), sh(s1, ls.oben_m), sh(s0, ls.oben_m)], { fill: null, breite_mm: lg.duenn, dash: "2 1", ebene: "lichtschacht" });
      linie([sh(s0, ls.oben_m), sh(s1, ls.oben_m)], lg.schnitt, "lichtschacht");
    }
  }

  // ---- level marks (DIN 1356-1: filled triangle with its tip on the level, value beside it) and the view name
  if (zeige("labels")) {
    const xM = von - FASSADE_UEBERSTAND_M - 2 * k;
    const kote = (/** @type {number} */ h, /** @type {string} */ name) => {
      const d = 1.6 * k;
      poly([{ x: xM, z: Z(h) }, { x: xM - d, z: Z(h) - 2 * d }, { x: xM + d, z: Z(h) - 2 * d }], { fill: STRICH, breite_mm: lg.duenn, ebene: "kote" });
      linie([{ x: xM - 3 * d, z: Z(h) }, { x: xM + 3 * d, z: Z(h) }], lg.duenn, "kote");
      el.push({ art: "text", x: xM - 4 * d, z: Z(h) - 1.2 * d, text: `${koteText(h)} ${name}`.trim(), groesse_mm: 2.5, ausrichtung: "rechts", ebene: "kote" });
    };
    kote(0, "");
    if (dach?.ok && dach.form !== "flach") {
      kote(wandOben, t("Traufe"));
      kote(Math.max(...dach.flaechen.flatMap((/** @type {any} */ f) => f.punkte3d.map((/** @type {any} */ q) => q.y))), dach.form === "pult" ? t("OK Dach") : t("First"));
    } else kote(wandOben + paraH, paraH > 0 ? t("OK Attika") : t("OK Dach"));
    // ground at both outer corners of the facade (what a building application reads off an elevation)
    if (massgebend) {
      const name = prN ? t("Gelände neu") : gelaende?.annahme ? t("Gelände (Höhenmodell, Annahme)") : t("Gelände");
      for (const [s, ausrichtung] of /** @type {Array<[number, string]>} */ ([[von, "rechts"], [bis, "links"]])) {
        const h = bodenBei(s);
        el.push({ art: "text", x: s + (ausrichtung === "links" ? 1 : -1) * 1.5 * k, z: Z(h) + 3.5 * k, text: `${name} ${koteText(h)}`, groesse_mm: 2.5, ausrichtung, ebene: "kote" });
      }
      if (prB && prN) {
        const h = prB.punkte[prB.punkte.length - 1];
        el.push({ art: "text", x: h.s_m + 1 * k, z: Z(h.h_m) - 1.4 * k, text: `${t("Gelände Bestand")} ${koteText(h.h_m)}`, groesse_mm: 2.5, ausrichtung: "links", ebene: "kote" });
      }
    }
    el.push({ art: "text", x: (von + bis) / 2, z: Z(tief) + 8 * k, text: t(ANSICHT_NAMEN[richtung] || ANSICHT_NAMEN.sued), groesse_mm: 3.5, ebene: "titel" });
  }

  // extent: text estimated as 0.55 × font size per character (the rule of schnittGrafik)
  /** @type {{x0: number, z0: number, x1: number, z1: number}|null} */
  let bbox = null;
  for (const e of el) {
    let pts;
    if (e.art === "poly") pts = e.pts;
    else {
      const w = String(e.text).length * 0.55 * e.groesse_mm * k;
      const xa = e.ausrichtung === "rechts" ? e.x - w : e.ausrichtung === "links" ? e.x : e.x - w / 2;
      pts = [{ x: xa, z: e.z - e.groesse_mm * k }, { x: xa + w, z: e.z }];
    }
    for (const p of pts) {
      if (!bbox) bbox = { x0: p.x, z0: p.z, x1: p.x, z1: p.z };
      else { bbox.x0 = Math.min(bbox.x0, p.x); bbox.z0 = Math.min(bbox.z0, p.z); bbox.x1 = Math.max(bbox.x1, p.x); bbox.z1 = Math.max(bbox.z1, p.z); }
    }
  }
  return { elemente: el, bbox, markiert: [] };
}
