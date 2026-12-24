// Vector floor plan at TRUE scale (phase 97-09). Before, "Aktuellen Plan als PDF" rasterised the
// screen SVG to PNG and stretched it to the sheet while printing "Maßstab 1:100" — the printed
// scale was not true (a real risk: somebody measures off the paper). Now the plan is built from
// the model data in metres and drawn as vector paths with pdf-lib at the chosen scale; the sheet
// is the smallest DIN A format the drawing fits on, the title block names lens, scale, format and
// the status legend of the lens.
//
// Line weights after ISO 128-23 / DIN 1356-1, line group 0.5 at 1:100 and 0.7 at 1:50: cut edges
// = group width, visible edges = half, thin lines = quarter (mm on paper).
//
// In:  plan data (model, level, drawn elements already filtered by the lens), lens, hull status.
// Out: planGrafik() / schnittGrafik() (100-01, section with level marks) → primitives in metres;
//      blattLayout() → sheet and origin in mm;
//      vektorPlanPdf() → PDF bytes (Uint8Array). Pure apart from pdf-lib; node-testable.
// 106-11: planGrafik marks the drawn elements of unreleased AI changes (dashed frame OUTSIDE the element + "?", layer
// "ki_vermerk"); vektorPlanPdf prints the model state in the title block, the note "Enthält ungeprüfte KI-Änderungen" in a dashed
// box left of the title block, and the machine-readable state line in the PDF keywords (read back by the plan list). Without a
// state the sheet says "nicht ermittelt" - no option leaves the note out (D-IM-04, @core/lib/zeigen/planStand.js).
// 107-09: with the switch "Wände verschneiden" the studio passes the cleaned layer outlines (`schichtFlaechen` for the plan, from the
// solid cut at the cut height or from the bands; `schnittFlaechen` for the section): a wall with a build-up is then drawn layer by layer
// with the cleaned joints instead of its whole rectangle. Without them the output is unchanged. The PDF waits for the derivation
// (the studio awaits it before calling), so the same sheet never depends on the moment of the export.
// 107-12: the view state (`ansicht` = {strukturdarstellung, optionen, regeln} of a saved view, @core/lib/plan/ansichtszustand.js) adds
// the structure display (layers hidden by function, the reference line unchanged), the graphic rules (elementDarstellung; status wins
// in renovation lenses), the opening symbols on their own layer "oeffnung" (DXF A_OEFFNUNG; door swing, window and penetration
// symbols switchable) and the material hatch. Without `ansicht` the output is byte-identical to before. The line group comes from
// detailgradFuer (one level-of-detail function). vektorPlanPdf prints the note of a fallback to the bands (`ableitungsVermerk`).
// 115-04 (D-115-13): `blattDrehung` of planGrafik = sheet orientation of the floor plan output (0 | 90 | 180 | 270 degrees
// counter-clockwise as seen, @core/lib/plan/planDrehung.js) — an OWN setting of the output, independent of the screen rotation. The
// primitives are turned about the model origin, texts keep their anchor and stay upright, hatches keep 45° on the sheet, the AI marks
// are framed in the sheet frame, and a north arrow (layer "nordpfeil") is added so a turned sheet says where north is. With 0 /
// without it the output is byte-identical to before (no north arrow, no extra field). The section is never turned.
// W-1118-21: `massketten` of planGrafik adds the dimension chains of the storey (planMassketten.js: openings, wall positions and
// overall length per facade, clear room dimensions) on layer "bemassung", derived from the same walls, openings and rooms the sheet
// draws; the result then carries `kettenPruefung` (pieces add up to the overall length as printed). plansatzPdf() puts several
// sheets (floor plans, sections) into ONE PDF, each drawn by the same page routine as the single sheet. Without `massketten` the
// output of planGrafik and vektorPlanPdf is byte-identical to before.
// 115-10: D-115-44 — every element shown with the status Abbruch gets the crosses of the demolition line "x — x — x" on its outline
// (layer "abbruch", DXF A_ABBRUCH; @core/lib/plan/abbruchLinie.js), in the floor plan and in the section; the legend swatch of
// Abbruch carries a cross. D-115-42 — `planart` of vektorPlanPdf / plansatzPdf (planart.js planartKopf) adds the plan-type block
// (title per plan type, its fields, signature boxes, stamp area) stacked on the title block; without it the sheet is unchanged.
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { wandGeometrie, huellSchnittWaende, ugSchnittWaende, schnittErsetzt, modellImSchnitt } from "@core/lib/bauteil/referenz.js";
import { dachSchnittLinieImRahmen, dachAnsichtImSchnitt, dachFalllinienImSchnitt, wandOberkanteUnterDach, GLOBAL_DACH_DICKE_M, umrissSpanneBeiZ } from "@core/lib/bauteil/dachGeometrie.js"; // 108-01: roof triangle in the section
import { schnittRahmen, schnittRahmenAus, schnittLinieFormen } from "@core/lib/bauteil/schnittRahmen.js"; // 115-08: section position, plan section lines; 108-02: collar-beam floor
import { deckenLage, geschosshoehe, elevationOf } from "@core/lib/bauteil/hoehen.js"; // 107-02: slab thickness and side from the slab (default 0.25 m standing on its plane)
import { treppePlan } from "@core/lib/plan/treppePlan.js";
import { treppenImSchnitt } from "@core/lib/plan/treppeSchnitt.js"; // 115-13 part 2: stairs in the section // 108-06 / 115-13: stair symbol of every type (+ railing) on the sheet
import { gaubeBerechnen, gaubeImSchnitt, gaubeDachLinien, gaubenPfosten } from "@core/lib/bauteil/gauben.js"; // 108-13: dormer outline in the top storey; 2.3: dormer in the section
import { dachgeschossHoehen, dachgeschossHoehenLinien, hoehenLinienAnker, hoehenLinienText } from "@core/lib/bauteil/hoehenLinien.js"; // 124-12: lines of clear height in the attic
import { vordachBerechnen, vordachImSchnitt } from "@core/lib/bauteil/vordach.js"; // W-1118-29: canopy outline in its storey and in the section
import { kaminImGeschoss, kaminGrundriss } from "@core/lib/bauteil/kamin.js"; // W-1118-07: chimney shaft in the plan
import { lichtschachtGrundriss, lichtschachtImSchnitt } from "@core/lib/bauteil/lichtschacht.js"; // W-1118-24: light well of a basement window
import { wandUnterSchnitt } from "@core/lib/bauteil/vorwand.js"; // W-1118-08: low walls as view lines
import { tuerSymbol, tuerFelder } from "@core/lib/plan/tuerSymbol.js"; // 108-05: one door symbol for screen, PDF and DXF
import { planDarstellung, schraffur45 } from "@core/lib/plan/brillen.js";
import { profilFlaechen, profilAussen, ERDBAU_FARBE } from "@core/lib/massing/gelaendeEbenen.js"; // 108-10: cut and fill areas between two terrain profiles
import { statusFarbe, STATUS_DARSTELLUNG } from "@core/lib/plan/statusDarstellung.js";
import { bauteilGuid } from "@core/lib/bauteil/steckbrief.js";
import { VERMERK_DRUCK, markenRahmen, modellstandMetadaten, modellstandText, vermerkZeilen } from "@core/lib/zeigen/planStand.js";
import { oeffnungGuid } from "@core/lib/zeigen/aenderungen.js";
import { huellwandGuid } from "./bauteilInfo.js";
import { detailgradFuer } from "@core/lib/plan/massstab.js";
import { oeffnungsMasse, oeffnungsTyp, oeffnungMitte_m } from "@core/lib/bauteil/oeffnungen.js";
import { istFestverglasungUnten } from "@core/lib/bauteil/verglasung.js"; // 124-10: plan mark of the fixed lower glazing on PDF/DXF
import { globaleTraufhoehe_m } from "@core/lib/bauteil/ebenen.js"; // 108-02: the one eaves height
import { autoEnvOpenings, regelOeffnungenFuerPlan } from "@core/lib/bauteil/regelOeffnungen.js"; // 108-04: the one list of rule openings
import { oeffnungenImSchnitt, pfostenListe } from "@core/lib/bauteil/huellOeffnungen.js"; // 108-04: openings of the back wall in the section
import { baenderNachStruktur, darstellungsWerte, elementDarstellung, optionenFuer, schichtSichtbar, schnittGruppenNachStruktur, wandFunktionen, wandSchichtStreifen } from "@core/lib/plan/ansichtszustand.js";
import { schnittMassInhalt, schnittMassLayout, koteText } from "./schnittMasse.js"; // 115-02: one layout of the section dimensions for screen and sheet
import { normiereDrehung, drehePunkt, drehePunktZurueck, nordRichtung } from "@core/lib/plan/planDrehung.js"; // 115-04: sheet orientation
import { planKetten, kettenElemente, kettenPruefung } from "./planMassketten.js"; // W-1118-21: dimension chains of the floor plan sheet
import { istAbbruch, abbruchKreuzeImMassstab, ABBRUCH_KREUZ_MM } from "@core/lib/plan/abbruchLinie.js"; // D-115-44: demolition line x — x — x
import { bueroZeile, bueroName, bueroTitel } from "@core/lib/bueroProfil.js";
import { planartHoehe_mm, signaturZusatz } from "@core/lib/plan/planart.js"; // D-115-42: plan-type block above the title block
import { wandZuege } from "@core/lib/bauteil/wandZuege.js";
import { innenwaendeImSchnitt } from "@core/lib/plan/innenwandSchnitt.js"; // Musterhaus review 15.12.2026: drawn walls in the section // Musterhaus review 15.12.2026: joined wall runs (L / T / X) of plain walls

export { koteText }; // 115-02: moved to schnittMasse.js (the screen section uses it too); still exported here for its readers

/** 1 mm in PDF points. */
const PT = 72 / 25.4;
/**
 * DIN EN ISO 216 sheets in mm (landscape: width ≥ height).
 * @type {ReadonlyArray<[string, number, number]>}
 */
export const BLAETTER = Object.freeze([["A3", 420, 297], ["A2", 594, 420], ["A1", 841, 594], ["A0", 1189, 841]]);
/**
 * Sheet margin (DIN 824 fold edge 20 mm left, 10 mm elsewhere) and title block height in mm [ASSUMED].
 * 106-11 review: the row "Modellstand" fits into the old 46 mm (seven rows of 5 mm above the status legend instead of six of
 * 5.5 mm), so the free drawing height and with it the sheet format chosen by blattLayout stay as before 106-11.
 */
const RAND = { links: 20, sonst: 10, kopfH: 46, kopfB: 180 };
/** Row pitch of the title block in mm (106-11 review: 5.5 -> 5 for the seventh row). */
const KOPF_ZEILE_MM = 5;
/** 106-11: gap between a drawn element and its AI mark, mm on paper [ASSUMED: clear of the poché and the cut line]. */
const MARKE_ABSTAND_MM = 1.5;
/**
 * 115-04: north arrow of a turned sheet, mm on paper [ASSUMED: readable at arm's length, the proportions of the screen arrow
 * (BimPlan2D NorthArrow 14 × 8 units)]: length tip → tail, half width, gap to the drawing, letter height (DIN 6776-1 series).
 */
const NORDPFEIL_MM = Object.freeze({ laenge: 8, halbBreite: 2.3, abstand: 6, schrift: 2.5 });

/**
 * Line widths in mm on paper for a scale (ISO 128-23 line groups) — since 107-12 read from the one level-of-detail function
 * (detailgradFuer: 0.5 up to 1:100, 0.7 at 1:50, 1.0 at 1:20).
 * @param {number} massstab denominator
 * @returns {{schnitt: number, ansicht: number, duenn: number}}
 */
export function linienGruppe(massstab) {
  return detailgradFuer(massstab).linienGruppe;
}

/** Wall as a four-point polygon (m), same geometry as the screen plan (BimPlan2D wallRectXZ) — 107-01: one derivation in @core. */
function wandPolygon(w) {
  return wandGeometrie(w).polygon;
}

/** Poché of a cut wall without status (architects' plan: dark grey, not black). */
const POCHE = "#3f3f46";

