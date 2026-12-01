// Bauteil-Klassifizierung (Phase 25 — AVA filter-basierte Mengenermittlung).
// Liefert eine normalisierte, flache Liste klassifizierter Bauteile
//   { id, kind, kg, gewerk, schicht:string[], status, mengen:{area,volume,length,count} }
// als gemeinsame Quelle für die Filter-Engine (src/lib/avaFilters.js) — nach dem
// NOVA-AVA-Leitprinzip: Menge = WAS-Filter (KG/Gewerk/Schicht) ∩ ZUSTAND-Filter (Status).
//
// Ein echter IFC-Import (web-ifc, Archicad-Property-Sets/Klassifizierung) ist bewusst
// OUT-OF-SCOPE dieser Phase — ein späterer Importer müsste NUR dieselbe Liste befüllen
// (Property-Sets → kg/gewerk/schicht/status mappen), danach greifen dieselben Filter
// unverändert. Das grobe BIT-BIM-Demo-Modell nutzt dieselbe Methode bei niedrigerer
// Granularität (synthHull-Fallback für Modelle ohne gezeichnete Custom-Elemente).
//
// ALLE Vokabulare sind [ASSUMED] überschreibbare Projekt-Defaults — KEINE
// normverbindlichen Kostengruppen (DIN 276 nur als Orientierung, Schichten aus den
// Demo-Composites gespiegelt, Gewerke aus den bestehenden trade-Werten).
//
// Self-contained: KEINE @/-Alias-Imports (node-Smoke-Testbarkeit, Muster src/lib/fire.js)
// — Geometrie-Helfer inline (Polygonfläche/-umfang; die frühere Kopiervorlage
//   @ava/lib/bimQuantities.js ist in Phase 33/W3 entfallen).
// Einzige Ausnahme: der paket-interne, ebenfalls isomorphe Katalog-Resolver (kataloge.js),
// weil die Status-Normalisierung genau EINMAL existieren darf (T-33-04).

import { normalisiereStatus } from "./kataloge.js";
// 89-03: workshop components (walls/doors) as classified elements.
import { werkstattBauteile } from "./werkstattBauteile.js";
import { aufbauById, aufbauVon } from "./bauteil/aufbauten.js";
import { oeffnungsGroesse, kniestockGeometrie, createBuildingModel } from "./buildingModel.js";
import { treppeBerechnen, mitTreppenLoechern } from "./bauteil/treppe.js"; // 108-06: stair quantities, slab area minus the derived openings
import { istUTreppe, treppeUBerechnen, treppeUMengen } from "./bauteil/treppeU.js"; // 115-13: two-flight stair with landing
import { istWTreppe, treppeWBerechnen, treppeWMengen } from "./bauteil/treppeW.js"; // 115-13 part 2: winder stair
import { gelaenderLinien, gelaenderLaenge } from "./bauteil/treppeGelaender.js"; // 115-13 part 2: railing quantities
import { gaubeBerechnen } from "./bauteil/gauben.js"; // 108-13: dormer quantities
import { huellMaterial, gaubeMaterial } from "./bauteil/materialZuweisung.js"; // 115-06: material key per element (quantities by material)
import { vordachBerechnen } from "./bauteil/vordach.js"; // W-1118-29: canopy quantities
import { globalesDach } from "./bauteil/dachGeometrie.js";
import { huellProfile, giebelZuschlag_m2 } from "./bauteil/giebel.js"; // 108-03: gable area above the knee wall
import { deckenUmriss } from "./bauteil/deckenRand.js"; // 108-03 follow-up: slab outline inset by the envelope insulation
import { attributeVon, istAbgeleitet } from "./bauteil/attribute.js";
import { wandHoehe, stuetzenHoehe, geschosshoehe, gesamtHoehe, geschosseAus, oberkanteFolgtGeschoss, raumHoehe, elevationOf } from "./bauteil/hoehen.js";
import { untergeschosseAnzahl } from "./bauteil/ebenen.js";
import { erdmassenZwischen } from "./massing/gelaendeEbenen.js"; // 108-10: earthworks between existing and new ground
import { autoEnvOpenings, eingangDesDatensatzes } from "./bauteil/regelOeffnungen.js"; // 108-04: rule windows and entrance as quantity rows
import { oeffnungsMasse } from "./bauteil/oeffnungen.js";

// Defensive, nicht-negative, endliche Zahl.
const num = (x) => Math.max(0, Number(x) || 0);

// --- Inline-Geometrie (bewusst lokal, kein Paket-übergreifender Import) --------------

const polygonArea = (pts) => {
  if (!pts || pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.z - b.x * a.z;
  }
  return Math.abs(s) / 2;
};

const polygonPerimeter = (pts) => {
  if (!pts || pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return s;
};

const wallLength = (w) =>
  w?.a && w?.b ? Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) : 0;

// Default-Footprint (Kopie aus buildingModel.js DEFAULT_FOOTPRINT — nicht importiert).
const DEFAULT_FOOTPRINT = [
  { x: -10, z: -7 },
  { x: 10, z: -7 },
  { x: 10, z: 7 },
  { x: -10, z: 7 },
];

// --- Klassifizierungs-Vokabulare (überschreibbare Projekt-Defaults) -------------------

// [ASSUMED A1] Kostengruppen-Katalog: DIN-276-Bauteilgruppen als Basis, projektspezifisch
// erweiterbar (Feingliederung eines Referenzprojekts wie „342 Nichttragende Innenwände" bewusst
// NICHT hart kodiert). KEINE normverbindliche Zuordnung.
export const KG_KATALOG = {
  "320": "Gründung, Unterbau",
  "330": "Außenwände / Vertikale Baukonstruktionen",
  "340": "Innenwände",
  "350": "Decken / Horizontale Baukonstruktionen",
  "360": "Dächer",
  "390": "Sonstige Baukonstruktionen",
};

// [ASSUMED A2] Gewerke: exakt die bestehenden trade-Werte des LV + Trockenbau.
export const GEWERKE = ["Rohbau", "Ausbau", "Fassade", "TGA", "Dach", "Erdarbeiten", "Trockenbau"];

