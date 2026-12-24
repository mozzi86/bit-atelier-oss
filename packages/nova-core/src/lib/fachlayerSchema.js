// Fachlayer schema versions and migrations (Plan 87-07).
//
// Why: every planning tab stores one untyped JSON blob in the BimModel record
// (werkstatt_layer, netz_layer, … — register in .planning/FACHLAYER-SCHEMA.md and the
// head of @designer/lib/useFachlayer.js). None of them carried a version, so a second
// client (Supabase, desktop) or a later field change had no way to tell an old blob
// from a new one. This module gives every layer a version `v`, migrates old blobs on
// load (deterministic chain v → v+1 → …) and stamps `updatedAt` on save.
//
// In:  a layer field name and its raw blob. Out: the blob at the current version
//      (same object when nothing changed), plus the version table.
// No React, no I/O — the hooks (useFachlayer, useSketchLayer, BcfIssues, …) call this.

/**
 * Current schema version per layer field. A blob without `v` is version 0. Bump a
 * version only together with a migration in MIGRATIONEN — never silently.
 * @type {Record<string, number>}
 */
export const LAYER_VERSION = {
  werkstatt_layer: 7, // 107-11: optional `dachschraege_quelle`, `kniestock_m` at a unit type (einheiten[]); 115-12: optional `raumHand`
  netz_layer: 1,
  aussenanlagen_layer: 1,
  entwaesserung_layer: 1,
  brandschutz_layer: 1,
  statik_layer: 1,
  schallschutz_layer: 1,
  raumklima_layer: 1,
  sketch_layer: 2, // 72-05: optional `strokes` (freehand ink)
  befunde_layer: 1,
  lieferung_layer: 2, // 66-15: optional `geschosse` per delivery
  pruefung_layer: 1,
  betrieb_layer: 1, // Plan 2030 B2: { abnahme, gewaehrleistung_monate, typen{ "<IfcClass>|<type>": { hersteller, modell, gewaehrleistung_monate, wartung_monate, wartung } } } handover to operation (@ifc/lib/betriebUebergabe.js); ONE writer: BetriebUebergabeKarte
  bauaufnahme_layer: 1, // 73-09 (BauaufnahmePanel)
  brandschutz_vermerke_layer: 1, // 73-13 rest (BrandschutzPlanner, { abweichungen })
  barrierefreiheit_layer: 1, // 73-13 rest (BarrierefreiheitPlanner, { abweichungen })
  schallschutz_vermerke_layer: 1, // 73-13 rest (SchallschutzPlanner summary, { abweichungen })
  bauteil_attribute_layer: 1, // 97-02: { attribute: { [wt-/hull-id]: {status, kg, gewerk, …} } }
  massing_layer: 6, // 98-01: { koerper[], gruppen{nr → definition}, naechsteId } (massing/massingModell.js); 107-05: optional `loecher`; 107-06: optional `oeffnungen`; 107-07: optional `hilfslinien`; 107-08: optional body fields `guid`, `spiegel`, `massstab`, `bauteil_typ`, `bauteil_typ_quelle`, `status`; 107-10: optional `dach`
  aufbauten_layer: 1, // 107-03: { aufbauten: { "<id>": { name, skins[] } } } project build-ups (bauteil/aufbauten.js, D-BK-22)
  solidrelationen_layer: 1, // 107-10: { relationen: [{ id, ziel_guid, operator_guid, operation, aktiv }] } stored solid element operations (bauteil/seo.js); the target stays unchanged, the result is derived
  csg_cache_layer: 1, // 107-14: { eintraege: { "<guid>|<art>": { pruefsumme, ort, objekt_id, inhalt, groesse_bytes, dreiecke, volumen_m3, quelle, warnung, erzeugt } } } — mesh CACHE of the CSG core, never a source (csg/cache.js, D-BK-08a)
  ansicht_layer: 1, // 107-12 / 55-01: { ausschnitte: [...], ebenen: [...], kombinationen: { name: [ids] }, regel_vorlagen?: [{ id, name, regeln }] } saved views + optional graphic-rule presets (UEB-04); parameters only, never geometry (D-BK-08a). regel_vorlagen is additive on v1 (absent → []). 115-04: additive view fields plan_drehung (0|90|180|270, floor plan on screen) and blatt_drehung (0|90|180|270|null, sheet orientation PDF/DXF; null = as on screen), absent → 0 / null (plan/planDrehung.js ansichtDrehung). 115-10: additive field plan_arten { "<plan key>": { planart, fachrichtung, felder } } = plan type per plan (plan/planart.js), absent → none.
  expose_layer: 1, // W-1118-28: { dach, kamin, aussentreppen[], umfeld{flaechen, bordsteine, hecken, mauern, baeume, straeucher, baumring, nachbarn}, blicke[] } — what the exposé picture needs beyond the building elements (designer lib/exposeSzene.js); m, model axes
  material_layer: 1, // 115-06 (W-1115-06): { dach?, sockel?, fenster_rahmen?, gaube_front?, gaube_wangen?, gaube_dach? } catalogue material keys of the building model's roles (bauteil/materialZuweisung.js); the facade stays the studio value huelle_erscheinung; a draft field of the studio
  gelaende_layer: 1, // W-1118-23: { punkte: [{ x, z, bestand_m?, neu_m? }] } terrain heights typed per building corner, model metres, m relative to ±0,00 (massing/gelaendeEcken.js); ONE writer: the BIM studio card "Gelände je Gebäudeecke"
  baugrube_layer: 1, // Musterhaus 07.12.2026: { arbeitsraum_m, boeschung_grad, mutterboden_m, … } assumptions of the building pit (massing/baugrube.js BAUGRUBE_STANDARD; missing keys take the defaults); writers: the tab "Baugrube" (BaugrubePanel, useFachlayer) and MCP modell_feld_setzen
  kollision_layer: 1, // PLAN-10X V8 13.12.2026: { status: { "<kanteId>|<gegen>|<gegenId>": { stand: "offen"|"erledigt"|"akzeptiert", notiz?, am } } } tick-off state of the clash check structure ↔ building services (@designer/lib/kollisionStatus.js); the findings are derived, never stored; ONE writer: the card "Kollisionen Tragwerk / TGA" (HVAC tab)
  bauteilblatt_layer: 1, // 15.12.2026: { blaetter: [{id, art, titel, parameter, saetze, lv_id, notiz, quelle}], aktiv, format } component sheets (bauteil/bauteilZeichnung.js); writer: the tab "Bauteilzeichnungen" (useFachlayer)
};