/**
 * Plan primitives in metres for one storey.
 * @param {{model: any, level: number, customWalls?: any[], customColumns?: any[], customSlabs?: any[], customRoofs?: any[], customZones?: any[], customWindows?: any[], envOpenings?: any[], brille?: any, huelleStatus?: string|null, massstab?: number, sw?: boolean, layerVis?: Record<string, boolean>|null, werkstattWaende?: any[]|null, kiMarken?: {guids: ReadonlyArray<string>, projektId?: string|number|null}|null, schichtFlaechen?: Map<string, {baender: Array<{schicht?: number, ringe: Array<Array<{x: number, z: number}>>}>}>|null, ansicht?: {strukturdarstellung?: string, optionen?: Partial<Record<string, boolean>>|null, regeln?: any[]|null}|null, eingang?: object|null, autoFenster?: {aus?: boolean, kanten?: Record<string, boolean>}|null, autoOpenings?: any[]|null, customStairs?: any[], gauben?: any[], vordaecher?: any[], dach?: any, geschosse?: any, blattDrehung?: number, massketten?: boolean, kamin?: import("@core/lib/bauteil/kamin.js").KaminElement|null, schnittHoehe?: number, lichtschaechte?: Array<import("@core/lib/bauteil/lichtschacht.js").LichtschachtKoerper>|null, moebel?: {koerper?: Array<Array<{x: number, z: number}>>, flaechen?: Array<Array<{x: number, z: number}>>}|null, schnittLinien?: import("@core/lib/bauteil/schnittRahmen.js").SchnittLinienFeld|null}} e
 *   kamin (W-1118-07): chimney element (bauteil/kamin.js kaminElement) drawn in every storey it passes; schnittHoehe (W-1118-08): cut
 *   height above the storey floor in m (default 1.10) — a drawn wall ending below it is drawn as a view line (also without the argument). kamin absent = no chimney.
 *   moebel (W-1118-11): {koerper, flaechen} outlines in m of this storey (moebelBewegung.blattMoebel) — bodies on layer "moebel"
 *   (switch "moebel"), movement areas on layer "bewegungsflaeche" (switch "bewegung"); absent = none (byte-identical output).
 *   lichtschaechte (W-1118-24): built light wells (lichtschacht.lichtschachtKoerper) — drawn in the storey of their window (ebene
 *   "lichtschacht", DXF A_LICHTSCHACHT); absent = none (byte-identical output).
 *   massketten (W-1118-21): true adds the dimension chains (layer "bemassung", switch "dimensions"); the result then carries
 *   `kettenPruefung`. false / absent = the output as before
 *   blattDrehung (115-04): sheet orientation in degrees counter-clockwise as seen (0 | 90 | 180 | 270, other values rounded to a
 *   quarter turn) — the drawing is turned about the model origin, texts stay upright, a north arrow is added (layer "nordpfeil");
 *   the result then carries `blattDrehung`. 0 / absent = the output as before (byte-identical, no such field)
 *   autoFenster (108-04, part): stored switch of the rule windows ({aus, kanten}; null = the rule of before)
 *   eingang (108-01): the effective automatic entrance of the studio or null when it is off (no door symbol); undefined = the default
 *   autoOpenings (108-04): the rule openings of the studio (autoEnvOpenings, the list of 3D/IFC); null = computed from the same inputs
 *   (regelOeffnungenFuerPlan). The entrance is drawn at its position and width (before: fixed at the middle of the first wall, 1.0 m)
 * layerVis: the plan's layer switches (BitBimStudio DEFAULT_LAYERS ids; missing = visible) — the
 * export prints what the screen shows (before 22.10.2026 a hidden layer was printed anyway).
 * werkstattWaende: workshop walls ({a, b, dicke_m, level, huelle, status}); drawn like on screen
 * (BimPlan2D) — only those with a decided status, never the hull.
 * Every element carries `ebene` (104-06, additive): the drawing layer it belongs to —
 * "wand" | "stuetze" | "decke" | "dach" | "schraffur" | "raum_text" | "ki_vermerk" (106-11) | "lichte_hoehe" (124-12) — read by the DXF export.
 * schichtFlaechen (107-09): Map wall key ("env:<level>:<edge>", "cw:<_idx>") → {baender: [{ringe}]} cleaned layer outlines in m; a wall with an
 * entry is drawn as its layer outlines (poché per layer), without one as before.
 * ansicht (107-12): {strukturdarstellung, optionen, regeln} of the view (ansichtszustand.js); null = the plan as before 107-12.
 * schnittLinien (115-08): the stored section lines (model field `schnittLinien`, {} = both through the origin) — A-A and B-B drawn after
 * DIN 1356-1 at their position (ebene "schnittlinie" / "schnittlinie_marke"); null = no section lines (byte-identical).
 * kiMarken (106-11): GUIDs of elements touched by unreleased AI changes and the project of the derived GUIDs (bauteilGuid, the
 * same derivation as the IFC export and the change tools); every DRAWN element among them gets a dashed frame
 * MARKE_ABSTAND_MM outside its outline plus a "?" (form, not colour alone). 106-11 review: hull walls are marked too (GUID like
 * the selection, huellwandGuid), and a changed opening (customWindows / envOpenings, GUID like the change tools, oeffnungGuid)
 * marks its DRAWN host wall - openings themselves are not drawn on the sheet. Workshop walls have no GUID (the change tools cannot
 * target them) and are not marked; the note says "m von n markiert".
 * @returns {{elemente: Array<{art: 'poly', pts: Array<{x: number, z: number}>, fill: string|null, stroke: string, breite_mm: number, dash?: string, deckkraft?: number, offen?: boolean, ebene?: string, guid?: string} | {art: 'text', x: number, z: number, text: string, groesse_mm: number, ebene?: string, ausrichtung?: 'links'|'rechts', drehung_grad?: number, guid?: string, farbe?: string}>, bbox: {x0: number, z0: number, x1: number, z1: number}|null, markiert?: string[], blattDrehung?: number, kettenPruefung?: Array<{bezug: string, art: string, summe_m: number, gesamt_m: number, ok: boolean}>}}
 *   markiert: GUIDs that got a mark on this sheet (106-11); farbe: text colour (hex), default dark grey; blattDrehung (115-04): the
 *   sheet orientation the primitives are turned by, only present when it is not 0 (the DXF comment names it).
 */