// [ASSUMED A3] Schicht-/Baustoff-Katalog: spiegelt die WALL_COMPOSITES-Skins des
// Demo-Modells (Stahlbeton/Klinker/Dämmung/KS/GK/Holz) + Putz. Reale Baustoffe wie
// Asbest fehlen bewusst — genau das erzeugt die gewollte Lücken-Warnung (0 Treffer).
export const SCHICHTEN = ["Stahlbeton", "Klinker", "Dämmung", "Kalksandstein", "Gipskarton", "Holz", "Putz"];

// [ASSUMED A4] Status-Achse (ZUSTAND-Filter). KEIN Default mehr: ein Bauteil ohne
// belegten Status ist `null` ("unbekannt"), nicht "neubau" (Phase 33 / L8).
// 107-12 (D-BK-21, decided 24.10.2026): "temporaer" (IFC4 TEMPORARY, catalogue row since 107-08) is a value of this axis now — the
// AVA filter and the condition fields offer it (appended last, so the order of the three legal statuses stays). The counter
// statusZaehler still counts it under "ohne": the visibility bar of the IFC viewer has four buttons (open point of 107-12-SUMMARY).
export const STATUS_WERTE = ["abbruch", "neubau", "bestand", "temporaer"];
export const STATUS_LABEL = { abbruch: "Abbruch", neubau: "Neubau", bestand: "Bestand", temporaer: "Temporär" };

// Sentinel für die UI: `status === null` ist ein echter Zustand („das Modell sagt es
// nicht") und muss sichtbar sein. Ein leeres Select-Feld würde als „egal" gelesen.
export const STATUS_UNBEKANNT = "unbekannt";
export const STATUS_WERTE_UI = [...STATUS_WERTE, STATUS_UNBEKANNT];

// --- Status-Normalisierung: GENAU EINE Stelle (T-33-04) ---------------------------------
//
// Jeder Pfad im Repo, der einen Status-Rohwert sieht (IFC-Pset, Pipeline-Export,
// Filter-Eingabe, Import-Bundle), ruft `normalizeStatus`. Die Abbildung selbst steht
// im Katalog `StatusKonvention` (büroweit editierbar) und wird von
// `kataloge.normalisiereStatus` aufgelöst — hier liegt bewusst KEINE zweite Tabelle.
//
// Ein Casing-Mismatch ("Bestand" vs. "bestand") ergäbe sonst 0 Treffer OHNE
// Fehlermeldung; deshalb ist ein unbekannter Wert `null` PLUS Warnung, nie ein Default.

/**
 * Status-Rohwert → interne Schreibweise (`"bestand"|"neubau"|"abbruch"|"temporaer"|null`; temporaer seit 107-08).
 * @param {*} raw Rohwert aus IFC-Pset, Pipeline oder UI.
 * @param {object|null} snapshot optionaler Katalog-Snapshot (`{ StatusKonvention: [...] }`).
 * @returns {"bestand"|"neubau"|"abbruch"|"temporaer"|null}
 */
export function normalizeStatus(raw, snapshot = null) {
  return normalisiereStatus(raw, snapshot);
}

/** 89-04 (D-BW-03): display text of an element without status in the viewer and counters. */
export const STATUS_OHNE_LABEL = "ohne Status";

/**
 * Count elements per status (89-04). `null`/unknown values count as "ohne" — never as "neubau". "temporaer" (107-08, axis value since
 * 107-12) still counts as "ohne" here: the IFC viewer's visibility bar has no fifth button yet (see STATUS_WERTE).
 * @param {Array<{status?: string|null}>} elemente classified or IFC elements
 * @returns {{abbruch: number, neubau: number, bestand: number, ohne: number}}
 */
export function statusZaehler(elemente = []) {
  const z = { abbruch: 0, neubau: 0, bestand: 0, ohne: 0 };
  for (const el of elemente || []) {
    const s = el?.status;
    if (s === "abbruch" || s === "neubau" || s === "bestand") z[s] += 1;
    else z.ohne += 1;
  }
  return z;
}

/** Anzeigetext eines internen Status — `null` wird sichtbar als „unbekannt". */
export function statusAnzeige(intern) {
  return STATUS_LABEL[intern] || "unbekannt";
}

// --- 73-04 (BEST-04): Erfassungsgrad — the SECOND axis of an element, right below the status axis on
// purpose so nobody opens a second table. Status says WHAT an element is (bestand/abbruch/neubau), the
// Erfassungsgrad says HOW WELL we know it: in a new build the decision creates the geometry (always exact),
// in an existing building the measurement does — element by element with different reliability.
// `null` = visibly unknown; there is NO default anywhere (a silent "gemessen" would turn an assumption
// into a measurement — exactly the liability case this axis exists for).
export const ERFASSUNG_WERTE = ["gemessen", "abgeleitet", "altplan", "angenommen"];
export const ERFASSUNG_LABEL = { gemessen: "Gemessen", abgeleitet: "Abgeleitet", altplan: "Altplan", angenommen: "Annahme" };
/** Reliability rank (higher = better known); a finding may only raise it (73-10 "hochstufen"). */
export const ERFASSUNG_RANG = Object.freeze({ angenommen: 1, altplan: 2, abgeleitet: 3, gemessen: 4 });
export const ERFASSUNG_UNBEKANNT = "unbekannt";

// Raw spellings seen in IFC psets, survey exports and the UI → internal value. Unknown → null (no default).
const ERFASSUNG_SYNONYME = {
  gemessen: "gemessen", aufmass: "gemessen", "aufmaß": "gemessen", scan: "gemessen", punktwolke: "gemessen", measured: "gemessen",
  abgeleitet: "abgeleitet", derived: "abgeleitet", interpoliert: "abgeleitet",
  altplan: "altplan", archivplan: "altplan", bestandsplan: "altplan", "as-built": "altplan", asbuilt: "altplan",
  angenommen: "angenommen", assumed: "angenommen", "geschätzt": "angenommen", geschaetzt: "angenommen", regelaufbau: "angenommen",
};