/**
 * Migrations per layer: index i turns version i into i + 1. Pure functions that return
 * a NEW object; they never mutate their input. Version 0 → 1 is the identity for every
 * layer today (only `v` is added) — the table exists so the next real change has a
 * place to go and a test to pass.
 * @type {Record<string, Array<(wert: any) => any>>}
 */
export const MIGRATIONEN = {
  ...Object.fromEntries(Object.keys(LAYER_VERSION).map((feld) => [feld, [(wert) => wert]])),
  // werkstatt_layer 1 → 2 (86-05b): two OPTIONAL fields appear — `riegelMinFlaeche_m2` (m²,
  // missing = 120 = solver default) and `gewaehlterVorschlag` (missing = none). Nothing has
  // to be rewritten: a v1 blob is a valid v2 blob, the workshop defaults fill the gaps.
  // werkstatt_layer 2 → 3 (75-12): one OPTIONAL field — `raumGrenzen` (interior-wall offsets
  // per wall, m; missing = {} = no wall moved). A v2 blob is a valid v3 blob.
  // werkstatt_layer 3 → 4 (86-04): two OPTIONAL fields — `zerlegung` ("auto" | "rand", missing =
  // "auto") and `geschosseJeRiegel` ({ "<k>": n }, missing = every bar has `storeys`).
  // werkstatt_layer 4 → 5 (75-10): one OPTIONAL field — `bewertungsGewichte` (project weights of
  // the variant evaluation; missing = office standard).
  // werkstatt_layer 5 → 6 (107-11, D-BK-14): a unit type in `einheiten[]` may carry OPTIONAL `dachschraege_quelle` ("geometrie" |
  // "hand"; missing = "hand" = the typed-in `dachschraege` as before) and `kniestock_m` (m, knee wall of the roof storey; missing =
  // KNIESTOCK_STANDARD_M of dachschraegenAnteile.js). A v5 blob is a valid v6 blob — nothing to rewrite.
  // werkstatt_layer 6 → 7 (115-12, D-115-47): one OPTIONAL field — `raumHand` ({ "<level>|<zoneName>": { versatzU_m, versatzV_m,
  // laengeU_m, laengeV_m } }, m in the room's own frame; rooms sized / moved by hand in the apartment planner; missing = {} = every
  // room follows the rules). A v6 blob is a valid v7 blob — nothing to rewrite.
  werkstatt_layer: [(wert) => wert, (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert })],
  // lieferung_layer 1 → 2 (66-15): each delivery may carry `geschosse` (storey names the
  // section covers; missing/empty = same-named storey or whole building). A v1 blob is a
  // valid v2 blob — lieferplan.normalisiereLayer fills the missing list with [].
  lieferung_layer: [(wert) => wert, (wert) => ({ ...wert })],
  // sketch_layer 1 → 2 (72-05): optional `strokes` (freehand ink, [x m, y m, pressure] points).
  // A v1 sketch is a valid v2 sketch without ink — nothing to rewrite.
  sketch_layer: [(wert) => wert, (wert) => ({ ...wert })],
  // massing_layer 1 → 2 (107-05): a body (`koerper[].loecher`) and a group definition (`gruppen[nr].loecher`) may carry
  // OPTIONAL inner rings (courtyards, Pkt[][] in m, same frame as `profil`); missing = no holes. A v1 blob is a valid v2 blob —
  // nothing to rewrite (the orientation is normalised on reading, massingModell.geometrie, never in the store).
  // massing_layer 2 → 3 (107-06): a body and a group definition may carry OPTIONAL `oeffnungen` [{kante, u, width, height, sill}]
  // (openings pushed through a wall-like body; kante = edge i of the STORED outer ring, profil[i] → profil[i+1], independent of the
  // orientation convention; u/width/height/sill in m like the wall openings); missing = no openings. A v2 blob is a valid v3 blob — nothing to rewrite.
  // massing_layer 3 → 4 (107-07): the layer may carry an OPTIONAL list `hilfslinien` [{id, art: "gerade"|"strecke"|"punkt", a{x,y}, b?{x,y}}]
  // (guide lines / points of the modeller, site m; snap targets only, never printed or exported, D-BK-16); missing = none. A v3 blob
  // is a valid v4 blob — nothing to rewrite.
  // massing_layer 4 → 5 (107-08): a body may carry OPTIONAL `guid` (22 characters IFC base-64, written lazily, never copied),
  // `spiegel` (boolean, mirror of the instance about its local y axis), `massstab` {x, y, z} (instance scale, default 1),
  // `bauteil_typ` (key of BAUTEIL_TYPEN), `bauteil_typ_quelle` ("automatisch" | "nutzer" | "zurueckgenommen") and `status`
  // (bestand/neubau/abbruch/temporaer); missing = untyped body as before, identity transform, derived GUID. A v4 blob is a valid
  // v5 blob — nothing to rewrite (old bodies stay untyped until their next change of form, D-BK-09).
  // massing_layer 5 → 6 (107-10): a body and a group definition may carry an OPTIONAL roof `dach` {form, neigung_grad, firstrichtung}
  // (form "flach" | "sattel" | "walm" | "pult", slope in degrees, ridge "laengs" | "quer" to the longest side; faces derived by
  // bauteil/dachGeometrie.js, never stored); missing = no roof, the body reads as before. A v5 blob is a valid v6 blob.
  massing_layer: [(wert) => wert, (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert }), (wert) => ({ ...wert })],
};