export function planGrafik({ model, level, customWalls = [], customColumns = [], customSlabs = [], customRoofs = [], customZones = [], customWindows = [], envOpenings = [], brille = null, huelleStatus = null, massstab = 100, sw = false, layerVis = null, werkstattWaende = null, kiMarken = null, schichtFlaechen = null, ansicht = null, eingang = undefined, autoFenster = null, autoOpenings = null, customStairs = [], gauben = [], vordaecher = [], dach = null, geschosse = null, blattDrehung = 0, massketten = false, kamin = null, schnittHoehe = undefined, lichtschaechte = null, moebel = null, schnittLinien = null }) {
  const lg = linienGruppe(massstab);
  // 115-04: sheet orientation. Everything below is built in the MODEL frame as before and turned once at the end (one place);
  // only the hatches are computed in the sheet frame (schraffur) so they keep 45° on the turned sheet.
  const blatt = normiereDrehung(blattDrehung);
  /** 45° hatch of a convex polygon as seen on the sheet: for a turned sheet hatched in the sheet frame and brought back into the model frame. */
  const schraffur = (/** @type {Array<{x: number, z: number}>} */ pts, /** @type {number} */ abstand) => (blatt
    ? schraffur45(pts.map((q) => drehePunkt(q, blatt)), abstand).map(([a, b]) => /** @type {[{x: number, z: number}, {x: number, z: number}]} */ ([drehePunktZurueck(a, blatt), drehePunktZurueck(b, blatt)]))
    : schraffur45(pts, abstand));
  // 107-12: view state — structure display, options (opening symbols, hatches), graphic rules; all inert without `ansicht`
  const dg = detailgradFuer(massstab, brille);
  const sd = ansicht?.strukturdarstellung || "gesamt";
  const opt = ansicht ? optionenFuer(dg, ansicht.optionen) : null;
  const regeln = Array.isArray(ansicht?.regeln) && ansicht.regeln.length ? ansicht.regeln : null;
  // composite walls are drawn layer by layer when the view filters layers or hatches materials (else one rectangle as before)
  const streifenModus = !!ansicht && (sd !== "gesamt" || !!opt?.schraffurMaterial);
  // Same layer mapping as BimPlan2D: shell = hull walls + slabs, attika = roofs, walls = drawn and
  // workshop walls, columns, zones = room labels.
  const zeige = (/** @type {string} */ id) => !layerVis || layerVis[id] !== false;
  /** @type {any[]} */
  const el = [];
  const auf = (arr) => (Array.isArray(arr) ? arr : []).filter((x) => (x.level || 0) === level);
  // 107-12: with rules the look goes through elementDarstellung (first matching rule; the status wins in renovation lenses)
  const aussehen = (/** @type {string|null|undefined} */ status, /** @type {Record<string, any>|null} */ werte, fill = POCHE) =>
    /** @type {any} */ (regeln && werte ? elementDarstellung(brille, { ...werte, status }, regeln, { sw, standard: { fill, stroke: "#18181b" } }) : planDarstellung(brille, status, { sw }));
  const poly = (pts, status, { schnitt = true, fill = POCHE, ebene = "wand", werte = /** @type {Record<string, any>|null} */ (null) } = {}) => {
    const lk = aussehen(status, werte, fill);
    el.push({ art: "poly", pts, fill: lk?.leer ? null : lk ? lk.fill : fill, stroke: lk ? lk.stroke : "#18181b", breite_mm: lk?.breite_mm ?? (schnitt ? lg.schnitt : lg.ansicht), dash: lk?.dash, deckkraft: lk?.opacity ?? 1, ebene });
    // 97-04b: S/W new build — 45° hatch, 2 mm apart on paper [ASSUMED usual spacing]. 107-12: switchable (optionen.schraffurStatus).
    if (lk?.schraffur && opt?.schraffurStatus !== false) for (const [p, q] of schraffur(pts, (2 * massstab) / 1000)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "schraffur" });
    // D-115-44: demolition "x — x — x" — crosses on the outline of every element shown with the status Abbruch (layer "abbruch")
    if (lk && istAbbruch(status)) for (const [p, q] of abbruchKreuzeImMassstab(pts, massstab)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: lk.stroke, breite_mm: lg.duenn, deckkraft: lk.opacity ?? 1, offen: true, ebene: "abbruch" });
  };
  // 106-11: marks of unreleased AI changes - collected while drawing, drawn last (on top of everything)
  const markGuids = new Set((kiMarken?.guids || []).map(String));
  /** @type {Array<{guid: string, pts: Array<{x: number, z: number}>}>} */
  const marken = [];
  const merkeGuid = (/** @type {string} */ g, /** @type {Array<{x: number, z: number}>} */ pts) => { if (markGuids.has(g)) marken.push({ guid: g, pts }); };
  const merke = (/** @type {string} */ quelle, /** @type {any} */ e, /** @type {Array<{x: number, z: number}>} */ pts) => {
    if (markGuids.size) merkeGuid(bauteilGuid(kiMarken?.projektId ?? null, quelle, e), pts);
  };
  // drawn host walls of this storey: hull "env:<level>:<edge>" and drawn walls "cw:<_idx>" -> outline (marks of openings)
  /** @type {Map<string, Array<{x: number, z: number}>>} */
  const wirte = new Map();
  if (zeige("shell")) for (const s of auf(customSlabs)) if (s.points?.length >= 3) { el.push({ art: "poly", pts: s.points, fill: null, stroke: "#71717a", breite_mm: lg.duenn, dash: "4 2", ebene: "decke" }); merke("customSlabs", s, s.points); }
  if (zeige("attika")) for (const r of auf(customRoofs)) if (r.points?.length >= 3) { el.push({ art: "poly", pts: r.points, fill: null, stroke: "#71717a", breite_mm: lg.duenn, dash: "6 2 1 2", ebene: "dach" }); merke("customRoofs", r, r.points); }
  // 108-06: stair symbol (plan/treppeSymbol.js) — this storey's flights seen from below the section plane, the storey below's upper part
  // through the slab opening (ebene "treppe", DXF A_TREPPE). Arrow = line + two short strokes, circle = 12-gon (the sheet has no circle primitive).
  if (zeige("walls")) {
    const symbolTeile = (/** @type {any[]} */ teile) => {
      for (const s of teile) {
        const strich = s.gewicht === "ansicht" ? lg.ansicht : lg.duenn;
        const dash = s.strich === "gestrichelt" ? "3 2" : undefined;
        if (s.art === "linie") el.push({ art: "poly", pts: s.pts, fill: null, stroke: "#18181b", breite_mm: strich, dash, offen: true, ebene: "treppe" });
        else if (s.art === "poly") el.push({ art: "poly", pts: s.pts, fill: null, stroke: "#18181b", breite_mm: strich, dash, ebene: "treppe" });
        else if (s.art === "kreis") { const c = s.pts[0], r = s.radius_m || 0.1; el.push({ art: "poly", pts: Array.from({ length: 12 }, (_, i) => ({ x: c.x + r * Math.cos((i / 12) * 2 * Math.PI), z: c.z + r * Math.sin((i / 12) * 2 * Math.PI) })), fill: null, stroke: "#18181b", breite_mm: lg.duenn, ebene: "treppe" }); }
        else if (s.art === "pfeil") {
          const [a, b] = s.pts; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L; const k = 0.25;
          el.push({ art: "poly", pts: [a, b], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "treppe" });
          el.push({ art: "poly", pts: [{ x: b.x - ux * k - uz * k * 0.5, z: b.z - uz * k + ux * k * 0.5 }, b, { x: b.x - ux * k + uz * k * 0.5, z: b.z - uz * k - ux * k * 0.5 }], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "treppe" });
        } else if (s.art === "text") el.push({ art: "text", x: s.pts[0].x, z: s.pts[0].z, text: s.text, groesse_mm: 2.5, ebene: "treppe" });
      }
    };
    for (const t of Array.isArray(customStairs) ? customStairs : []) {
      // 115-13 part 2: every stair type and its railing — the same helper as the screen plan (BimPlan2D)
      const plan = treppePlan(t, model, level, geschosse);
      if (!plan) continue;
      symbolTeile(plan.teile);
      merke("customStairs", t, plan.umriss);
    }
  }
  // 108-13: dormers in the plan of the top storey — outline front → dormer ridge (dashed, above the section plane), the front as a line, the
  // window as a double line on the front (ebene "gaube", DXF A_GAUBE); only with the global roof handed in (`dach`)
  if (zeige("attika") && dach && Array.isArray(gauben) && gauben.length) {
    const oben = Math.max(0, ...(model.storeys || []).map((s) => Number(s.level)).filter((l) => Number.isFinite(l) && l >= 0));
    if (level === oben) for (const g of gauben) {
      const erg = gaubeBerechnen(g, model, dach, geschosse);
      if (!erg.ok) continue;
      // 108-13d: outline, ridge and valleys from gaubeDachLinien (cross gable: pentagon up to its ridge end; shed: grundriss), dashed —
      // ridge and valleys on their own layers (DXF A_GAUBE_FIRST / A_GAUBE_KEHLE)
      const dl = gaubeDachLinien(erg);
      el.push({ art: "poly", pts: dl.umriss, fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "3 2", ebene: "gaube" });
      for (const pts of dl.first) el.push({ art: "poly", pts, fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "3 2", offen: true, ebene: "gaube_first" });
      for (const pts of dl.kehlen) el.push({ art: "poly", pts, fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "3 2", offen: true, ebene: "gaube_kehle" });
      // 2.3 / W-1118-05: the front lies above the cut plane as well — dashed like the outline (DIN 1356-1), in the heavier weight
      el.push({ art: "poly", pts: erg.frontLinie, fill: null, stroke: "#18181b", breite_mm: lg.ansicht, dash: "3 2", offen: true, ebene: "gaube" });
      // a flush dormer's window in the knee wall is drawn as the hull opening (envOpenings incl. gaubenHuellOeffnungen), not twice
      if (erg.fenster && !erg.fenster.kniestock) el.push({ art: "poly", pts: erg.fenster.punkte3d.slice(0, 2).map((p) => ({ x: p.x, z: p.z })), fill: null, stroke: "#18181b", breite_mm: lg.schnitt, offen: true, ebene: "gaube" });
      // Musterhaus 15.12.2026: casement posts of that window as short marks across it
      if (erg.fenster && !erg.fenster.kniestock) for (const [a, b] of gaubenPfosten(erg.fenster, 0.08)) el.push({ art: "poly", pts: [a, b], fill: null, stroke: "#18181b", breite_mm: lg.ansicht, offen: true, ebene: "gaube" });
      merke("gauben", g, erg.grundriss);
    }
  }
  // W-1118-29: canopies in the plan of their storey — the plate outline dashed (it hangs above the section plane), ebene "vordach"
  // (DXF A_VORDACH). Drawn with the hull ("shell"), independent of the roof.
  if (zeige("shell") && Array.isArray(vordaecher) && vordaecher.length) {
    for (const v of vordaecher) {
      const erg = vordachBerechnen(v, model, geschosse);
      if (!erg.ok || erg.level !== level) continue;
      el.push({ art: "poly", pts: erg.grundriss, fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "3 2", ebene: "vordach" });
      merke("vordaecher", v, erg.grundriss);
    }
  }
  // 124-12 (W-1118-06, D-115-23): lines of clear height 1.00 / 2.00 m in the attic (top storey with a knee wall under the pitched
  // global roof), from the roof planes, interrupted inside the dormer outlines; dashed with the label "2.00 m L.H." on the longest
  // piece (ebene "lichte_hoehe", DXF A_LICHTE_HOEHE). Same switch as the roof ("attika"). Without an attic nothing is added.
  if (zeige("attika") && dach) {
    const dgH = dachgeschossHoehen({ model, dach, gauben, geschosse });
    if (dgH && dgH.level === level) for (const l of dachgeschossHoehenLinien(dgH)) {
      for (const s of l.segmente) el.push({ art: "poly", pts: [s[0], s[1]], fill: null, stroke: "#52525b", breite_mm: lg.duenn, dash: "4 2", offen: true, ebene: "lichte_hoehe" });
      const a = hoehenLinienAnker(l.segmente);
      // text sits 1.5 mm on paper beside the line [ASSUMED: clear of the dash], upright on the sheet like the stair texts
      if (a) el.push({ art: "text", x: a.x, z: a.z - (1.5 * massstab) / 1000, text: hoehenLinienText(l.hoehe_m), groesse_mm: 2.5, ebene: "lichte_hoehe" });
    }
  }
  /**
   * 107-09: the cleaned layer outlines of a wall key drawn as poché, true when at least one ring was drawn (then its rectangle is not
   * drawn). An entry without a ring (review 107-09) keeps the rectangle — a wall never vanishes from the sheet.
   */
  const verschnitten = (/** @type {string} */ k, /** @type {string|null|undefined} */ status, /** @type {any} */ w = null, /** @type {Record<string, any>|null} */ werte = null) => {
    const vf = schichtFlaechen?.get(k);
    if (!vf) return false;
    // 107-12: the structure display filters the material groups of the solid cut by the same rule as the strips (function per layer)
    if (sd !== "gesamt" && w && vf.baender.some((b) => b.ringe.some((r) => r.length >= 3))) {
      for (const b of baenderNachStruktur(vf.baender, wandFunktionen(w), sd, werte?.tragend ?? true)) for (const r of b.ringe) if (r.length >= 3) poly(r, status, { werte });
      return true; // every layer filtered out: the wall is hidden on purpose, its rectangle is not drawn either
    }
    let gezeichnet = 0;
    for (const b of vf.baender) for (const r of b.ringe) if (r.length >= 3) { poly(r, status, { werte }); gezeichnet += 1; }
    return gezeichnet > 0;
  };
  /**
   * 107-12: visible depth of a wall under the structure display, across the wall relative to its body centre line (m): undefined =
   * the whole thickness, null = the wall is hidden, [von, bis] = the span of the visible strips. Opening symbols are cut only there,
   * so a formwork plan shows the openings in the core, not hanging over the hidden layers.
   */
  /** @type {Map<string, [number, number]|null|undefined>} */
  const sichtbareTiefe = new Map();
  /** @returns {[number, number]|null|undefined} */
  const tiefeSichtbar = (/** @type {any} */ w, /** @type {boolean} */ tragend) => {
    if (sd === "gesamt") return undefined;
    const streifen = wandSchichtStreifen(w);
    if (!streifen) return wandFunktionen(w).some((f) => schichtSichtbar(f, sd, tragend)) ? undefined : null;
    const sichtbar = baenderNachStruktur(streifen, streifen.map((x) => x.funktion), sd, tragend);
    if (!sichtbar.length) return null;
    const vo = wandGeometrie(w).versatz_m;
    return /** @type {[number, number]} */ ([Math.min(...sichtbar.map((b) => b.innen_m)) - vo, Math.max(...sichtbar.map((b) => b.aussen_m)) - vo]);
  };
  /**
   * 107-12: a wall under the view state — strips filtered by the structure display (reference line and offsets unchanged), material
   * hatch per strip; a wall without composite is one layer and is kept when any of its layer functions stays visible.
   */
  const wandMitAnsicht = (/** @type {any} */ w, /** @type {string} */ k, /** @type {string|null|undefined} */ status, /** @type {Record<string, any>} */ werte) => {
    sichtbareTiefe.set(k, tiefeSichtbar(w, werte.tragend));
    if (verschnitten(k, status, w, werte)) return;
    const streifen = streifenModus ? wandSchichtStreifen(w) : null;
    if (!streifen) {
      if (sd === "gesamt" || wandFunktionen(w).some((f) => schichtSichtbar(f, sd, werte.tragend))) zugWaende.push({ w, k, status, werte });
      return;
    }
    for (const b of baenderNachStruktur(streifen, streifen.map((x) => x.funktion), sd, werte.tragend)) {
      poly(b.pts, status, { werte });
      // material hatch (DIN ISO 128-50, simplified to 45° lines 2 mm apart on paper [ASSUMED]); strips are convex four-point polygons
      if (opt?.schraffurMaterial && b.hatch && b.hatch !== "none") for (const [p, q] of schraffur(b.pts, (2 * massstab) / 1000)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "schraffur" });
    }
  };
  /** @type {Map<string, any>} 107-12: host wall records of this storey (opening symbols) */
  const wandJe = new Map();
  /** @type {Map<string, Array<{mitte_u: number, breite: number, pfosten?: number[]}>>} W-1118-21: the openings DRAWN per wall (the chains measure these; Musterhaus 15.12.2026: + casement posts) */
  const gezeichneteOeffnungen = new Map();
  /**
   * Musterhaus review 15.12.2026: plain walls (no build-up, no cleaned layers) are collected and drawn as joined runs (wandZuege.js): one
   * fill per wall (its body, ends extended into the joint) without an outline on layer "wand", then one outline per run of walls with
   * the same look on layer "wand_umriss" (DXF A_WAND) — an L corner without the notch of d/2, no line of
   * one wall inside another at a T or X joint. Drawn once after the wall loops, before the openings cut the poché.
   * @type {Array<{w: any, k: string, status: string|null|undefined, werte: Record<string, any>|null}>}
   */
  const zugWaende = [];
  const zuegeZeichnen = () => {
    if (!zugWaende.length) return;
    const look = new Map(zugWaende.map((z) => [z.k, aussehen(z.status, z.werte)]));
    const schluessel = (/** @type {any} */ lk) => JSON.stringify(lk ? [lk.leer, lk.fill, lk.stroke, lk.breite_mm, lk.dash, lk.opacity, lk.schraffur] : null);
    const { koerper, ringe } = wandZuege(zugWaende.map((z) => ({ schluessel: z.k, wand: z.w, gruppe: schluessel(look.get(z.k)) + (istAbbruch(z.status) ? "|abbruch" : "") })));
    for (const z of zugWaende) {
      const lk = look.get(z.k);
      for (const t of [koerper.get(z.k) || wandPolygon(z.w)]) {
        // an empty look (outline only) keeps its element without a fill: one element per wall on layer "wand" in every look
        el.push({ art: "poly", pts: t, fill: lk?.leer ? null : lk ? lk.fill : POCHE, stroke: null, breite_mm: 0, deckkraft: lk?.opacity ?? 1, ebene: "wand" });
        if (!lk?.leer && lk?.schraffur && opt?.schraffurStatus !== false) for (const [p, q] of schraffur(t, (2 * massstab) / 1000)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "schraffur" });
      }
    }
    const erster = new Map();
    for (const z of zugWaende) { const g = schluessel(look.get(z.k)) + (istAbbruch(z.status) ? "|abbruch" : ""); if (!erster.has(g)) erster.set(g, z); }
    for (const r of ringe) {
      const z = erster.get(r.gruppe), lk = z ? look.get(z.k) : null;
      el.push({ art: "poly", pts: r.pts, fill: null, stroke: lk ? lk.stroke : "#18181b", breite_mm: lk?.breite_mm ?? lg.schnitt, dash: lk?.dash, deckkraft: lk?.opacity ?? 1, ebene: "wand_umriss" });
      if (lk && z && istAbbruch(z.status)) for (const [p, q] of abbruchKreuzeImMassstab(r.pts, massstab)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: lk.stroke, breite_mm: lg.duenn, deckkraft: lk.opacity ?? 1, offen: true, ebene: "abbruch" });
    }
    zugWaende.length = 0;
  };
  if (zeige("shell")) for (const w of (model?.walls || []).filter((w) => w.level === level)) {
    const pts = wandPolygon(w);
    if (ansicht) wandMitAnsicht(w, `env:${w.level}:${w.edge}`, huelleStatus, darstellungsWerte({ ...w, huelle: true }, "wand", { tragend: true }));
    else if (!verschnitten(`env:${w.level}:${w.edge}`, huelleStatus)) zugWaende.push({ w, k: `env:${w.level}:${w.edge}`, status: huelleStatus, werte: null });
    wandJe.set(`env:${w.level}:${w.edge}`, w);
    wirte.set(`env:${w.level}:${w.edge}`, pts);
    if (markGuids.size) merkeGuid(huellwandGuid(kiMarken?.projektId ?? null, w.level, w.edge), pts);
  }
  if (zeige("walls")) {
    for (const w of auf(customWalls)) if (w.a && w.b) {
      const pts = wandPolygon(w);
      // W-1118-08: a pre-wall / shelf wall ending below the cut plane is seen from above — outline in the view weight, no poché
      if (wandUnterSchnitt(w, geschosse ?? undefined, schnittHoehe)) el.push({ art: "poly", pts, fill: null, stroke: "#18181b", breite_mm: lg.ansicht, ebene: "wand" });
      else if (ansicht) wandMitAnsicht(w, `cw:${w._idx}`, w.status, darstellungsWerte(w, "wand"));
      else if (!verschnitten(`cw:${w._idx}`, w.status)) zugWaende.push({ w, k: `cw:${w._idx}`, status: w.status, werte: null });
      merke("customWalls", w, pts); wirte.set(`cw:${w._idx}`, pts); wandJe.set(`cw:${w._idx}`, w);
    }
    for (const w of auf(werkstattWaende)) {
      if (w.huelle || !w.a || !w.b || !planDarstellung(brille, w.status, { sw })) continue;
      const ww = { ...w, thickness: w.dicke_m };
      if (ansicht) wandMitAnsicht(ww, `wt:${w.guid ?? ""}`, w.status, darstellungsWerte(ww, "wand"));
      else zugWaende.push({ w: ww, k: `wt:${w.guid ?? ""}`, status: w.status, werte: null });
    }
    zuegeZeichnen();
    // W-1118-07: the chimney shaft in every storey it passes — body as cut poché, each flue open with its two diagonals (ebene "kamin")
    if (kaminImGeschoss(kamin, level)) {
      const g = kaminGrundriss(/** @type {import("@core/lib/bauteil/kamin.js").KaminElement} */ (kamin));
      el.push({ art: "poly", pts: g.koerper, fill: POCHE, stroke: "#18181b", breite_mm: lg.schnitt, ebene: "kamin" });
      for (const r of g.zuege) {
        el.push({ art: "poly", pts: r, fill: "#ffffff", stroke: "#18181b", breite_mm: lg.duenn, ebene: "kamin" });
        el.push({ art: "poly", pts: [r[0], r[2]], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "kamin" });
        el.push({ art: "poly", pts: [r[1], r[3]], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "kamin" });
      }
    }
    // W-1118-24: light wells of the basement windows of this storey — the three well walls as cut poché (one U-shaped ring), the clear
    // well white with the grating bars
    for (const ls of Array.isArray(lichtschaechte) ? lichtschaechte : []) {
      if (ls.level !== level) continue;
      const g = lichtschachtGrundriss(ls);
      el.push({ art: "poly", pts: g.innen, fill: "#ffffff", stroke: "#18181b", breite_mm: lg.duenn, ebene: "lichtschacht" });
      for (const [p, q] of g.rost) el.push({ art: "poly", pts: [p, q], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "lichtschacht" });
      el.push({ art: "poly", pts: g.koerper, fill: POCHE, stroke: "#18181b", breite_mm: lg.schnitt, ebene: "lichtschacht" });
    }
  }
  zuegeZeichnen(); // hull walls when the drawn walls are switched off
  if (zeige("columns")) for (const c of auf(customColumns)) {
    const h = (c.size || 0.4) / 2;
    const pts = [{ x: c.x - h, z: c.z - h }, { x: c.x + h, z: c.z - h }, { x: c.x + h, z: c.z + h }, { x: c.x - h, z: c.z + h }];
    poly(pts, c.status, { ebene: "stuetze", werte: regeln ? darstellungsWerte(c, "stuetze") : null });
    merke("customColumns", c, pts);
  }
  if (zeige("zones")) for (const z of auf(customZones)) {
    if (!(z.points?.length >= 3)) continue;
    const cx = z.points.reduce((s, p) => s + p.x, 0) / z.points.length, cz = z.points.reduce((s, p) => s + p.z, 0) / z.points.length;
    const a = Math.abs(z.points.reduce((s, p, i) => { const q = z.points[(i + 1) % z.points.length]; return s + (p.x * q.z - q.x * p.z); }, 0) / 2);
    el.push({ art: "text", x: cx, z: cz, text: `${String(z.name || "Raum").replace(/ ·WT$/, "")}  ${a.toFixed(2).replace(".", ",")} m²`, groesse_mm: 2.5, ebene: "raum_text" });
    merke("customZones", z, z.points);
  }
  // W-1118-11: furniture of this storey as thin outlines (layer "moebel", DXF A_MOEBEL, switch "moebel") and the movement area per
  // object as thin dashed rectangles (layer "bewegungsflaeche", DXF A_BEWEGUNGSFLAECHE, switch "bewegung") — the rectangles come from
  // the one core rule (@core/lib/bewegungsflaeche.js via moebelBewegung.blattMoebel). Without `moebel` nothing is added.
  if (moebel) {
    if (zeige("bewegung")) for (const pts of moebel.flaechen || []) el.push({ art: "poly", pts, fill: null, stroke: sw ? "#52525b" : "#15803d", breite_mm: lg.duenn, dash: "2 1", ebene: "bewegungsflaeche" });
    if (zeige("moebel")) for (const pts of moebel.koerper || []) el.push({ art: "poly", pts, fill: null, stroke: "#52525b", breite_mm: lg.duenn, ebene: "moebel" });
  }
  // 107-12 (97-09 rest): opening symbols of the view on their own layer "oeffnung" — rule windows and placed openings of the hull,
  // the entrance door on the ground floor, placed openings of drawn walls; the same positions as the screen plan (BimPlan2D).
  if (opt && zeige("openings")) {
    // 108-05: which side of a hull wall is inside (sign of n · (footprint centroid − wall middle)); drawn walls: +n as before
    const fpC = Array.isArray(model?.footprint) && model.footprint.length >= 3 ? model.footprint.reduce((s, p) => ({ x: s.x + p.x / model.footprint.length, z: s.z + p.z / model.footprint.length }), { x: 0, z: 0 }) : null;
    const innenSeite = (/** @type {any} */ w, /** @type {string} */ k) => {
      if (!fpC || !k.startsWith("env:")) return 1;
      const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, mx = (w.a.x + w.b.x) / 2, mz = (w.a.z + w.b.z) / 2;
      return -dz * (fpC.x - mx) + dx * (fpC.z - mz) >= 0 ? 1 : -1;
    };
    const symbol = (/** @type {any} */ w, /** @type {number} */ mitte_u, /** @type {number} */ breite, /** @type {string} */ art, /** @type {string} */ k, /** @type {any} */ rec = null) => {
      const tiefe = sichtbareTiefe.get(k);
      if (tiefe === null) return; // wall hidden by the structure display: its openings go with it
      // Musterhaus 15.12.2026: casement posts of a window (m from its start), drawn across the wall and measured by the chain
      const pfosten = art === "window" ? pfostenListe(rec?.pfosten_m, breite) : [];
      if (massketten) gezeichneteOeffnungen.set(k, [...(gezeichneteOeffnungen.get(k) || []), { mitte_u, breite, ...(pfosten.length ? { pfosten } : {}) }]);
      const g = wandGeometrie(w);
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
      const dx = (w.b.x - w.a.x) / len, dz = (w.b.z - w.a.z) / len;
      const nx = -dz, nz = dx, vo = g.versatz_m;
      // the symbol spans the visible depth: centre line moved to the middle of the visible strips, half depth = half of their span
      const qm = tiefe ? (tiefe[0] + tiefe[1]) / 2 : 0, hh = tiefe ? (tiefe[1] - tiefe[0]) / 2 : g.dicke_m / 2;
      const cx = w.a.x + dx * mitte_u + nx * (vo + qm), cz = w.a.z + dz * mitte_u + nz * (vo + qm), hw = breite / 2;
      const P = (/** @type {number} */ u, /** @type {number} */ q) => ({ x: cx + dx * u + nx * q, z: cz + dz * u + nz * q });
      // the cut in the wall: white fill over the poché (the DXF leaves openings unfilled, dxfPlaene.js)
      el.push({ art: "poly", pts: [P(-hw, hh), P(hw, hh), P(hw, -hh), P(-hw, -hh)], fill: "#ffffff", stroke: "#18181b", breite_mm: lg.ansicht, ebene: "oeffnung" });
      if (art === "window" && opt.fensterSymbol) el.push({ art: "poly", pts: [P(-hw, 0), P(hw, 0)], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "oeffnung" });
      for (const p of pfosten) el.push({ art: "poly", pts: [P(-hw + p, hh), P(-hw + p, -hh)], fill: null, stroke: "#18181b", breite_mm: lg.ansicht, offen: true, ebene: "oeffnung" });
      // 124-10: fixed lower glazing = a second glass line 4 cm off the axis (same mark as the screen plan, BimPlan2D festSymbol)
      if (art === "window" && opt.fensterSymbol && istFestverglasungUnten(rec)) el.push({ art: "poly", pts: [P(-hw, 0.04), P(hw, 0.04)], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "oeffnung" });
      if (art === "oeffnung" && opt.durchbruchSymbol) {
        // penetration without filling: the crossed rectangle (DIN 1356-1 symbol for an opening through the wall)
        el.push({ art: "poly", pts: [P(-hw, hh), P(hw, -hh)], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "oeffnung" });
        el.push({ art: "poly", pts: [P(-hw, -hh), P(hw, hh)], fill: null, stroke: "#18181b", breite_mm: lg.duenn, offen: true, ebene: "oeffnung" });
      }
      if (art === "door") {
        if (opt.tuerAufschlag && rec?.typeId !== "sliding") {
          // 108-05: DIN 1356-1 symbol from plan/tuerSymbol.js (same as the screen): hinge on the wall face of the swing side, leaf 90°, swing as a
          // 9-point polyline; anschlag/aufschlag from the record (defaults links/innen), two leaves for doubleLeaf
          const sym = tuerSymbol({ breite_m: breite, dicke_m: 2 * hh, ...tuerFelder(rec), innenSeite: innenSeite(w, k), fluegel: rec?.typeId === "doubleLeaf" ? 2 : 1 });
          for (const fl of sym.fluegel) {
            el.push({ art: "poly", pts: [P(fl.drehpunkt.u, fl.drehpunkt.q), P(fl.blattEnde.u, fl.blattEnde.q)], fill: null, stroke: "#18181b", breite_mm: lg.ansicht, offen: true, ebene: "oeffnung" });
            el.push({ art: "poly", pts: fl.bogen.map((p) => P(p.u, p.q)), fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "2 2", offen: true, ebene: "oeffnung" });
          }
        } else if (rec?.typeId === "sliding") el.push({ art: "poly", pts: [P(-hw, 0), P(hw, 0)], fill: null, stroke: "#18181b", breite_mm: lg.ansicht, offen: true, ebene: "oeffnung" });
        // 1:20 (detailgradFuer.zarge): the frame as two small rectangles at the jambs, 5 cm [ASSUMED usual frame depth in the drawing]
        if (dg.zarge) for (const u0 of [-hw, hw - 0.05]) {
          el.push({ art: "poly", pts: [P(u0, hh), P(u0 + 0.05, hh), P(u0 + 0.05, -hh), P(u0, -hh)], fill: null, stroke: "#18181b", breite_mm: lg.duenn, ebene: "oeffnung" });
        }
      }
    };
    // 108-04: rule windows and the entrance from the ONE list (regelOeffnungen.autoEnvOpenings, the list of 3D and IFC): the studio
    // passes it; other callers get it computed here from the same inputs (placed openings with their own width, the switch, the entrance)
    const regel = regelOeffnungenFuerPlan(model, envOpenings, autoOpenings, autoFenster, eingang);
    for (const w of (model?.walls || []).filter((x) => x.level === level && wandJe.has(`env:${x.level}:${x.edge}`))) {
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
      for (const o of regel.filter((r) => r.kind === "window" && r.level === w.level && r.edge === w.edge)) symbol(w, o.u, o.width, "window", `env:${w.level}:${w.edge}`, o);
      for (const e of (Array.isArray(envOpenings) ? envOpenings : []).filter((o) => o.level === level && o.edge === w.edge)) {
        const b = oeffnungsMasse(e).w;
        symbol(w, oeffnungMitte_m(e.u, b, len), b, e.kind === "door" ? "door" : e.kind === "oeffnung" ? "oeffnung" : "window", `env:${w.level}:${w.edge}`, e);
      }
    }
    // entrance door at the position and width of the list (entranceCfg: edge, uRel, width) — 108-04; before it was fixed at the
    // middle of the first wall, 1.0 m wide. 108-01 (D-EFH-04): `eingang` null = the automatic entrance is off, nothing drawn.
    const tuer = regel.find((r) => r.kind === "door" && r.level === level);
    const tuerWand = tuer ? (model?.walls || []).find((x) => x.level === tuer.level && x.edge === tuer.edge) : null;
    if (tuer && tuerWand && wandJe.has(`env:${tuerWand.level}:${tuerWand.edge}`)) symbol(tuerWand, tuer.u, tuer.width, "door", `env:${tuerWand.level}:${tuerWand.edge}`);
    for (const o of Array.isArray(customWindows) ? customWindows : []) {
      const w = wandJe.get(`cw:${o.wallIdx}`);
      if (!w) continue;
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z), b = oeffnungsTyp(o).w;
      symbol(w, oeffnungMitte_m(o.u, b, len), b, o.kind === "door" ? "door" : o.kind === "oeffnung" ? "oeffnung" : "window", `cw:${o.wallIdx}`, o);
    }
  }
  // openings: the mark frames the drawn host wall (an opening of another storey or in a hidden wall gets none)
  if (markGuids.size) {
    for (const [arr, env] of /** @type {Array<[any[], boolean]>} */ ([[customWindows, false], [envOpenings, true]])) {
      for (const o of Array.isArray(arr) ? arr : []) {
        const host = wirte.get(env ? `env:${o.level}:${o.edge}` : `cw:${o.wallIdx}`);
        if (host) merkeGuid(oeffnungGuid(kiMarken?.projektId ?? null, o, env), host);
      }
    }
  }
  const k = massstab / 1000; // metres per mm on paper
  // 115-08 (W-1115-08): the section lines A-A and B-B after DIN 1356-1 at their stored position (schnittRahmen.js, the same frame the
  // section sheet cuts with): thin dash-dot line through, heavy end strokes, arrows in the view direction, the letter at both ends;
  // ebene "schnittlinie" (DXF A_SCHNITTLINIE, dash-dot) and "schnittlinie_marke" (ends, arrows, letters). Sizes in mm on paper [ASSUMED: end stroke 8 mm, arrow 6 mm, 10 mm beyond the footprint,
  // letters 3,5 mm]. Only with `schnittLinien` (the stored field, {} = both through the origin): other callers stay byte-identical.
  if (schnittLinien && zeige("schnittlinien") && Array.isArray(model?.footprint) && model.footprint.length >= 3) {
    for (const ax of /** @type {Array<"x"|"z">} */ (["x", "z"])) {
      const f = schnittLinieFormen(schnittRahmenAus(ax, schnittLinien), model.footprint, { ende_m: 8 * k, pfeil_m: 6 * k, ueberstand_m: 10 * k });
      if (!f) continue;
      el.push({ art: "poly", pts: [...f.linie], fill: null, stroke: "#18181b", breite_mm: lg.duenn, dash: "6 2 1 2", offen: true, ebene: "schnittlinie" });
      for (const e of f.enden) el.push({ art: "poly", pts: [...e], fill: null, stroke: "#18181b", breite_mm: lg.schnitt, offen: true, ebene: "schnittlinie_marke" });
      for (const p of f.pfeile) {
        el.push({ art: "poly", pts: p.slice(0, 2), fill: null, stroke: "#18181b", breite_mm: lg.ansicht, offen: true, ebene: "schnittlinie_marke" });
        el.push({ art: "poly", pts: p.slice(2, 5), fill: "#18181b", stroke: "#18181b", breite_mm: lg.duenn, ebene: "schnittlinie_marke" });
      }
      for (const tx of f.texte) el.push({ art: "text", x: tx.p.x, z: tx.p.z, text: tx.text, groesse_mm: 3.5, ebene: "schnittlinie_marke" });
    }
  }
  // 115-04: the ONE turn of the sheet — every primitive drawn so far about the model origin (texts: the anchor only, they stay
  // upright), and the outlines the AI marks frame, so the frames below are axis-parallel on the SHEET and the "?" sits right of
  // their top-right corner there. New arrays: the element records of the caller (slab points …) are never touched.
  if (blatt) {
    for (const e of el) {
      if (e.art === "poly") e.pts = e.pts.map((/** @type {{x: number, z: number}} */ q) => drehePunkt(q, blatt));
      else { const q = drehePunkt({ x: e.x, z: e.z }, blatt); e.x = q.x; e.z = q.z; }
    }
    for (const m of marken) m.pts = m.pts.map((q) => drehePunkt(q, blatt));
  }
  // W-1118-21: dimension chains, measured in the model frame from what was drawn above and laid out in the sheet frame (so the
  // numbers of a turned sheet read from below or from the right like every other one)
  /** @type {Array<{x: number, z: number}>} */
  let massAusdehnung = [];
  /** @type {ReturnType<typeof kettenPruefung>|undefined} */
  let pruefung;
  if (massketten && zeige("dimensions")) {
    const huell = zeige("shell") ? (model?.walls || []).filter((/** @type {any} */ w) => w.level === level) : [];
    const fp = Array.isArray(model?.footprint) && model.footprint.length >= 3 ? model.footprint : null;
    const zentrum = fp ? fp.reduce((/** @type {{x: number, z: number}} */ a, /** @type {{x: number, z: number}} */ q) => ({ x: a.x + q.x / fp.length, z: a.z + q.z / fp.length }), { x: 0, z: 0 }) : null;
    const ketten = planKetten({ huellWaende: huell, oeffnungen: gezeichneteOeffnungen, waende: zeige("walls") ? auf(customWalls) : [],
      raeume: zeige("zones") ? auf(customZones).map((/** @type {any} */ z) => ({ name: String(z.name || "Raum").replace(/ ·WT$/, ""), points: z.points })) : [], zentrum });
    if (ketten.length) {
      const m = kettenElemente(ketten, { massstab, linien: lg, abbild: blatt ? (q) => drehePunkt(q, blatt) : undefined, zentrum: zentrum || ketten[0].punkte[0] });
      el.push(...m.elemente);
      massAusdehnung = m.ausdehnung;
    }
    pruefung = kettenPruefung(ketten);
  }
  // one mark per element; 0.5 mm line with the dash pattern of "ungeprüft", the "?" right of the frame's top-right corner
  /** @type {string[]} */
  const markiert = [];
  for (const m of marken) {
    if (markiert.includes(m.guid)) continue;
    markiert.push(m.guid);
    const r = markenRahmen(m.pts, MARKE_ABSTAND_MM * k);
    el.push({ art: "poly", pts: r, fill: null, stroke: VERMERK_DRUCK.linie, breite_mm: 0.5, dash: VERMERK_DRUCK.strich, ebene: "ki_vermerk", guid: m.guid });
    el.push({ art: "text", x: r[1].x + 0.8 * k, z: r[1].z + 1.2 * k, text: VERMERK_DRUCK.zeichen, groesse_mm: 3.5, ausrichtung: "links", ebene: "ki_vermerk", guid: m.guid, farbe: VERMERK_DRUCK.linie });
  }
  const pts = el.flatMap((e) => (e.art === "poly" ? e.pts : [{ x: e.x, z: e.z }])).concat(massAusdehnung);
  // Loop instead of Math.min(...): hatched plans can exceed the argument limit of a spread call.
  let bbox = null;
  for (const p of pts) {
    if (!bbox) bbox = { x0: p.x, z0: p.z, x1: p.x, z1: p.z };
    else {
      if (p.x < bbox.x0) bbox.x0 = p.x;
      if (p.z < bbox.z0) bbox.z0 = p.z;
      if (p.x > bbox.x1) bbox.x1 = p.x;
      if (p.z > bbox.z1) bbox.z1 = p.z;
    }
  }
  if (!blatt || !bbox) return pruefung ? { elemente: el, bbox, markiert, kettenPruefung: pruefung } : { elemente: el, bbox, markiert };
  // 115-04: north arrow of the turned sheet, right of the drawing at its top edge: outline arrow (no fill — a fill would become a
  // poché SOLID in the DXF) pointing where north (−z of the model, the convention of the screen arrow) lies on the sheet, the
  // letter "N" upright behind its tail. Layer "nordpfeil" (DXF A_NORDPFEIL). The bbox grows by it, so the sheet layout keeps it.
  const n = nordRichtung(blatt), L = NORDPFEIL_MM.laenge * k, hb = NORDPFEIL_MM.halbBreite * k;
  const mitte = { x: bbox.x1 + (NORDPFEIL_MM.abstand + NORDPFEIL_MM.laenge / 2) * k, z: bbox.z0 + (NORDPFEIL_MM.laenge / 2 + NORDPFEIL_MM.schrift) * k };
  // arrow in its own frame (u along north, v across): tip, right barb, notch, left barb — the shape of the screen arrow
  const pfeil = /** @type {Array<[number, number]>} */ ([[0.5, 0], [-0.5, 0.5], [-0.28, 0], [-0.5, -0.5]]).map(([u, v]) => ({ x: mitte.x + n.x * u * L - n.y * v * 2 * hb, z: mitte.z + n.y * u * L + n.x * v * 2 * hb }));
  const nordpfeil = [
    { art: "poly", pts: pfeil, fill: null, stroke: "#18181b", breite_mm: lg.ansicht, ebene: "nordpfeil" },
    { art: "text", x: mitte.x - n.x * (L / 2 + NORDPFEIL_MM.schrift * k), z: mitte.z - n.y * (L / 2 + NORDPFEIL_MM.schrift * k), text: "N", groesse_mm: NORDPFEIL_MM.schrift, ebene: "nordpfeil" },
  ];
  el.push(...nordpfeil);
  for (const q of [...pfeil, { x: nordpfeil[1].x - NORDPFEIL_MM.schrift * k, z: nordpfeil[1].z - NORDPFEIL_MM.schrift * k }, { x: nordpfeil[1].x + NORDPFEIL_MM.schrift * k, z: nordpfeil[1].z + NORDPFEIL_MM.schrift * k }]) {
    if (q.x < bbox.x0) bbox.x0 = q.x;
    if (q.z < bbox.z0) bbox.z0 = q.z;
    if (q.x > bbox.x1) bbox.x1 = q.x;
    if (q.z > bbox.z1) bbox.z1 = q.z;
  }
  return pruefung ? { elemente: el, bbox, markiert, blattDrehung: blatt, kettenPruefung: pruefung } : { elemente: el, bbox, markiert, blattDrehung: blatt };
}