/**
 * Erfassungsgrad raw value → internal spelling, or null. Never a default.
 * @param {*} raw value from IFC pset, survey export or UI (case-insensitive)
 * @returns {"gemessen"|"abgeleitet"|"altplan"|"angenommen"|null}
 */
export function normalizeErfassung(raw) {
  if (raw == null) return null;
  const k = String(raw).trim().toLowerCase();
  return /** @type {any} */ (ERFASSUNG_SYNONYME[k] ?? null);
}

/** Display text of an internal Erfassungsgrad — `null` is visibly "unbekannt". */
export function erfassungAnzeige(intern) {
  return ERFASSUNG_LABEL[intern] || ERFASSUNG_UNBEKANNT;
}

/**
 * 73-04: schema of a documented deviation from a current rule in an existing building (third check exit
 * "Abweichung / Bestandsschutz", 73-13; inherited by 71-10). Defined ONCE here so the check, the finding
 * list and the export share one shape. A deviation is never a pass: it carries a reason, a compensation
 * and the state of the application to the authority.
 */
export const ABWEICHUNG_SCHEMA = Object.freeze({
  felder: Object.freeze(["regel_id", "art", "begruendung", "kompensation", "antrag_status", "datum"]),
  arten: Object.freeze({ bestandsschutz: "Bestandsschutz", abweichung: "Abweichung (Landesbauordnung)", befreiung: "Befreiung" }),
  antragStatus: Object.freeze({ offen: "offen", beantragt: "beantragt", genehmigt: "genehmigt", abgelehnt: "abgelehnt" }),
});

// --- 73-04 (BEST-09): provenance of a build-up (Bauteilaufbau). In an existing building the WALL_COMPOSITES
// are reference values, not the real wall. Acoustics, thermal bridges, building physics and energy keep
// computing (no switch-off) but name their basis and are raised after an opening.
export const AUFBAU_HERKUNFT = Object.freeze({ oeffnung: "Bauteilöffnung", archivplan: "Archivplan", regelaufbau: "Regelaufbau angenommen" });

/**
 * Basis of the build-up figures for the tab header.
 * @param {"neubau"|"bestand"} bauart kind of work (bauartVon)
 * @param {*} herkunft stored provenance (project.aufbau_herkunft) — raw, normalised here
 * @returns {{herkunft: "oeffnung"|"archivplan"|"regelaufbau"|null, text: string|null}} text null in a new
 *   build (the planned build-up IS the truth there)
 */
export function aufbauGrundlage(bauart, herkunft) {
  if (bauart !== "bestand") return { herkunft: null, text: null };
  const h = Object.prototype.hasOwnProperty.call(AUFBAU_HERKUNFT, herkunft) ? /** @type {"oeffnung"|"archivplan"|"regelaufbau"} */ (herkunft) : null;
  if (!h) return { herkunft: null, text: "Bauteilaufbau: Grundlage nicht angegeben — es gelten Regelaufbauten (Richtwerte); im Reiter Bauphysik festlegen." };
  const zusatz = h === "oeffnung" ? "" : " — nach einer Bauteilöffnung hochstufen";
  return { herkunft: h, text: `Bauteilaufbau: ${AUFBAU_HERKUNFT[h]}${zusatz}.` };
}

/**
 * Wie `normalizeStatus`, liefert aber zusätzlich die Warnung für `warnungen[]`.
 * @returns {{status: string|null, warnung: string|null}}
 */
export function normalizeStatusMitWarnung(raw, snapshot = null) {
  const status = normalizeStatus(raw, snapshot);
  if (status) return { status, warnung: null };
  const roh = raw == null || String(raw).trim() === "" ? "(kein Wert)" : String(raw).trim();
  return { status: null, warnung: `Status nicht belegt oder unbekannt: ${roh}` };
}

// --- Auto-Ableitung (überschreibbar durch eigene Element-Attribute) --------------------

// [ASSUMED A3] Composite → Schichten: read from the skins of the ONE build-up table (97-02a,
// bauteil/aufbauten.js; each skin names its AVA layer in `schicht`). Unknown/undefined → [].
export function schichtFromComposite(compositeId) {
  const c = aufbauById(compositeId); // 107-03: project build-ups first, then the constants
  return c ? c.skins.filter((s) => s.schicht).map((s) => /** @type {string} */ (s.schicht)) : [];
}

// [ASSUMED A1] Elementart → Kostengruppe (DIN-276-Orientierung, nicht normverbindlich).
// TGA kinds from IFC distribution classes (ifcImport.kindOf: "IfcDuctSegment" → "ductsegment").
// Before 22.10.2026 they all fell through to KG 390 / "Rohbau" — building services in the shell
// sums. DIN 276:2018-12 KG 400: 410 Abwasser/Wasser/Gas, 420 Wärme, 430 Raumluft, 440 Elektro.
// Pipes, pipe fittings, valves and pumps carry no trade without their IfcDistributionSystem
// (not read yet), so they get the honest group 400 instead of a guess. The trade is "TGA" for
// all of them — the GEWERKE catalogue has no sub-trades; the cost group carries the distinction.
/** @type {Readonly<Record<string, {kg: string, gewerk: string}>>} */
const TGA_KIND = Object.freeze({
  ductsegment: { kg: "430", gewerk: "TGA" }, ductfitting: { kg: "430", gewerk: "TGA" },
  ductsilencer: { kg: "430", gewerk: "TGA" }, airterminal: { kg: "430", gewerk: "TGA" },
  airterminalbox: { kg: "430", gewerk: "TGA" }, damper: { kg: "430", gewerk: "TGA" },
  fan: { kg: "430", gewerk: "TGA" }, airtoairheatrecovery: { kg: "430", gewerk: "TGA" },
  cablesegment: { kg: "440", gewerk: "TGA" }, cablefitting: { kg: "440", gewerk: "TGA" },
  cablecarriersegment: { kg: "440", gewerk: "TGA" }, cablecarrierfitting: { kg: "440", gewerk: "TGA" },
  lightfixture: { kg: "440", gewerk: "TGA" }, outlet: { kg: "440", gewerk: "TGA" },
  switchingdevice: { kg: "440", gewerk: "TGA" }, electricdistributionboard: { kg: "440", gewerk: "TGA" },
  electricappliance: { kg: "440", gewerk: "TGA" }, protectivedevice: { kg: "440", gewerk: "TGA" },
  spaceheater: { kg: "420", gewerk: "TGA" }, boiler: { kg: "420", gewerk: "TGA" },
  burner: { kg: "420", gewerk: "TGA" }, heatexchanger: { kg: "420", gewerk: "TGA" },
  sanitaryterminal: { kg: "410", gewerk: "TGA" }, wasteterminal: { kg: "410", gewerk: "TGA" },
  pipesegment: { kg: "400", gewerk: "TGA" }, pipefitting: { kg: "400", gewerk: "TGA" },
  valve: { kg: "400", gewerk: "TGA" }, pump: { kg: "400", gewerk: "TGA" },
  flowterminal: { kg: "400", gewerk: "TGA" }, flowsegment: { kg: "400", gewerk: "TGA" },
  flowfitting: { kg: "400", gewerk: "TGA" }, tank: { kg: "400", gewerk: "TGA" },
});