/** @param {unknown} feld @returns {feld is string} true for a registered layer field */
export function istFachlayer(feld) {
  return typeof feld === "string" && Object.prototype.hasOwnProperty.call(LAYER_VERSION, feld);
}

/**
 * Migrate a stored blob to the current version of its field.
 * - Unknown field or non-object blob (null, array, primitive): returned unchanged,
 *   `migriert: false` — the caller keeps its own default handling.
 * - Blob newer than this code: returned unchanged with `zuNeu: true` (a newer client
 *   wrote it; do not downgrade, do not touch).
 * - Otherwise every migration from `v` up to LAYER_VERSION runs; the result carries `v`.
 * @param {string} feld layer field name, e.g. "werkstatt_layer"
 * @param {any} wert stored blob
 * @returns {{wert: any, migriert: boolean, von: number, nach: number, zuNeu?: boolean}}
 */
export function migrateLayer(feld, wert) {
  const ziel = istFachlayer(feld) ? LAYER_VERSION[feld] : null;
  if (ziel === null || !wert || typeof wert !== "object" || Array.isArray(wert)) {
    return { wert, migriert: false, von: 0, nach: ziel ?? 0 };
  }
  const von = Number.isInteger(wert.v) && wert.v >= 0 ? wert.v : 0;
  if (von > ziel) return { wert, migriert: false, von, nach: ziel, zuNeu: true };
  if (von === ziel) return { wert, migriert: false, von, nach: ziel };
  let aktuell = wert;
  for (let i = von; i < ziel; i += 1) {
    const schritt = MIGRATIONEN[feld]?.[i];
    if (typeof schritt !== "function") throw new Error(`Fachlayer ${feld}: Migration ${i} → ${i + 1} fehlt`);
    aktuell = { ...schritt(aktuell), v: i + 1 };
  }
  return { wert: aktuell, migriert: true, von, nach: ziel };
}

/**
 * The blob as it is written: current `v` and `updatedAt` (ISO 8601, client clock —
 * groundwork for a later sync decision, D-P87-01). Non-object blobs pass through.
 * @param {string} feld layer field name
 * @param {any} wert blob to save
 * @param {Date} [jetzt] for tests
 * @returns {any}
 */
export function stempelFuerSave(feld, wert, jetzt = new Date()) {
  if (!istFachlayer(feld) || !wert || typeof wert !== "object" || Array.isArray(wert)) return wert;
  return { ...wert, v: LAYER_VERSION[feld], updatedAt: jetzt.toISOString() };
}