/**
 * Section primitives in metres (100-01) — the same cut as the screen section (BimPlan2D `Schnitt`, cut at
 * z = 0 across the footprint): side walls of the hull with the lens look, slabs, parapet, the windows of
 * the back wall in elevation, plus level marks after DIN 1356-1 (filled triangle = carcass level
 * [ASSUMED: model elevations are structural levels], value ±0,00 / +3,00 m) and dimension lines. The
 * vertical axis is stored as z = -height so vektorPlanPdf (y down) draws it upright without a second path.
 * 115-02: the level marks (left) and the height chains (right: detail, storeys, overall) come from schnittMasse.js — the same
 * layout as the screen section, no text on another one; numbers of the vertical chains carry `drehung_grad: -90`.
 * @param {{model: any, storeyHeight?: number, layerVis?: Record<string, boolean>|null, brille?: any, huelleStatus?: string|null, sw?: boolean, massstab?: number, schnittFlaechen?: Array<{schluessel: string, schicht?: number, ringe: Array<Array<{x: number, h: number}>>}>|null, ansicht?: {strukturdarstellung?: string}|null, dach?: any, achse?: "x"|"z"|null, gelaende?: {bestand?: Array<{s_m: number, h_m: number}>|null, neu?: Array<{s_m: number, h_m: number}>|null, annahme?: boolean}|null, vordaecher?: any[], gauben?: any[], geschosse?: any, autoFenster?: {aus?: boolean, kanten?: Record<string, boolean>}|null, oeffnungen?: any[]|null, treppen?: any[]|null, decken?: any[]|null, lichtschaechte?: any[]|null, schnittLinie?: {lage_m?: number, umgekehrt?: boolean}|null, waende?: any[]|null, fenster?: any[]|null}} e
 *   decken: the drawn slabs (customSlabs) — the floor under an inner opening whose sill is stated from it
 *   schnittLinie (115-08): stored position (m, plan coordinate across the line) and view direction of this section's line
 *   (schnittRahmen.schnittLinieAus); null = through the origin, as before (byte-identical)
 *   oeffnungen (108-04): the resolved hull openings (huellOeffnungen.huellOeffnungenListe: placed + rule, real sizes, transom) — the back
 *   wall shows them all; null = the rule windows of autoEnvOpenings alone, as before
 *   dach (108-01): global roof form (dachGeometrie.globalesDach) — the cut roof plate on layer "dach" and the marks "Traufe" / "First"
 *   instead of "OK Dach"; achse (108-01): "z" = section B-B (model turned by referenz.modellImSchnitt), "x"/null = A-A as before.
 *   Without both the output is byte-identical to before.
 *   gelaende (108-10): terrain profiles along this section line, `{bestand?, neu?: Array<{s_m, h_m}>, annahme?: boolean}` (m along the
 *   line / m relative to ±0,00; annahme = the existing ground comes from the public elevation model) — see the ground line below.
 *   Without it the flat line at ±0,00 stays, byte-identical.
 *   schnittFlaechen (107-09): cut layers of the intersected walls (x and height in m); with hull entries they replace the hull wall rectangles
 *   ansicht (107-12): structure display of the view filters the cut layers by function (whole hull rectangles are not split), null = as before
 *   vordaecher, geschosse (W-1118-29): canopies of the model and the storey table — plate and brackets in the section (vordach.vordachImSchnitt);
 *   without canopies the output is byte-identical.
 *   gauben (2.3 / 108-13b): dormers of the model (needs `dach`) — cut faces as heavy lines, the rest in elevation, ebene "gaube"
 *   (DXF A_GAUBE) from gauben.gaubeImSchnitt; without dormers the output is byte-identical.
 *   treppen (115-13 part 2 / 108-07): the stairs of the model (customStairs) — cut treads filled, seen ones in view weight, handrails,
 *   ebene "treppe" (DXF A_TREPPE) from plan/treppeSchnitt.treppenImSchnitt; without stairs the output is byte-identical.
 * @returns {ReturnType<typeof planGrafik>}  markiert is always empty (106-11 review): the section marks no element, so the note
 *   on the sheet says "0 von n Bauteilen auf diesem Blatt markiert" instead of staying silent about it.
 */