export function kgFromKind(kind) {
  if (TGA_KIND[kind]) return TGA_KIND[kind].kg;
  const map = {
    "wall-inner": "340",
    "wall-hull": "330",
    column: "330",
    slab: "350",
    roof: "360",
    floorplate: "320",
    window: "330",
    door: "340",
    zone: "390",
    stair: "351", // 108-06: steckbrief.js "treppe" (KG 351 Deckenkonstruktionen incl. stairs)
    railing: "359", // 115-13 part 2: [ASSUMED] DIN 276 KG 359 "Sonstiges zur KG 350" (stair railings, handrails); some offices book them in 351
    dormer: "361", // 108-13: roof construction
    canopy: "339", // W-1118-29: [ASSUMED] DIN 276 KG 339 "Sonstiges zur KG 330" — a canopy hangs on the outer wall; some offices book it under 369
    earthwork: "310", // 108-10: DIN 276 KG 310 Baugrube / Erdbau
  };
  return map[kind] || "390";
}

// [ASSUMED A2] Elementart → Gewerk (Projekt-Default, im Editor überschreibbar).
export function gewerkFromKind(kind) {
  if (TGA_KIND[kind]) return TGA_KIND[kind].gewerk;
  const map = {
    "wall-inner": "Ausbau",
    "wall-hull": "Rohbau",
    column: "Rohbau",
    slab: "Rohbau",
    roof: "Dach",
    floorplate: "Rohbau",
    window: "Fassade",
    door: "Ausbau",
    zone: "Ausbau",
    stair: "Rohbau", // 108-06
    railing: "Ausbau", // 115-13 part 2: [ASSUMED] metalwork (Schlosser) — finishing trade, not the carcass
    dormer: "Dach", // 108-13
    canopy: "Fassade", // W-1118-29
    earthwork: "Erdarbeiten", // 108-10
  };
  return map[kind] || "Rohbau";
}

// --- Normalisierung ---------------------------------------------------------------------

// Eigenes Attribut auf dem Custom-Element überschreibt die Auto-Ableitung.
const normalizeElement = (raw, id, kind, mengen) => ({
  id,
  kind,
  kg: typeof raw?.kg === "string" && raw.kg ? raw.kg : kgFromKind(kind),
  gewerk: typeof raw?.gewerk === "string" && raw.gewerk ? raw.gewerk : gewerkFromKind(kind),
  schicht: Array.isArray(raw?.schicht)
    ? raw.schicht
    : typeof raw?.schicht === "string" && raw.schicht
      ? [raw.schicht]
      : schichtFromComposite(raw?.composite),
  // 89-04 (D-BW-03): no default. The raw value runs through the ONE normalisation (catalogue
  // StatusKonvention, "Bestand"/"EXISTING" → "bestand"); unknown or missing stays null and is
  // shown as "ohne Status". Before: every element without status became "neubau" (BW-06), so a
  // status filter "neubau" counted elements nobody had classified.
  status: normalizeStatus(raw?.status),
  // 73-07 (BEST-08): optional Erfassungsgrad of a drawn element — only present when the element carries
  // one, so legacy models produce byte-identical elements (AVA quantities of new builds change by 0).
  ...(raw?.erfassung != null ? { erfassung: normalizeErfassung(raw.erfassung) } : {}),
  mengen: {
    area: num(mengen.area),
    volume: num(mengen.volume),
    length: num(mengen.length),
    count: num(mengen.count),
  },
});

/**
 * 115-06: an element with the catalogue key of its assigned material (`material_schluessel`), only when one is assigned — elements
 * without stay byte-identical. The quantity lists group by it (e.g. m² roof covering "Tondachziegel anthrazit matt").
 * @param {any} e element @param {string|null} k catalogue key @returns {any}
 */
const mitMaterialSchluessel = (e, k) => (k ? { ...e, material_schluessel: k } : e);

// --- Synthetische Hülle (Fallback für das grobe Demo-Modell) ----------------------------