export function schnittGrafik({ model: modellRoh, storeyHeight = 3, layerVis = null, brille = null, huelleStatus = null, sw = false, massstab = 100, schnittFlaechen = null, ansicht = null, dach = null, achse = null, gelaende = null, vordaecher = [], gauben = [], geschosse = null, autoFenster = null, treppen = null, oeffnungen = null, lichtschaechte = null, schnittLinie = null, waende = null, fenster = null, decken = null }) {
  // 115-08 (W-1115-08): the ONE section frame — axis plus the stored position / view direction of the line (schnittRahmen.js); without
  // `schnittLinie` the standard frame, i.e. the section of before (byte-identical)
  const R = schnittRahmen(achse === "z" ? "z" : "x", schnittLinie);
  const model = modellImSchnitt(modellRoh, R); // 108-01: B-B turns the model, A-A is the model itself; 115-08: moved / turned round
  const lg = linienGruppe(massstab);
  const zeige = (/** @type {string} */ id) => !layerVis || layerVis[id] !== false;
  const k = massstab / 1000; // metres per mm on paper
  /** @type {any[]} */
  const el = [];
  const fp = Array.isArray(model?.footprint) ? model.footprint : [];
  if (fp.length < 3) return { elemente: [], bbox: null, markiert: [] };
  const x0 = Math.min(...fp.map((p) => p.x)), x1 = Math.max(...fp.map((p) => p.x));
  const totalH = model.totalHeight || 0;
  // 108-02 (D-EFH-01): with a knee wall the side walls and the parapet end at the eaves (model.traufhoehe_m) and a dimension "Kniestock"
  // runs from the top of the structural slab to the eaves; without one `wandOben` is totalH (byte-identical output)
  const wandOben = globaleTraufhoehe_m(model);
  const knie = Number.isFinite(Number(model.kniestock_m)) && model.kniestock_m != null ? Number(model.kniestock_m) : null;
  const paraH = zeige("attika") ? (model.parapetHeight || 0) : 0;
  // 107-01: the cut side walls come from the one derivation of @core (it follows the hull reference line `huelle_bezug`)
  const schnittWaende = huellSchnittWaende(model);
  const Z = (h) => 0 - h; // 0 - 0 is +0 (no "-0" in the output)
  const rechteck = (xa, xb, ha, hb) => [{ x: xa, z: Z(ha) }, { x: xb, z: Z(ha) }, { x: xb, z: Z(hb) }, { x: xa, z: Z(hb) }];
  const linie = (pts, breite_mm, ebene, dash) => el.push({ art: "poly", pts, fill: null, stroke: "#18181b", breite_mm, dash, offen: true, ebene });
  const geschnitten = (pts, status, ebene) => {
    const lk = status != null ? planDarstellung(brille, status, { sw }) : null;
    el.push({ art: "poly", pts, fill: lk?.leer ? null : lk ? lk.fill : POCHE, stroke: lk ? lk.stroke : "#18181b", breite_mm: lg.schnitt, dash: lk?.dash, deckkraft: lk?.opacity ?? 1, ebene });
    if (lk?.schraffur) for (const [p, q] of schraffur45(pts, 2 * k)) linie([p, q], lg.duenn, "schraffur");
    // D-115-44: a cut element marked Abbruch carries the crosses in the section as well (layer "abbruch")
    if (lk && istAbbruch(status)) for (const [p, q] of abbruchKreuzeImMassstab(pts, massstab)) el.push({ art: "poly", pts: [p, q], fill: null, stroke: lk.stroke, breite_mm: lg.duenn, deckkraft: lk.opacity ?? 1, offen: true, ebene: "abbruch" });
  };

  // Ground line 3 m beyond the building on both sides (Ansicht weight). 108-10: with terrain profiles (gelaendeEbenen.gelaendeProfil
  // along this section) the real ground replaces the flat line — existing ground dashed on layer "gelaende_bestand", new ground solid on
  // "gelaende_neu", cut and fill between them marked (hatch one way = cut, the other way = fill; tinted unless black-and-white).
  // Without a new ground the existing one IS the ground and is drawn solid. The ground the building stands in stops at the outer faces
  // of the building (profilAussen); the existing ground under a new one runs through as the dashed line of the original terrain.
  const glBestand = Array.isArray(gelaende?.bestand) && gelaende.bestand.length >= 2 ? gelaende.bestand : null;
  const glNeu = Array.isArray(gelaende?.neu) && gelaende.neu.length >= 2 ? gelaende.neu : null;
  if (!glBestand && !glNeu) linie([{ x: x0 - 3, z: 0 }, { x: x1 + 3, z: 0 }], lg.ansicht, "gelaende");
  else {
    const zug = (/** @type {Array<{s_m: number, h_m: number}>} */ pr) => pr.map((q) => ({ x: q.s_m, z: Z(q.h_m) }));
    const aussen = (/** @type {Array<{s_m: number, h_m: number}>} */ pr) => profilAussen(pr, x0, x1);
    if (glBestand && glNeu) {
      const bTeile = aussen(glBestand), nTeile = aussen(glNeu);
      for (const f of bTeile.flatMap((b, i) => (nTeile[i] ? profilFlaechen(b, nTeile[i]) : []))) {
        const pts = zug(f.pts);
        if (!sw) el.push({ art: "poly", pts, fill: f.art === "abtrag" ? ERDBAU_FARBE.abtrag : ERDBAU_FARBE.auftrag, stroke: "none", breite_mm: 0, deckkraft: 0.6, ebene: `erdbau_${f.art}` });
        // cut: hatch rising to the right; fill: the mirrored hatch (mirror the area, hatch, mirror back)
        const spiegel = (/** @type {{x: number, z: number}} */ q) => ({ x: -q.x, z: q.z });
        const striche = f.art === "abtrag" ? schraffur45(pts, 2 * k) : schraffur45(pts.map(spiegel), 2 * k).map(([a, b]) => [spiegel(a), spiegel(b)]);
        for (const [a, b] of striche) linie([a, b], lg.duenn, `erdbau_${f.art}`);
      }
    }
    if (glBestand && glNeu) linie(zug(glBestand), lg.duenn, "gelaende_bestand", "4 2");
    else if (glBestand) for (const teil of aussen(glBestand)) linie(zug(teil), lg.ansicht, "gelaende_bestand");
    if (glNeu) for (const teil of aussen(glNeu)) linie(zug(teil), lg.ansicht, "gelaende_neu");
    if (zeige("labels")) {
      const marke = (/** @type {Array<{s_m: number, h_m: number}>} */ pr, /** @type {string} */ text, /** @type {number} */ versatz) => {
        const q = pr[pr.length - 1];
        el.push({ art: "text", x: q.s_m + 1 * k, z: Z(q.h_m) + versatz * k, text: `${text} ${koteText(q.h_m)}`, groesse_mm: 2.5, ausrichtung: "links", ebene: "kote" });
      };
      if (glBestand) marke(glBestand, glNeu ? "Gelände Bestand" : gelaende?.annahme ? "Gelände (Höhenmodell, Annahme)" : "Gelände", glNeu ? 3.2 : 0.9);
      if (glNeu) marke(glNeu, "Gelände neu", glBestand ? -1.4 : 0.9);
    }
  }
  // user finding 15.11.2026 ("im Schnitt ist das Dach nicht zu sehen"): the roof faces behind the cut in elevation — in a section
  // along the ridge the cut roof plate is only a strip at the ridge, the roof itself is what one sees behind it. Drawn first (behind
  // everything cut), thin outline, no fill.
  const dachUntenFrueh = dach ? dachSchnittLinieImRahmen(dach, R) : null;
  if (dach && zeige("attika")) {
    for (const ring of dachAnsichtImSchnitt(dach, R)) {
      el.push({ art: "poly", pts: ring.map((q) => ({ x: q.s_m, z: Z(q.h_m) })), fill: null, stroke: "#18181b", breite_mm: lg.ansicht, ebene: "dach" });
      // rafter lines: the face reads as an inclined roof seen from inside, not as a wall or a flat roof
      for (const [a, b] of dachFalllinienImSchnitt(ring)) linie([{ x: a.s_m, z: Z(a.h_m) }, { x: b.s_m, z: Z(b.h_m) }], lg.duenn, "dach");
    }
    // 2.3 (108-13b): dormers from the one projection of @core (gaubeImSchnitt, the same as the screen section) — elevation outlines in
    // view weight, cut faces in cut weight; ebene "gaube" (DXF A_GAUBE). The raw model, like the canopies.
    for (const g of Array.isArray(gauben) ? gauben : []) {
      const s = gaubeImSchnitt(gaubeBerechnen(g, modellRoh, dach, geschosse ?? undefined), R);
      for (const a of s.ansicht) el.push({ art: "poly", pts: a.ring.map((q) => ({ x: q.s_m, z: Z(q.h_m) })), fill: null, stroke: "#18181b", breite_mm: a.teil === "fenster" ? lg.duenn : lg.ansicht, ebene: "gaube" });
      for (const c of s.geschnitten) linie(c.punkte.map((q) => ({ x: q.s_m, z: Z(q.h_m) })), lg.schnitt, "gaube");
    }
  }
  if (zeige("shell")) {
    for (const s of model.slabs || []) {
      const lage = deckenLage(s, undefined, "huelle");
      // 108-02: the collar-beam floor only where its clipped outline crosses the section line; 108-03 follow-up: every slab over its
      // own outline at the cut (a hull slab ends behind the slab-edge shell / insulation, deckenRand.js — the footprint as fallback)
      const sp = umrissSpanneBeiZ(s.polygon, 0) || (s.kehlbalkenlage ? null : { von_m: x0, bis_m: x1 });
      if (sp) geschnitten(rechteck(sp.von_m, sp.bis_m, lage.unterkante_m, lage.oberkante_m), null, "decke");
    }
    // W-1118-29 follow-up: canopies in the section from the one projection of @core (vordachImSchnitt, the same as the screen
    // section) — a cut glass plate as an outline in cut weight, cut brackets filled, everything else in elevation weight; ebene
    // "vordach" (DXF A_VORDACH). The raw model: the canopy hangs on an edge of the unturned footprint.
    for (const v of Array.isArray(vordaecher) ? vordaecher : []) {
      for (const b of vordachImSchnitt(vordachBerechnen(v, modellRoh, geschosse ?? undefined), R)) {
        const pts = rechteck(b.s_von_m, b.s_bis_m, b.h_unten_m, b.h_oben_m);
        el.push({ art: "poly", pts, fill: b.geschnitten && b.teil === "konsole" ? POCHE : null, stroke: "#18181b", breite_mm: b.geschnitten ? lg.schnitt : lg.ansicht, ebene: "vordach" });
      }
    }
    // W-1118-24: light wells the section line crosses (lichtschachtImSchnitt, the same projection as the screen) — walls and floor plate
    // as cut poché, the clear well white, the grating as a dashed heavy line on top; ebene "lichtschacht"
    for (const ls of /** @type {Array<import("@core/lib/bauteil/lichtschacht.js").LichtschachtKoerper>} */ (Array.isArray(lichtschaechte) ? lichtschaechte : [])) {
      const c = lichtschachtImSchnitt(ls, R);
      if (!c) continue;
      geschnitten(rechteck(c.aussen.s_von_m, c.aussen.s_bis_m, c.h_unten_m, c.oben_m), null, "lichtschacht");
      if (c.innen) {
        el.push({ art: "poly", pts: rechteck(c.innen.s_von_m, c.innen.s_bis_m, c.boden_m, c.oben_m), fill: "#ffffff", stroke: "#18181b", breite_mm: lg.duenn, ebene: "lichtschacht" });
        linie([{ x: c.innen.s_von_m, z: Z(c.oben_m) }, { x: c.innen.s_bis_m, z: Z(c.oben_m) }], lg.schnitt, "lichtschacht", "2 1");
      }
    }
    // 107-09: intersected hull walls layer by layer (solid or bands); their whole rectangles would cover the layers. Review 107-09: a
    // rectangle is left out only where layers replace it (same side, above / below ground) — the basement walls of the standard hull
    // carry a build-up while the walls above may not, and those must stay in the section
    const vSchnitt = Array.isArray(schnittFlaechen) ? schnittFlaechen : [];
    // 107-12: the structure display drops cut layers by the function of their layer — review 107-12: from the build-up of the group's
    // OWN wall (basement walls carry their own one), one helper shared with the screen section (hull = load-bearing). The rectangles
    // below still test the unfiltered groups: a hidden layer leaves its gap, the whole rectangle never comes back.
    const vSichtbar = schnittGruppenNachStruktur(vSchnitt, model.walls, ansicht?.strukturdarstellung);
    for (const f of vSichtbar) for (const r of f.ringe) if (r.length >= 3) geschnitten(r.map((p) => ({ x: p.x, z: Z(p.h) })), String(f.schluessel).startsWith("env:") ? huelleStatus : null, "wand");
    // a cut wall reaches up to the roof underside where the roof lies above it (gable wall in a section along the ridge); with a parapet the
    // walls keep ending at the eaves, where the parapet stands (review 108-01)
    for (const s of schnittWaende) if (!schnittErsetzt(vSchnitt, s, false)) geschnitten(rechteck(s.von_m, s.bis_m, 0, paraH > 0 ? wandOben : wandOberkanteUnterDach(dachUntenFrueh, s.von_m, s.bis_m, wandOben)), huelleStatus, "wand");
    // 107-13 (D-BK-20): basement walls from the lowest basement up to ±0.00 with their own thickness (bauteil/referenz.js); the walls
    // above ground keep their line from ±0.00 up. No ground subtraction (plan 107-10). Nothing is added without basements.
    // [ASSUMED] terrain = ±0.00 (assumption A4 of 107-13, the ground line above): the basement is fully below ground on every side.
    // Way to the real value: the terrain profile from the height grid (gelaende.js hoeheAn) with plan 107-10.
    for (const s of ugSchnittWaende(model)) if (!schnittErsetzt(vSchnitt, s, true)) geschnitten(rechteck(s.von_m, s.bis_m, s.unten_m, s.oben_m), huelleStatus, "wand");
  }
  if (paraH > 0) for (const s of schnittWaende) geschnitten(rechteck(s.von_m, s.bis_m, wandOben, wandOben + paraH), null, "dach");
  // 108-01: the cut roof plate of the global roof form (underside = roof surface along the section line, top = plate thickness above,
  // the plate of the IFC export) on layer "dach"; the side walls still end at the eaves (108-03 lets the gable walls follow the roof)
  const dachUnten = dach ? dachSchnittLinieImRahmen(dach, R) : null;
  const dachOben = dachUnten ? dachSchnittLinieImRahmen(dach, R, { dicke_m: GLOBAL_DACH_DICKE_M }) : null;
  if (dachUnten && dachOben && zeige("attika")) {
    geschnitten([...dachUnten.punkte, ...[...dachOben.punkte].reverse()].map((p) => ({ x: p.s_m, z: Z(p.h_m) })), null, "dach");
  }
  // 115-13 part 2 / 108-07: stairs from the one projection of @core (treppenImSchnitt, the same as the screen section); Musterhaus review
  // 15.12.2026: and the drawn walls (innenwandSchnitt.js). Seen parts are painted from the farthest to the nearest with a white fill, so
  // a nearer part hides what lies behind it (a seen wall keeps its openings: they are drawn white-less on top as outlines); then the cut
  // parts: stairs and walls as poché (walls with their openings left out), handrails as fine lines. Stairs on layer "treppe" (DXF
  // A_TREPPE), walls on "wand". The raw model gives each stair its floor.
  if (zeige("walls") && ((Array.isArray(treppen) && treppen.length) || (Array.isArray(waende) && waende.length))) {
    const ts = treppenImSchnitt(Array.isArray(treppen) ? treppen : [], modellRoh, geschosse, R);
    const iw = innenwaendeImSchnitt(Array.isArray(waende) ? waende : [], fenster, geschosse, R, { huelle: modellRoh?.slabs, gezeichnet: decken });
    const zuPts = (/** @type {Array<{s_m: number, h_m: number}>} */ r) => r.map((q) => ({ x: q.s_m, z: Z(q.h_m) }));
    /** @type {Array<{tiefe: number, zeichne: () => void}>} */
    const gesehen = [
      ...ts.ansicht.map((t) => ({ tiefe: t.tiefe_m ?? 0, zeichne: () => { el.push({ art: "poly", pts: zuPts(t.ring), fill: "#ffffff", stroke: "#18181b", breite_mm: lg.duenn, ebene: "treppe" }); } })),
      ...iw.ansicht.map((w) => ({ tiefe: w.tiefe_m, zeichne: () => {
        el.push({ art: "poly", pts: rechteck(w.s0, w.s1, w.h0, w.h1), fill: "#ffffff", stroke: "#18181b", breite_mm: lg.ansicht, ebene: "wand" });
        for (const o of w.oeffnungen) el.push({ art: "poly", pts: rechteck(o.s0, o.s1, o.h0, o.h1), fill: null, stroke: "#18181b", breite_mm: lg.duenn, ebene: "wand" });
      } })),
    ].sort((x, y) => y.tiefe - x.tiefe);
    for (const g of gesehen) g.zeichne();
    for (const t of ts.geschnitten) el.push({ art: "poly", pts: zuPts(t.ring), fill: POCHE, stroke: "#18181b", breite_mm: lg.duenn, ebene: "treppe" });
    for (const w of iw.geschnitten) geschnitten(rechteck(w.s0, w.s1, w.h0, w.h1), w.wand?.status ?? null, "wand");
    for (const l of ts.handlauf) linie(zuPts(l.punkte), lg.duenn, "treppe");
  }
  // 108-04: the openings of the back wall seen in elevation from the ONE hull list (huellOeffnungen.oeffnungenImSchnitt, the same
  // projection as the screen section): placed windows and doors, the rule windows and the entrance, each with its real size; a fixed
  // lower glazing (124-10) shows its transom. Without `oeffnungen` the rule windows of autoEnvOpenings alone (the drawing of before).
  if (zeige("openings")) {
    const liste = Array.isArray(oeffnungen) ? oeffnungen : autoEnvOpenings(modellRoh?.walls || [], { autoFenster, entrance: { enabled: false } }, []);
    for (const o of oeffnungenImSchnitt(model, liste, x0, x1)) {
      el.push({ art: "poly", pts: rechteck(o.von_m, o.bis_m, o.unten_m, o.oben_m), fill: null, stroke: "#18181b", breite_mm: lg.ansicht, ebene: "oeffnung" });
      if (o.riegel_h_m != null) linie([{ x: o.von_m, z: Z(o.riegel_h_m) }, { x: o.bis_m, z: Z(o.riegel_h_m) }], lg.ansicht, "oeffnung");
    }
  }
  // 115-02: level marks and height chains from ONE layout (schnittMasse.js, shared with the screen section). Paper: drawing unit =
  // mm, so jeM = mm per metre (skill rule ZEICH-02) and the text is 2,5 mm high.
  const SCHRIFT_MM = 2.5;
  const inhalt = schnittMassInhalt({ storeys: model.storeys || [], totalH_m: totalH, wandOben_m: wandOben, kniestock_m: knie, attika_m: paraH, dachLinie: dachUnten });
  /** @type {Record<string, string>} */
  const KOTE_NAME = { dach: "OK Dach", traufe: "Traufe", first: "First", attika: "OK Attika" };
  const masse = schnittMassLayout({
    ketten: zeige("dimensions") ? inhalt.ketten : [],
    koten: zeige("labels") ? inhalt.koten.map((q) => ({ ...q, text: `${koteText(q.h_m)}  ${q.art === "geschoss" ? q.name || "" : KOTE_NAME[q.art]}`.trim() })) : [],
    jeM: 1 / k, schrift: SCHRIFT_MM, namen: { kniestock: "Kniestock" },
  });
  // layout point (drawing units from the building edge, height in m) → metres; `seite` +1 = right of x1, -1 = left of x0
  const massPunkt = (/** @type {import("./schnittMasse.js").MassPunkt} */ q, /** @type {1|-1} */ seite) => ({ x: (seite > 0 ? x1 : x0) + seite * q.dx * k, z: Z(q.h_m + q.dy * k) });
  // layout text (point on the baseline) → text element (anchor = middle of the glyph height, a third of the font height above the baseline)
  const massText = (/** @type {{text: string, p: import("./schnittMasse.js").MassPunkt, winkel?: number}} */ t, /** @type {1|-1} */ seite, /** @type {string} */ ebene) => {
    const q = massPunkt(t.p, seite), d = (SCHRIFT_MM / 3) * k;
    if (t.winkel === -90) return { art: "text", x: q.x - d, z: q.z, text: t.text, groesse_mm: SCHRIFT_MM, drehung_grad: -90, ebene };
    return { art: "text", x: q.x, z: q.z - d, text: t.text, groesse_mm: SCHRIFT_MM, ausrichtung: seite > 0 ? "links" : "rechts", ebene };
  };
  // Level marks left of the building: reference line, filled triangle with its tip on the level, value (DIN 1356-1).
  for (const q of masse.links.koten) {
    linie([massPunkt(q.linie.a, -1), massPunkt(q.linie.b, -1)], lg.duenn, "kote", "4 2");
    el.push({ art: "poly", pts: q.dreieck.map((d) => massPunkt(d, -1)), fill: "#18181b", stroke: "#18181b", breite_mm: lg.duenn, ebene: "kote" });
    el.push(massText(q, -1, "kote"));
  }
  // Dimension lines (DIN 406: oblique ticks): height chains on the right (115-02), building width below.
  if (zeige("dimensions")) {
    const t = 1.2 * k;
    const masslinie = (a, b2, text, tx, tz, ausrichtung) => {
      linie([a, b2], lg.duenn, "bemassung");
      for (const p of [a, b2]) linie([{ x: p.x - t, z: p.z + t }, { x: p.x + t, z: p.z - t }], lg.ansicht, "bemassung");
      el.push({ art: "text", x: tx, z: tz, text, groesse_mm: 2.5, ausrichtung, ebene: "bemassung" });
    };
    // 115-02: storey heights from the storey levels of the model (107-02: never the uniform `storeyHeight`), knee wall (108-02: top of
    // the structural slab under the top storey to the eaves) and parapet as detail pieces, overall heights outside — schnittMasse.js
    for (const l of masse.rechts.linien) linie([massPunkt(l.a, 1), massPunkt(l.b, 1)], l.art === "strich" ? lg.ansicht : lg.duenn, "bemassung");
    for (const tx of masse.rechts.texte) el.push(massText(tx, 1, "bemassung"));
    // 107-13: below the lowest basement (fusshoehe_m is negative, z points down here); 8 mm below ±0.00 without basements as before
    const zu = 8 * k - (Number(model.fusshoehe_m) || 0);
    masslinie({ x: x0, z: zu }, { x: x1, z: zu }, `${(x1 - x0).toFixed(2).replace(".", ",")}`, (x0 + x1) / 2, zu - 2.2 * k, undefined);
  }
  // Text extent estimated as 0.55 × font size per character (Helvetica average) so no label leaves the sheet.
  const ausdehnung = (e) => {
    if (e.art === "poly") return e.pts;
    const w = String(e.text).length * 0.55 * e.groesse_mm * k;
    // 115-02: turned text (-90°, vertical chains) — centred on its anchor along the chain, glyphs towards -x
    if (e.drehung_grad) return [{ x: e.x - e.groesse_mm * k, z: e.z - w / 2 }, { x: e.x + (e.groesse_mm / 3) * k, z: e.z + w / 2 }];
    const xa = e.ausrichtung === "rechts" ? e.x - w : e.ausrichtung === "links" ? e.x : e.x - w / 2;
    return [{ x: xa, z: e.z - e.groesse_mm * k }, { x: xa + w, z: e.z }];
  };
  let bbox = null;
  for (const e of el) for (const p of ausdehnung(e)) {
    if (!bbox) bbox = { x0: p.x, z0: p.z, x1: p.x, z1: p.z };
    else { bbox.x0 = Math.min(bbox.x0, p.x); bbox.z0 = Math.min(bbox.z0, p.z); bbox.x1 = Math.max(bbox.x1, p.x); bbox.z1 = Math.max(bbox.z1, p.z); }
  }
  return { elemente: el, bbox, markiert: [] };
}