// Erzeugt klassifizierte Grund-Bauteile (Außenwände, Bodenplatte, Geschossdecken, Dach)
// aus footprintM + storeys + storeyHeight, damit Grund-Filter (Außenwand/Decke/Dach)
// auch ohne gezeichnete Custom-Elemente sofort Zahlen liefern (RESEARCH §Pitfall 1).
// Feinere Filter (z. B. Trockenbau/Putz) treffen hier bewusst nichts → Lücken-Warnung.
export function synthHull(bimModel) {
  const m = bimModel || {};
  const fp = Array.isArray(m.footprintM) && m.footprintM.length >= 3 ? m.footprintM : DEFAULT_FOOTPRINT;
  const n = Math.max(1, Math.round(num(m.storeys) || 4));
  const sh = num(m.storeyHeight) || 3;
  // 107-02: with a storey table the hull height is the sum of its heights; without it exactly the old `sh * n` (same arithmetic)
  const gq = geschosseAus(m);
  const hSumme0 = Array.isArray(gq) ? gesamtHoehe(n, gq) : null;
  // 107-13 (D-BK-20): basements add their storeys to the hull walls (area, length) and their ceilings to the slabs; 0 = the old figures.
  // [ASSUMED] earth-contact walls and basement ceilings stay in KG 330 / 350 like the storeys above (no own cost group for earth-contact
  // hull elements yet — noted as an open finding in 107-13-SUMMARY, not set silently). Depth = −elevation of the lowest basement (hoehen.js).
  const U = untergeschosseAnzahl(m.untergeschosse);
  const ugTiefe = U > 0 ? -elevationOf(-U, gq) : 0;
  const hSumme = U > 0 ? (hSumme0 != null ? hSumme0 : sh * n) + ugTiefe : hSumme0;
  const nW = n + U; // storeys with a hull wall and a slab above (basements included)
  const area = num(polygonArea(fp));
  const per = num(polygonPerimeter(fp));
  // 108-03 follow-up: the hull slabs end at the insulation of the envelope (deckenRand.js, same polygon as createBuildingModel); the base slab keeps the footprint
  const deckenFlaeche = num(polygonArea(deckenUmriss(fp, aufbauById(m.envComposite)).polygon));
  // 108-02 (D-EFH-01): with a knee wall (pitched global roof + `kniestock_m` on the top storey row) the hull walls of the top storey are
  // only as high as the knee wall (plus the slab offset, buildingModel.kniestockGeometrie — the same numbers as the 3D model and the IFC),
  // and the slab above the top storey is the collar-beam floor clipped to the roof (or dropped above the ridge). null = the old figures.
  const knie = kniestockGeometrie({ footprintM: fp, storeys: n, storeyHeight: sh, geschosse: m.geschosse, deckenDicke: m.huelle_decke_dicke_m, deckenBezug: m.huelle_decke_bezug, dachform: m.dachform, dachneigung: m.dachneigung, wallComposite: m.envComposite });
  const wandH = knie ? (hSumme != null ? hSumme : sh * n) - geschosshoehe(n - 1, gq) + knie.wandHoehe_m : null;
  // 108-03: the gable walls reach the roof — their area above the knee wall is added (same model and roof as 3D and IFC); 0 without a pitched roof
  const giebelPlus = knie ? (() => {
    const mdl = createBuildingModel({ footprintM: fp, storeys: n, storeyHeight: sh, geschosse: m.geschosse, deckenDicke: m.huelle_decke_dicke_m, deckenBezug: m.huelle_decke_bezug, untergeschosse: U, dachform: m.dachform, dachneigung: m.dachneigung });
    return giebelZuschlag_m2(huellProfile(mdl, globalesDach(mdl, m.dachform, m.dachneigung, gq)), mdl);
  })() : 0;
  const kehlArea = knie && knie.kehlbalken ? num(polygonArea(knie.kehlbalken)) : 0;
  // 108-06: the derived stair openings reduce the slab area like the IFC voids do (same model build as 3D and IFC); 0 without stairs
  const treppenLoecher = Array.isArray(m.customStairs) && m.customStairs.length
    ? mitTreppenLoechern(createBuildingModel({ footprintM: fp, storeys: n, storeyHeight: sh, geschosse: m.geschosse, deckenDicke: m.huelle_decke_dicke_m, deckenBezug: m.huelle_decke_bezug, untergeschosse: U, dachform: m.dachform, dachneigung: m.dachneigung }), m.customStairs, gq).loecher.reduce((s, l) => s + l.flaeche_m2, 0)
    : 0;
  const deckenArea = knie ? deckenFlaeche * (nW - 1) + kehlArea - treppenLoecher : treppenLoecher > 0 || deckenFlaeche !== area ? deckenFlaeche * nW - treppenLoecher : null;
  const deckenZahl = knie ? nW - (knie.kehlbalken ? 0 : 1) : nW;

  const el = (id, kind, kg, gewerk, schicht, mengen) => ({
    id,
    kind,
    kg,
    gewerk,
    schicht,
    // 89-04 (D-BW-03): no default — the synthetic hull is derived from the outline, nothing
    // says whether it is new, existing or demolished. Before: fixed "neubau".
    status: null,
    mengen: {
      area: num(mengen.area),
      volume: num(mengen.volume),
      length: num(mengen.length),
      count: num(mengen.count),
    },
  });

  return [
    // Außenwände: Umfang × Geschosshöhe × Geschosse. [ASSUMED] Dicke 24 cm für Volumen.
    mitMaterialSchluessel(el("hull-wall", "wall-hull", "330", "Rohbau", ["Stahlbeton"], {
      area: wandH != null ? per * wandH + giebelPlus : hSumme != null ? per * hSumme : per * sh * n,
      volume: wandH != null ? (per * wandH + giebelPlus) * 0.24 : hSumme != null ? per * hSumme * 0.24 : per * sh * n * 0.24,
      length: per * nW,
      count: 1,
    }), huellMaterial(m.material_layer, "fassade", { huelle_erscheinung: m.huelle_erscheinung })),
    // Bodenplatte. [ASSUMED] Dicke 40 cm für Volumen.
    el("hull-floor", "floorplate", "320", "Rohbau", ["Stahlbeton"], {
      area,
      volume: area * 0.4,
      length: 0,
      count: 1,
    }),
    // Geschossdecken: Grundfläche × Geschosse. [ASSUMED] Dicke 25 cm.
    el("hull-slab", "slab", "350", "Rohbau", ["Stahlbeton"], {
      area: deckenArea != null ? deckenArea : area * nW,
      volume: deckenArea != null ? deckenArea * 0.25 : area * nW * 0.25,
      length: 0,
      count: deckenZahl,
    }),
    // Dach (Flachdach = Grundfläche).
    mitMaterialSchluessel(el("hull-roof", "roof", "360", "Dach", [], {
      area,
      volume: 0,
      length: 0,
      count: 1,
    }), huellMaterial(m.material_layer, "dach")),
  ];
}

// --- Flattener ---------------------------------------------------------------------------