/**
 * Smallest landscape DIN sheet the drawing fits on at the scale (with margins and title block
 * below the drawing), and the origin of the drawing in mm from the sheet's top-left corner.
 * @param {{x0: number, z0: number, x1: number, z1: number}} bbox metres
 * @param {number} massstab denominator
 * @param {number} [zusatzH_mm] 115-10: height of the plan-type block stacked on the title block, mm on paper (0 = the layout as before)
 * @returns {{format: string, breite_mm: number, hoehe_mm: number, zeichnung_mm: {b: number, h: number}, ursprung_mm: {x: number, y: number}}}
 * @throws when the drawing does not fit on A0 at this scale
 */
export function blattLayout(bbox, massstab, zusatzH_mm = 0) {
  const b = ((bbox.x1 - bbox.x0) * 1000) / massstab, h = ((bbox.z1 - bbox.z0) * 1000) / massstab;
  const extra = Number(zusatzH_mm) > 0 ? Number(zusatzH_mm) : 0;
  for (const [format, bw, bh] of BLAETTER) {
    const freiB = bw - RAND.links - RAND.sonst, freiH = bh - 2 * RAND.sonst - RAND.kopfH - extra - 8;
    if (b <= freiB && h <= freiH) {
      return { format, breite_mm: bw, hoehe_mm: bh, zeichnung_mm: { b, h },
        ursprung_mm: { x: RAND.links + (freiB - b) / 2, y: RAND.sonst + (freiH - h) / 2 } };
    }
  }
  throw new Error(`Plan passt bei 1:${massstab} nicht auf A0 (${Math.round(b)} × ${Math.round(h)} mm) — kleineren Maßstab wählen.`);
}