// classifiedElements(bimModel, building) → normalisierte Liste aller klassifizierten
// Bauteile. 1) Gezeichnete Custom-Elemente (customWalls/…/customRoofs, je _idx) werden
// mit Inline-Geometrie vermengt und namespaced (wall-<idx>, column-<idx>, window-<idx>,
// door-<idx>, env-window-<idx>, zone-<idx>, slab-<idx>, roof-<idx> — kollisionsfrei,
// RESEARCH §Pitfall 6). 2) synthHull ergänzt ADDITIV alle Hüllen-Kategorien, deren kind
// nicht bereits custom gezeichnet ist (ohne Custom-Elemente = kompletter Fallback).
// Defensiv: bimModel null → synthHull ohne Throw; alle Mengen endlich (kein NaN/Infinity).
/**
 * @param {any} bimModel BimModel record
 * @param {any} [building] building (fallback storeys)
 * @param {{werkstattZonen?: Array<any>}} [optionen] 89-03: workshop zones (store, " ·WT") → interior
 *   walls/doors as elements "wt-wall-<guid>"/"wt-door-<guid>"
 * @returns {Array<any>}
 */
export function classifiedElements(bimModel, building, optionen = {}) {
  const m = bimModel || {};
  const sh = num(m.storeyHeight) || 3;
  // 107-02: storey source (one height, or the storey table of the record) — wall/column heights come from hoehen.js like 3D, plan and IFC
  const gq = geschosseAus(m);
  const arr = (a) => (Array.isArray(a) ? a : []);
  const els = [];

  // 89-03 (BW-08): workshop components as classified elements — interior walls and interior doors
  // (the envelope pieces are the hull below: no double count). KG/trade/material come with the
  // component (werkstattBauteile), so the quantity rules (KG ∩ trade ∩ layer ∩ status) reach them.
  // Ids "wt-wall-<guid>"/"wt-door-<guid>" stay stable over re-tessellation. Without workshop
  // zones (optionen.werkstattZonen empty/missing) the list is byte-identical to before.
  // Status: normalizeElement still defaults to "neubau" — the D-BW-03 fix belongs to 89-04.
  if (Array.isArray(optionen?.werkstattZonen) && optionen.werkstattZonen.length) {
    const wt = werkstattBauteile(optionen.werkstattZonen, { storeyHeight: sh, geschosse: Array.isArray(gq) ? gq : null }); // 107-02: wall height per storey with a storey table, as in the studio and the IFC export
    wt.waende.filter((w) => !w.huelle).forEach((w) => {
      els.push(normalizeElement({ kg: w.kg, gewerk: w.gewerk, schicht: ["Kalksandstein", "Putz"] }, `wt-wall-${w.guid}`, "wall-inner", {
        area: w.flaeche_m2, volume: w.volumen_m3, length: w.lichteLaenge_m, count: 1,
      }));
    });
    wt.tueren.filter((t) => !t.huelle).forEach((t) => {
      els.push(normalizeElement({ kg: t.kg, gewerk: t.gewerk, schicht: ["Holz"] }, `wt-door-${t.guid}`, "door", { area: 0, volume: 0, length: 0, count: 1 }));
    });
  }

  arr(m.customWalls).forEach((w, i) => {
    const len = num(wallLength(w));
    const h = wandHoehe(w, gq); // 107-02: a wall linked to the storey follows it (before: the frozen `height`)
    els.push(
      normalizeElement(w, `wall-${w?._idx ?? i}`, "wall-inner", {
        area: len * h,
        volume: len * h * (num(w?.thickness) || 0.24), // [ASSUMED] Default-Dicke 24 cm
        length: len,
        count: 1,
      }),
    );
  });

  arr(m.customColumns).forEach((c, i) => {
    const size = num(c?.size) || 0.3; // [ASSUMED] Default-Querschnitt 30 cm
    els.push(
      normalizeElement(c, `column-${c?._idx ?? i}`, "column", {
        area: 0,
        volume: size * size * stuetzenHoehe(c, gq),
        length: stuetzenHoehe(c, gq),
        count: 1,
      }),
    );
  });

  // 107-04: an opening without a filling (kind "oeffnung") is a hole, neither a window nor a door: it is not counted as a piece here
  // (before, it fell into the window branch and counted as a window of the type size)
  arr(m.customWindows).forEach((o, i) => {
    if (o?.kind === "oeffnung") return;
    const kind = o?.kind === "door" ? "door" : "window";
    els.push(
      normalizeElement(o, `${kind}-${o?._idx ?? i}`, kind, {
        area: 0,
        volume: 0,
        length: 0,
        count: 1,
      }),
    );
  });

  arr(m.envOpenings).forEach((o, i) => {
    if (o?.kind === "oeffnung") return; // see customWindows above
    const kind = o?.kind === "door" ? "door" : "window";
    els.push(
      normalizeElement(o, `env-${kind}-${o?._idx ?? i}`, kind, {
        area: 0,
        volume: 0,
        length: 0,
        count: 1,
      }),
    );
  });

  // 108-04: the rule windows and the automatic entrance door as their own rows ("auto-window-<level>-<edge>-<n>", "auto-door"), one piece
  // each — the list of 3D and IFC (regelOeffnungen.autoEnvOpenings over the hull walls of createBuildingModel, the placed hull openings
  // with their own width, the stored switch and the entrance in effect). Before, the IFC contained them while the quantities counted
  // only placed openings. Only for a record with its own footprint (the synthetic default house has no openings); status null like the
  // generated hull (nobody classified them). [ASSUMED] the knee-wall part of dormer windows is not in the record and does not block
  // a rule window here (it only matters on a knee wall tall enough for a 0.90 + 1.40 m window).
  if (Array.isArray(m.footprintM) && m.footprintM.length >= 3) {
    const modell = createBuildingModel({ footprintM: m.footprintM, storeys: Math.max(1, Math.round(num(m.storeys) || 1)), storeyHeight: sh, geschosse: m.geschosse, deckenDicke: m.huelle_decke_dicke_m, deckenBezug: m.huelle_decke_bezug, untergeschosse: untergeschosseAnzahl(m.untergeschosse), dachform: m.dachform, dachneigung: m.dachneigung });
    const placed = arr(m.envOpenings).map((o) => ({ level: o?.level, edge: o?.edge, u: o?.u, width: oeffnungsMasse(o).w }));
    const regel = autoEnvOpenings(modell.walls, { entrance: eingangDesDatensatzes(m) || undefined, autoFenster: m.autoFenster || null }, placed);
    regel.forEach((o, k) => {
      const tuer = o.kind === "door";
      els.push(normalizeElement({}, tuer ? "auto-door" : `auto-window-${o.level}-${o.edge}-${k}`, tuer ? "door" : "window", { area: 0, volume: 0, length: 0, count: 1 }));
    });
  }

  arr(m.customZones).forEach((z, i) => {
    const area = num(polygonArea(z?.points));
    els.push(
      normalizeElement(z, `zone-${z?._idx ?? i}`, "zone", {
        area,
        // 107-02: a zone whose top edge follows a storey (`oberkante_bezug: "geschoss"`) has the linked height like the IFC space;
        // otherwise the full storey height as before (the AVA rule differs from the IFC's 98 %, D-BK-03 style, not unified here)
        volume: area * (oberkanteFolgtGeschoss(z) ? raumHoehe(z, gq) : geschosshoehe(num(z?.level) || 0, gq)),
        length: 0,
        count: 1,
      }),
    );
  });

  arr(m.customSlabs).forEach((s, i) => {
    // 107-04: the holes of a slab (`oeffnungen: [{points}]`, m) reduce its area and volume like the IFC void does
    const area = Math.max(0, num(polygonArea(s?.points)) - arr(s?.oeffnungen).reduce((sum, l) => sum + num(polygonArea(l?.points)), 0));
    els.push(
      normalizeElement(s, `slab-${s?._idx ?? i}`, "slab", {
        area,
        volume: area * (num(s?.dicke_m) > 0 ? num(s.dicke_m) : 0.25), // [ASSUMED] Deckendicke 25 cm; 107-02: the stored `dicke_m` wins
        length: 0,
        count: 1,
      }),
    );
  });

  // 108-06: stairs — one piece each (KG 351), length = run, area = run × width (the flight plan area)
  arr(m.customStairs).forEach((t, i) => {
    if (!t?.start) return;
    // 115-13: a two-flight stair is one piece too — area/length = both flights (width × horizontal length, the reading of the straight
    // flight); the landing is its own line "stair-<n>-podest" (KG 351, area = landing plan area, volume = landing plate) with count 0:
    // it is part of the same stair, so a piece position "Treppe" counts the stair once (115-13 review 20.11., finding 5)
    // 115-13 part 2: the railing is its own line "stair-<n>-gelaender" (kind "railing", KG 359, length = plan length of the railing lines,
    // count 0 — part of the stair); only when the record has railing data, so stored stairs keep their lines
    const hoeheT = geschosshoehe(num(t?.level) || 0, gq);
    const gl = gelaenderLaenge(gelaenderLinien(t, istUTreppe(t) ? treppeUBerechnen(t, hoeheT) : istWTreppe(t) ? treppeWBerechnen(t, hoeheT) : treppeBerechnen(t, hoeheT)));
    const gelaenderZeile = () => { if (gl > 0) els.push(normalizeElement({ status: t?.status, erfassung: t?.erfassung }, `stair-${t?._idx ?? i}-gelaender`, "railing", { area: 0, volume: 0, length: gl, count: 0 })); };
    // 115-13 part 2: a winder stair is one piece — area = the L outline in plan, length = the walking line
    if (istWTreppe(t)) {
      const mg = treppeWMengen(treppeWBerechnen(t, hoeheT));
      els.push(normalizeElement(t, `stair-${t?._idx ?? i}`, "stair", { area: mg.laufFlaeche_m2, volume: 0, length: mg.laufLaenge_m, count: 1 }));
      gelaenderZeile();
      return;
    }
    if (istUTreppe(t)) {
      const mg = treppeUMengen(treppeUBerechnen(t, geschosshoehe(num(t?.level) || 0, gq)));
      els.push(normalizeElement(t, `stair-${t?._idx ?? i}`, "stair", { area: mg.laufFlaeche_m2, volume: 0, length: mg.laufLaenge_m, count: 1 }));
      els.push(normalizeElement(t, `stair-${t?._idx ?? i}-podest`, "stair", { area: mg.podestFlaeche_m2, volume: mg.podestVolumen_m3, length: 0, count: 0 }));
      gelaenderZeile();
      return;
    }
    const erg = treppeBerechnen(t, geschosshoehe(num(t?.level) || 0, gq));
    const b = Math.max(0.1, num(t?.breite_m) || 1);
    els.push(normalizeElement(t, `stair-${t?._idx ?? i}`, "stair", { area: erg.laufLaenge_m * b, volume: 0, length: erg.laufLaenge_m, count: 1 }));
    gelaenderZeile();
  });
  // 108-13: dormers — one piece each (KG 361), area = the faces (front + cheeks + dormer roof) on the same roof as 3D and IFC
  if (arr(m.gauben).length) {
    const fp = Array.isArray(m.footprintM) && m.footprintM.length >= 3 ? m.footprintM : null;
    const modell = fp ? createBuildingModel({ footprintM: fp, storeys: Math.max(1, Math.round(num(m.storeys) || 1)), storeyHeight: num(m.storeyHeight) || 3, geschosse: m.geschosse, deckenDicke: m.huelle_decke_dicke_m, deckenBezug: m.huelle_decke_bezug, untergeschosse: untergeschosseAnzahl(m.untergeschosse), dachform: m.dachform, dachneigung: m.dachneigung }) : null;
    const dach = modell ? globalesDach(modell, m.dachform, m.dachneigung, gq) : null;
    const flaeche3 = (/** @type {Array<{x: number, y: number, z: number}>} */ p) => {
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < p.length; i += 1) { const a = p[i], b = p[(i + 1) % p.length]; x += (a.y - b.y) * (a.z + b.z); y += (a.z - b.z) * (a.x + b.x); z += (a.x - b.x) * (a.y + b.y); }
      return Math.hypot(x, y, z) / 2;
    };
    arr(m.gauben).forEach((g, i) => {
      const erg = modell ? gaubeBerechnen(g, modell, dach, gq) : null;
      const area = erg && erg.ok ? erg.flaechen.reduce((s, fl) => s + flaeche3(fl.punkte3d), 0) : 0;
      // 115-06: the covering is the element's material key; front and cheeks ride along for the cladding lines
      const mat = { front: gaubeMaterial(g, "front", m.material_layer), wangen: gaubeMaterial(g, "wangen", m.material_layer), dach: gaubeMaterial(g, "dach", m.material_layer) };
      const el0 = mitMaterialSchluessel(normalizeElement(g, `gaube-${g?._idx ?? i}`, "dormer", { area, volume: 0, length: erg && erg.ok ? erg.breite_m : 0, count: 1 }), mat.dach);
      els.push(mat.front || mat.wangen || mat.dach ? { ...el0, materialien: mat } : el0);
    });
  }

  // W-1118-29: canopies — one piece each, area = the plate in plan, length = its width along the wall. The box comes from
  // vordach.js, the same one the 3D view and the plan draw.
  if (arr(m.vordaecher).length) {
    const fp = Array.isArray(m.footprintM) && m.footprintM.length >= 3 ? m.footprintM : null;
    arr(m.vordaecher).forEach((v, i) => {
      const erg = fp ? vordachBerechnen(v, { footprint: fp }, gq) : null;
      els.push(normalizeElement(v, `vordach-${v?._idx ?? i}`, "canopy", { area: erg && erg.ok ? erg.flaeche_m2 : 0, volume: 0, length: erg && erg.ok ? erg.breite_m : 0, count: 1 }));
    });
  }

  arr(m.customRoofs).forEach((r, i) => {
    const area = num(polygonArea(r?.points));
    els.push(
      normalizeElement(r, `roof-${r?._idx ?? i}`, "roof", {
        area,
        volume: 0,
        length: 0,
        count: 1,
      }),
    );
  });

  // 108-10: earthworks (DIN 276 KG 310) — cut and fill between the existing ground KEPT in the Massing sandbox (massing_layer.gelaendeBestand)
  // and the modelled new ground (massing_layer.gelaende), node-area method of gelaendeEbenen.erdmassenZwischen; both rasters are in the
  // same site frame. Only with a kept existing ground: the public elevation model is not in the record and too coarse for quantities.
  // Ids "erdbau-abtrag" / "erdbau-auftrag" are derived (attribute table may override); status "neubau" [ASSUMED: planned earthworks are new
  // construction work]. Without both rasters the list is byte-identical to before.
  {
    const ml = m.massing_layer;
    const erd = ml && ml.gelaendeBestand && ml.gelaende ? erdmassenZwischen(ml.gelaendeBestand, ml.gelaende) : null;
    if (erd) {
      for (const [art, v] of /** @type {Array<[string, number]>} */ ([["abtrag", erd.abtrag_m3], ["auftrag", erd.auftrag_m3]])) {
        if (v > 0) els.push(normalizeElement({ status: "neubau" }, `erdbau-${art}`, "earthwork", { area: 0, volume: v, length: 0, count: 1 }));
      }
    }
  }

  // Hüllen-Fallback ADDITIV (HI-03): synthHull darf nicht komplett entfallen, sobald ein
  // einziges Custom-Element (Fenster, Zone, Innenwand …) existiert — sonst springen alle
  // Hüllen-Mengen (KG 320/330/350/360) still auf 0. Es werden nur die Hüllen-Kategorien
  // synthetisiert, deren kind NICHT bereits als Custom-Element vorhanden ist (keine
  // Doppelzählung: custom slab/roof verdrängen hull-slab/hull-roof; customWalls sind
  // "wall-inner" und ersetzen die Außenwand-Hülle "wall-hull" bewusst nicht).
  const haveKinds = new Set(els.map((e) => e.kind));
  const hull = synthHull(bimModel || (building ? { storeys: building.floors } : null))
    .filter((h) => !haveKinds.has(h.kind));
  // 97-05: a NEW opening in an EXISTING wall cuts material out of it — that volume is a
  // demolition quantity of its own (concept §2), the wall itself stays "bestand". Only when both
  // statuses are set; otherwise the list is unchanged.
  arr(m.customWindows).forEach((o, i) => {
    const w = arr(m.customWalls).find((x) => x?._idx === o?.wallIdx);
    if (!w || normalizeStatus(o?.status) !== "neubau" || normalizeStatus(w?.status) !== "bestand") return;
    // 107-04: the size is read by the ONE rule (own width/height first, else the type of ITS kind: an opening without a filling has the
    // 1.00 × 2.10 m type, not the window type)
    const { w: breite, h: hoehe } = oeffnungsGroesse(o);
    // Thickness of the build-up (layers) or the single thickness; 24 cm [ASSUMED] as for walls above.
    const dickeW = aufbauVon(w).dicke_m || num(w?.thickness) || 0.24;
    const r4 = (v) => Math.round(v * 10000) / 10000;
    els.push({
      id: `oeffnung-abbruch-${o?._idx ?? i}`, kind: "wall-inner", kg: "394", gewerk: "Rohbau", schicht: schichtFromComposite(w?.composite), status: "abbruch",
      mengen: { area: r4(breite * hoehe), volume: r4(breite * hoehe * dickeW), length: r4(breite), count: 1 },
    });
  });

  // 97-02: decisions on derived elements (workshop, hull) come from the ONE attribute table
  // (bauteil_attribute_layer). Without an entry the element is returned unchanged.
  const tabelle = m.bauteil_attribute_layer;
  if (!tabelle?.attribute) return [...hull, ...els];
  return [...hull, ...els].map((e) => {
    const a = istAbgeleitet(e.id) ? attributeVon(tabelle, e.id) : null;
    if (!a) return e;
    return {
      ...e,
      ...(a.kg ? { kg: String(a.kg) } : {}),
      ...(a.gewerk ? { gewerk: String(a.gewerk) } : {}),
      ...(Array.isArray(a.schicht) && a.schicht.length ? { schicht: a.schicht } : {}),
      ...(a.status != null ? { status: normalizeStatus(a.status) } : {}),
    };
  });
}