const farbe = (hex) => { const n = parseInt(String(hex).slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

/**
 * Draws ONE sheet (drawing at true scale, scale bar, title block, status legend, notes) as a new page of `doc` - the page routine of
 * the single sheet (vektorPlanPdf) and of every sheet of a plan set (plansatzPdf, W-1118-21).
 * @param {PDFDocument} doc
 * @param {{font?: any, fett?: any}} schriften  fonts of the document; filled on the first sheet
 * @param {ReturnType<typeof planGrafik>} grafik
 * @param {{massstab: number, projekt?: string, planinhalt?: string, brille?: any, plannummer?: string, datum?: string, modellstand?: import("@core/lib/zeigen/planStand.js").ModellStand|null, ableitungsVermerk?: string|null, planart?: import("@core/lib/plan/planart.js").PlanartKopf|null}} kopf
 *   planart (115-10, D-115-42): title-block content of the plan type (planart.js planartKopf) — drawn as a block stacked on the
 *   title block; null / absent = the sheet as before (byte-identical)
 * @returns {Promise<{format: string, vermerk: boolean}>}
 */
async function blattZeichnen(doc, schriften, grafik, { massstab, projekt = "", planinhalt = "", brille = null, plannummer = "", datum = "", modellstand = null, ableitungsVermerk = null, planart = null }) {
  if (!grafik.bbox) throw new Error("Keine Zeichnung auf diesem Geschoss.");
  const lay = blattLayout(grafik.bbox, massstab, planartHoehe_mm(planart));
  const page = doc.addPage([lay.breite_mm * PT, lay.hoehe_mm * PT]);
  // fonts are embedded once per document, after its first page (the order the single sheet always had)
  if (!schriften.font) { schriften.font = await doc.embedFont(StandardFonts.Helvetica); schriften.fett = await doc.embedFont(StandardFonts.HelveticaBold); }
  const font = schriften.font, fett = schriften.fett;
  const mm = (m) => (m * 1000) / massstab; // metres in the model → mm on paper
  // drawSvgPath draws with y pointing down from (x, y) — the plan's z axis points down on screen too.
  const ox = lay.ursprung_mm.x * PT, oy = (lay.hoehe_mm - lay.ursprung_mm.y) * PT;
  const { x0, z0 } = /** @type {{x0: number, z0: number}} */ (grafik.bbox);
  for (const e of grafik.elemente) {
    if (e.art === "poly") {
      const d = e.pts.map((p, i) => `${i ? "L" : "M"}${(mm(p.x - x0)).toFixed(3)},${(mm(p.z - z0)).toFixed(3)}`).join(" ") + (e.offen ? "" : " Z");
      page.drawSvgPath(d, {
        x: ox, y: oy, scale: PT,
        color: e.fill ? farbe(e.fill) : undefined, opacity: e.fill ? (e.deckkraft ?? 1) : undefined,
        // Musterhaus review 15.12.2026: fill pieces of a wall run carry no stroke (the run's outline is its own element)
        borderColor: e.stroke ? farbe(e.stroke) : undefined, borderWidth: e.stroke ? e.breite_mm : 0, borderOpacity: e.deckkraft ?? 1,
        borderDashArray: e.dash ? e.dash.split(/\s+/).map(Number) : undefined,
      });
    } else {
      const groesse = e.groesse_mm * PT;
      // names come from people and agents: made encodable once, for the width AND the drawing (pdf-lib throws outside WinAnsi)
      const txt = winAnsi(e.text);
      const f = e.ebene === "ki_vermerk" ? fett : font;
      const breite = f.widthOfTextAtSize(txt, groesse);
      // ausrichtung (100-01, optional): "links" starts at the anchor, "rechts" ends there, default centred.
      const dx = e.ausrichtung === "links" ? 0 : e.ausrichtung === "rechts" ? breite : breite / 2;
      const tx = ox + mm(e.x - x0) * PT, ty = oy - mm(e.z - z0) * PT, tf = e.farbe ? farbe(e.farbe) : rgb(0.2, 0.2, 0.22);
      if (e.drehung_grad) {
        // 115-02: turned text (numbers of vertical dimension chains). drehung_grad counts as on screen (y down: -90 reads bottom-to-top),
        // the PDF page counts counter-clockwise with y up → -drehung_grad. Start of the baseline = anchor − (along the text) · dx
        // − (glyph-up) · size/3, the same anchor rule as the unturned text below.
        const w = (-e.drehung_grad * Math.PI) / 180, c = Math.cos(w), sn = Math.sin(w);
        page.drawText(txt, { x: tx - c * dx + sn * (groesse / 3), y: ty - sn * dx - c * (groesse / 3), size: groesse, font: f, color: tf, rotate: degrees(-e.drehung_grad) });
      } else page.drawText(txt, { x: tx - dx, y: ty - groesse / 3, size: groesse, font: f, color: tf });
    }
  }
  // Scale bar 5 m (true length on paper) under the drawing.
  const sbY = (lay.hoehe_mm - lay.ursprung_mm.y - lay.zeichnung_mm.h - 6) * PT;
  const sbL = mm(5) * PT;
  page.drawLine({ start: { x: ox, y: sbY }, end: { x: ox + sbL, y: sbY }, thickness: 0.35 * PT, color: rgb(0, 0, 0) });
  for (const t of [0, 1]) page.drawLine({ start: { x: ox + t * sbL, y: sbY - 1.2 * PT }, end: { x: ox + t * sbL, y: sbY + 1.2 * PT }, thickness: 0.25 * PT, color: rgb(0, 0, 0) });
  page.drawText("5 m", { x: ox + sbL + 2 * PT, y: sbY - 1 * PT, size: 2.5 * PT, font });

  // Title block bottom right (DIN EN ISO 7200 fields, reduced).
  const kx = (lay.breite_mm - RAND.sonst - RAND.kopfB) * PT, ky = RAND.sonst * PT, kb = RAND.kopfB * PT, kh = RAND.kopfH * PT;
  page.drawRectangle({ x: kx, y: ky, width: kb, height: kh, borderColor: rgb(0, 0, 0), borderWidth: 0.5 * PT });
  const zeile = (label, wert, n, f = font) => {
    const y = ky + kh - (6 + n * KOPF_ZEILE_MM) * PT;
    page.drawText(winAnsi(label), { x: kx + 3 * PT, y, size: 2.3 * PT, font, color: rgb(0.4, 0.4, 0.45) });
    // project and plan names may hold characters outside WinAnsi (106-11 review); long values are cut to the field
    page.drawText(kuerzen(winAnsi(String(wert || "—")), f, 3 * PT, (RAND.kopfB - (bueroZeile ? 91 : 35)) * PT), { x: kx + 32 * PT, y, size: 3 * PT, font: f, color: rgb(0.08, 0.08, 0.1) });
  };
  if (bueroZeile) {
    const { bueroLogo } = await import("@core/lib/bueroDruck.js");
    const x = kx + kb - 53 * PT;
    const y = ky + kh - 17 * PT;
    page.drawLine({start:{x:x-3*PT,y:ky+10*PT},end:{x:x-3*PT,y:ky+kh},thickness:0.45*PT,color:rgb(0.06,0.72,0.51)});
    if (bueroLogo) page.drawImage(await doc.embedPng(bueroLogo), {x,y,width:13*PT,height:13*PT});
    page.drawText("BIT-Atelier", {x:x+16*PT,y:y+5*PT,size:4*PT,font:fett});
    page.drawText(kuerzen(winAnsi(bueroName), fett, 3.3*PT, 50*PT), {x,y:y-6*PT,size:3.3*PT,font:fett});
    page.drawText(kuerzen(winAnsi(bueroTitel), font, 3*PT, 50*PT), {x,y:y-11*PT,size:3*PT,font});
  }
  zeile("Projekt", projekt, 0, fett);
  zeile("Planinhalt", planinhalt, 1);
  zeile("Brille", brille ? brille.label : "Eingabe", 2);
  zeile("Maßstab", `1:${massstab}   Format ${lay.format}   (maßstäblich, Vektor)`, 3);
  zeile("Plannummer", plannummer, 4);
  zeile("Datum", datum, 5);
  zeile("Modellstand", modellstandText(modellstand), 6);
  // 115-10 (D-115-42): the plan-type block stacked on the title block — title of the plan type, note, the fields of this type,
  // signature boxes (permit drawing) and the stamp area (approved set). Same width as the title block (inside the fold, DIN 824).
  const artH = planartHoehe_mm(planart) * PT;
  if (planart && artH > 0) {
    const ay = ky + kh; // bottom edge of the block
    let oben = ay + artH; // running top edge, drawn downwards
    const schwarz = rgb(0, 0, 0), grau = rgb(0.4, 0.4, 0.45), dunkel = rgb(0.08, 0.08, 0.1);
    page.drawRectangle({ x: kx, y: ay, width: kb, height: artH, borderColor: schwarz, borderWidth: 0.5 * PT });
    page.drawText(kuerzen(winAnsi(planart.titel), fett, 4 * PT, 100 * PT), { x: kx + 3 * PT, y: oben - 6 * PT, size: 4 * PT, font: fett, color: dunkel });
    const rechts = [planart.untertitel, planart.lph ? `LPH ${planart.lph}` : "", planart.kuerzel].filter(Boolean).join("  ·  ");
    const rt = kuerzen(winAnsi(rechts), font, 2.3 * PT, 70 * PT);
    page.drawText(rt, { x: kx + kb - 3 * PT - font.widthOfTextAtSize(rt, 2.3 * PT), y: oben - 5.6 * PT, size: 2.3 * PT, font, color: grau });
    oben -= 9 * PT;
    page.drawLine({ start: { x: kx, y: oben }, end: { x: kx + kb, y: oben }, thickness: 0.35 * PT, color: schwarz });
    if (planart.vermerk) {
      page.drawText(kuerzen(winAnsi(planart.vermerk), fett, 2.8 * PT, (RAND.kopfB - 6) * PT), { x: kx + 3 * PT, y: oben - 3.8 * PT, size: 2.8 * PT, font: fett, color: dunkel });
      oben -= 5 * PT;
    }
    const proSpalte = Math.ceil(planart.zeilen.length / 2), spaltenB = kb / 2;
    planart.zeilen.forEach((z, i) => {
      const sp = i < proSpalte ? 0 : 1, r = i % proSpalte;
      const x0 = kx + sp * spaltenB, y0 = oben - r * 5 * PT;
      page.drawText(winAnsi(z.label), { x: x0 + 3 * PT, y: y0 - 1.9 * PT, size: 1.8 * PT, font, color: grau });
      page.drawText(kuerzen(winAnsi(z.wert || "—"), font, 2.6 * PT, spaltenB - 6 * PT), { x: x0 + 3 * PT, y: y0 - 4.4 * PT, size: 2.6 * PT, font, color: dunkel });
    });
    oben -= proSpalte * 5 * PT;
    if (planart.unterschriften.length) {
      page.drawLine({ start: { x: kx, y: oben }, end: { x: kx + kb, y: oben }, thickness: 0.25 * PT, color: grau });
      const b = kb / planart.unterschriften.length;
      const extra = signaturZusatz(planart);
      if (extra && planart.freigabe) {
        const bilder = [planart.freigabe.stempel, planart.freigabe.signatur].filter(Boolean);
        const platz = (b - 6 * PT) / bilder.length;
        for (const [i, bild] of bilder.entries()) {
          const png = await doc.embedPng(bild);
          const {width, height} = png.scaleToFit(platz - PT, 31 * PT);
          page.drawImage(png, { x: kx + b + 3*PT + i*platz + (platz-width)/2, y: oben - 33*PT, width, height });
        }
      }
      planart.unterschriften.forEach((u, i) => {
        const x0 = kx + i * b;
        if (i) page.drawLine({ start: { x: x0, y: oben }, end: { x: x0, y: oben - (16 + extra) * PT }, thickness: 0.25 * PT, color: grau });
        // the signature line 5 mm above the box bottom, the label below it
        page.drawLine({ start: { x: x0 + 3 * PT, y: oben - (11 + extra) * PT }, end: { x: x0 + b - 3 * PT, y: oben - (11 + extra) * PT }, thickness: 0.2 * PT, color: dunkel });
        page.drawText(kuerzen(winAnsi(u), font, 2 * PT, b - 6 * PT), { x: x0 + 3 * PT, y: oben - (14 + extra) * PT, size: 2 * PT, font, color: grau });
      });
      oben -= (16 + extra) * PT;
    }
    if (planart.stempel) {
      page.drawLine({ start: { x: kx, y: oben }, end: { x: kx + kb, y: oben }, thickness: 0.25 * PT, color: grau });
      page.drawText(winAnsi(planart.stempel), { x: kx + 3 * PT, y: oben - 3 * PT, size: 2 * PT, font, color: grau });
    }
  }
  // 107-12: fallback note right above the title block, right-aligned with it (the scale bar sits at the drawing's left edge)
  if (ableitungsVermerk) {
    const txt = `${VERMERK_DRUCK.zeichen} ${winAnsi(ableitungsVermerk)}`;
    const groesse = 2.5 * PT;
    page.drawText(txt, { x: kx + kb - fett.widthOfTextAtSize(txt, groesse), y: ky + kh + artH + 1.5 * PT, size: groesse, font: fett, color: farbe(VERMERK_DRUCK.linie) });
  }
  // Status legend of the lens (colour from the ONE table; hidden statuses are not listed).
  let lx = kx + 3 * PT;
  const ly = ky + 3 * PT;
  for (const s of ["bestand", "abbruch", "neubau"]) {
    if (brille && brille.sicht?.[s] === "aus") continue;
    page.drawRectangle({ x: lx, y: ly, width: 4 * PT, height: 2.6 * PT, color: farbe(statusFarbe(s)), borderColor: rgb(0.2, 0.2, 0.2), borderWidth: 0.15 * PT });
    // D-115-44: the demolition swatch carries its cross, so the legend explains the x — x — x line in black and white too
    if (istAbbruch(s)) {
      const g = (ABBRUCH_KREUZ_MM.groesse_mm / 2) * PT, cx = lx + 2 * PT, cy = ly + 1.3 * PT;
      page.drawLine({ start: { x: cx - g, y: cy - g }, end: { x: cx + g, y: cy + g }, thickness: 0.18 * PT, color: rgb(0.1, 0.1, 0.1) });
      page.drawLine({ start: { x: cx - g, y: cy + g }, end: { x: cx + g, y: cy - g }, thickness: 0.18 * PT, color: rgb(0.1, 0.1, 0.1) });
    }
    page.drawText(winAnsi(STATUS_DARSTELLUNG[s].label), { x: lx + 5.5 * PT, y: ly + 0.5 * PT, size: 2.3 * PT, font });
    lx += 26 * PT;
  }

  // 106-11: the note box in the free strip left of the title block (never covered by the drawing: blattLayout keeps the
  // drawing above the title block height). Dashed border + "?" + words; colours are the light warning tokens (VERMERK_DRUCK).
  const vermerk = vermerkZeilen(modellstand, undefined, { markiert: grafik.markiert ? grafik.markiert.length : undefined });
  if (vermerk) {
    const vx = RAND.links * PT, vb = Math.min(160, lay.breite_mm - RAND.links - RAND.sonst - RAND.kopfB - 6) * PT;
    const vy = RAND.sonst * PT, vh = RAND.kopfH * PT;
    page.drawRectangle({ x: vx, y: vy, width: vb, height: vh, color: farbe(VERMERK_DRUCK.flaeche), borderColor: farbe(VERMERK_DRUCK.linie),
      borderWidth: 0.7 * PT, borderDashArray: VERMERK_DRUCK.strich.split(/\s+/).map((n) => Number(n) * 2 * PT) });
    // the sign: "?" in a dashed square, top left
    page.drawRectangle({ x: vx + 3 * PT, y: vy + vh - 12 * PT, width: 9 * PT, height: 9 * PT, borderColor: farbe(VERMERK_DRUCK.linie), borderWidth: 0.5 * PT,
      borderDashArray: [1.5 * PT, 1 * PT] });
    page.drawText(VERMERK_DRUCK.zeichen, { x: vx + 5.3 * PT, y: vy + vh - 10.6 * PT, size: 7 * PT, font: fett, color: farbe(VERMERK_DRUCK.linie) });
    const tx = vx + 15 * PT, maxB = vb - 18 * PT;
    page.drawText(kuerzen(winAnsi(vermerk.titel), fett, 4.2 * PT, maxB), { x: tx, y: vy + vh - 8.5 * PT, size: 4.2 * PT, font: fett, color: farbe(VERMERK_DRUCK.linie) });
    vermerk.zeilen.forEach((z, i) => {
      page.drawText(kuerzen(winAnsi(z), font, 2.6 * PT, maxB), { x: tx, y: vy + vh - (15.5 + i * 4.6) * PT, size: 2.6 * PT, font, color: rgb(0.08, 0.08, 0.1) });
    });
  }
  return { format: lay.format, vermerk: !!vermerk };
}

/**
 * PDF with the plan at true scale and a title block.
 * 106-11: `modellstand` (planStand.js ModellStand) goes into the title block row "Modellstand", into the PDF keywords (machine
 * readable, read back by the plan list) and - when AI changes are unreleased or the state is unknown (null/undefined counts as
 * unknown) - into the dashed note box left of the title block. There is deliberately no option to print without the note.
 * @param {ReturnType<typeof planGrafik>} grafik
 * 107-12: `ableitungsVermerk` (text, e.g. RUECKFALL_VERMERK of ansichtszustand.js) is printed above the title block when walls of the
 * sheet come from the bands instead of the solid — a fallback is never silent; null/absent = nothing printed (byte-identical).
 * 115-10: `planart` (planart.js planartKopf) adds the plan-type block above the title block; null/absent = byte-identical.
 * @param {{massstab: number, projekt?: string, planinhalt?: string, brille?: any, plannummer?: string, datum?: string, modellstand?: import("@core/lib/zeigen/planStand.js").ModellStand|null, ableitungsVermerk?: string|null, planart?: import("@core/lib/plan/planart.js").PlanartKopf|null}} kopf
 * @returns {Promise<{bytes: Uint8Array, format: string, vermerk: boolean}>}  vermerk: the sheet carries the note.
 */
export async function vektorPlanPdf(grafik, { massstab, projekt = "", planinhalt = "", brille = null, plannummer = "", datum = "", modellstand = null, ableitungsVermerk = null, planart = null }) {
  if (!grafik.bbox) throw new Error("Keine Zeichnung auf diesem Geschoss.");
  blattLayout(grafik.bbox, massstab, planartHoehe_mm(planart)); // throws before a document exists when the drawing does not fit
  const doc = await PDFDocument.create();
  // 105-19: /Lang (sheet text is German) and /Title shown in the viewer's title bar; same title text as before.
  // W0-F6: dynamic import, so the entry's preload map does not name the helper's chunk.
  const { pdfLibMetadaten } = await import("@core/lib/pdfMetadaten.js");
  pdfLibMetadaten(doc, { titel: `${projekt} — ${planinhalt} 1:${massstab}`, betreff: projekt });
  doc.setCreator("BIT-Atelier");
  doc.setKeywords([modellstandMetadaten(modellstand)]);
  const { format, vermerk } = await blattZeichnen(doc, {}, grafik, { massstab, projekt, planinhalt, brille, plannummer, datum, modellstand, ableitungsVermerk, planart });
  return { bytes: await doc.save(), format, vermerk };
}

/**
 * W-1118-21: a plan set - several sheets (floor plan per storey, sections) in ONE PDF, every sheet at true scale on the smallest
 * DIN format it fits on, drawn by the page routine of the single sheet. Sheets are numbered "01/n" unless they bring a number.
 * @param {Array<{grafik: ReturnType<typeof planGrafik>, planinhalt: string, massstab: number, plannummer?: string, ableitungsVermerk?: string|null}>} blaetter
 *   sheets without a drawing (bbox null) are left out
 * @param {{projekt?: string, brille?: any, datum?: string, modellstand?: import("@core/lib/zeigen/planStand.js").ModellStand|null, planart?: import("@core/lib/plan/planart.js").PlanartKopf|null}} [kopf]
 *   planart (115-10): the plan type of the set, printed on every sheet; null/absent = the sheets as before
 * @returns {Promise<{bytes: Uint8Array, blaetter: Array<{planinhalt: string, format: string, massstab: number}>, vermerk: boolean}>}
 * @throws when no sheet carries a drawing, or one does not fit on A0 at its scale
 */
export async function plansatzPdf(blaetter, { projekt = "", brille = null, datum = "", modellstand = null, planart = null } = {}) {
  const mit = (Array.isArray(blaetter) ? blaetter : []).filter((b) => b?.grafik?.bbox);
  if (!mit.length) throw new Error("Kein Blatt mit Zeichnung — der Plansatz ist leer.");
  for (const b of mit) blattLayout(/** @type {any} */ (b.grafik.bbox), b.massstab, planartHoehe_mm(planart));
  const doc = await PDFDocument.create();
  const { pdfLibMetadaten } = await import("@core/lib/pdfMetadaten.js");
  pdfLibMetadaten(doc, { titel: `${projekt} — Plansatz 1:${mit[0].massstab}`, betreff: projekt });
  doc.setCreator("BIT-Atelier");
  doc.setKeywords([modellstandMetadaten(modellstand)]);
  const schriften = {};
  const fertig = [];
  let vermerk = false;
  for (let i = 0; i < mit.length; i += 1) {
    const b = mit[i];
    const r = await blattZeichnen(doc, schriften, b.grafik, { massstab: b.massstab, projekt, planinhalt: b.planinhalt, brille, datum, modellstand,
      plannummer: b.plannummer || `${String(i + 1).padStart(2, "0")}/${String(mit.length).padStart(2, "0")}`, ableitungsVermerk: b.ableitungsVermerk ?? null, planart });
    fertig.push({ planinhalt: b.planinhalt, format: r.format, massstab: b.massstab });
    vermerk = vermerk || r.vermerk;
  }
  return { bytes: await doc.save(), blaetter: fertig, vermerk };
}

/** Characters the standard PDF fonts can encode (WinAnsi = Windows-1252): Latin-1 plus the cp1252 extras. */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/**
 * Text the standard PDF fonts can draw: characters outside Windows-1252 become "?" (pdf-lib throws on them; element names come
 * from people and agents and may hold anything); the minus sign U+2212 becomes an en dash.
 * @param {string} s @returns {string}
 */
export function winAnsi(s) {
  return Array.from(String(s ?? "")).map((c) => {
    if (c === "−") return "–"; // 115-02: the minus of level marks (koteText, U+2212) has no WinAnsi code; the en dash is as wide as a digit
    const n = c.codePointAt(0) ?? 0;
    // 0x20-0x7E ASCII, 0xA0-0xFF Latin-1; 0x80-0x9F are the cp1252 extras, reachable only through their own characters
    return (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || WIN_ANSI_EXTRA.includes(c) ? c : "?";
  }).join("");
}

/**
 * Cuts a line with "…" so it fits a width.
 * @param {string} s @param {any} f  pdf-lib font. @param {number} groesse  Font size in pt. @param {number} breite  Width in pt.
 * @returns {string}
 */
function kuerzen(s, f, groesse, breite) {
  if (f.widthOfTextAtSize(s, groesse) <= breite) return s;
  let t = s;
  while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, groesse) > breite) t = t.slice(0, -1);
  return `${t}…`;
}
