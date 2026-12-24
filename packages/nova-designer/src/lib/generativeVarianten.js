// Variants of the "Generativ (KI)" tab — pure computation, the LLM only ranks them.
//
// In:  plot area (m²), living NUF (m²), efficiency (NUF/BGF), parking key, GFZ/GRZ limits, max. storeys and an
//      optional fixed number of dwellings; for the start values the building model (programMetrics), the
//      workshop type and the dwellings typed in by hand (BuildingComplex.kennzahlen_hand.wohneinheiten).
// Out: one variant per strategy with footprint, storeys, BGF, units, mix rows and the compliance check.
//
// Background (fix/projekt-daten-sync, issue 4): the tab started from fixed tool values (4,500 m² living NUF,
// max. 10 storeys) whatever the project was, and computed the storeys as BGF / footprint without a cap — on a
// single-family plot it proposed 52–93 units on 18–32 storeys; "max. storeys" was only a failed check.

import { computeMix, checkCompliance } from "@designer/lib/compliance";

/** Deterministic design strategies (moved from GenerativeLayout.jsx). grz = target site coverage. */
export const STRATEGIEN = Object.freeze([
  { key: "hochpunkt", name: "Kompakter Hochpunkt", grz: 0.25, desc: "Schlanker Fußabdruck, mehr Geschosse, viel Freifläche.",
    mix: [{ type: "studio", share: 10 }, { type: "t1", share: 30 }, { type: "t2", share: 45 }, { type: "t3", share: 15 }] },
  { key: "block", name: "Urbaner Block", grz: 0.40, desc: "Blockrand-Typologie, ausgewogener Mix, mittlere Höhe.",
    mix: [{ type: "t1", share: 15 }, { type: "t2", share: 40 }, { type: "t3", share: 35 }, { type: "t4", share: 10 }] },
  { key: "hoefe", name: "Familienhöfe", grz: 0.35, desc: "Größere Wohnungen, niedrigere Höhe, Hofqualität.",
    mix: [{ type: "t2", share: 25 }, { type: "t3", share: 45 }, { type: "t4", share: 30 }] },
  { key: "dichte", name: "Maximale Dichte", grz: 0.45, desc: "Hohe Ausnutzung, kompakte Einheiten.",
    mix: [{ type: "studio", share: 20 }, { type: "t1", share: 40 }, { type: "t2", share: 30 }, { type: "t3", share: 10 }] },
]);

/**
 * run-B review (finding 2): strategies for a single-family house. The flat-block strategies above ("Kompakter Hochpunkt",
 * "Urbaner Block", "Maximale Dichte") vary the GRZ to stack flats — for one house the storeys come from the project and the
 * strategies vary the FORM of the house instead. `seiten` = width : depth of the outer rectangle, `form` = "rechteck" | "l"
 * (L-shape: outer rectangle minus one quarter). [ASSUMED] proportions are office rules of thumb, not norms.
 */
export const STRATEGIEN_EFH = Object.freeze([
  { key: "kubus", name: "Kompakter Kubus / Stadtvilla", haus: true, form: "rechteck", seiten: 1.0, grz: null, mix: [],
    desc: "Fast quadratischer Grundriss, Zelt- oder Walmdach — kurze Wege, wenig Hüllfläche." },
  { key: "langhaus", name: "Langgestrecktes Haus mit Satteldach", haus: true, form: "rechteck", seiten: 1.6, grz: null, mix: [],
    desc: "Schmaler, langer Baukörper (≈ 1,6 : 1), Satteldach, Giebel zur Straße oder zum Garten." },
  { key: "winkel", name: "Winkelhaus (L-Form)", haus: true, form: "l", seiten: 1.3, grz: null, mix: [],
    desc: "Zwei Flügel um einen geschützten Gartenhof, Satteldach je Flügel." },
]);

/**
 * Strategies for a project typology: "efh" → house forms (STRATEGIEN_EFH); everything else (MFH, DH/RH, unknown) keeps the
 * existing strategies.
 * @param {string|null|undefined} typologie effective typology (variantenRahmen().typologie)
 * @returns {ReadonlyArray<any>}
 */
export function strategienFuer(typologie) {
  return typologie === "efh" ? STRATEGIEN_EFH : STRATEGIEN;
}

/** Tool start values without a building model (unchanged from before). */
export const NUF_STANDARD_M2 = 4500;
export const MAX_GESCHOSSE_STANDARD = 10;

/**
 * The building programme the tab may compute with (finding A-4): the shared store only once it holds the model of the OPEN project.
 * Until then — and when loading failed — it still holds the previous project, so the tab starts like a project without a model.
 * @param {any} store shared building programme @param {boolean} modellGeladen useBimModelSync of the open project
 */
export const programmFuerVarianten = (store, modellGeladen) => (modellGeladen ? store : { footprintM: null });

/**
 * Why a variant cannot be taken over yet: it writes into the stored space programme and into the building model of the open project.
 * @param {{programmGeladen: boolean, modellGeladen: boolean}} q both records belong to the open project
 * @returns {string|null} German text (t() key), null = free
 */
export function uebernahmeSperre({ programmGeladen, modellGeladen }) {
  if (!programmGeladen) return "Das gespeicherte Raumprogramm ist noch nicht geladen – bitte erneut versuchen.";
  if (!modellGeladen) return "Das Gebäudemodell dieses Projekts ist nicht geladen. Übernehmen ist gesperrt; bitte kurz warten oder die Seite neu laden.";
  return null;
}

/**
 * Start values of the tab from the project.
 * @param {{metrics: {footArea?: number, storeys?: number, bgf?: number}, efficiency?: number, werkstattTyp?: string|null,
 *   wohneinheitenHand?: number|null, typologie?: string|null}} q programMetrics of the building model (m², storeys), efficiency NUF/BGF (default 0.8),
 *   workshop type (WohnungsWerkstatt layer `typ`), the project dwellings (lib/projektTypologie.js, PROPOSAL; formerly the
 *   value typed in by hand) and the project typology
 * @returns {{residentialNUF: number, maxFloors: number, wohneinheitenFest: number|null, zielGeschosse: number|null,
 *   typologie: string|null}} NUF in m² (rounded), max. storeys, fixed number of dwellings (null = free), storeys of the project's
 *   building model (the target of every variant; null without a model), effective typology (project > workshop type "efh" >
 *   exactly 1 fixed dwelling ⇒ "efh")
 */
export function variantenRahmen({ metrics, efficiency = 0.8, werkstattTyp = null, wohneinheitenHand = null, typologie = null }) {
  const bgf = Number(metrics?.bgf) || 0;
  const storeys = Math.round(Number(metrics?.storeys) || 0);
  const hatModell = bgf > 0 && storeys > 0;
  const hand = Number.isInteger(Number(wohneinheitenHand)) && Number(wohneinheitenHand) > 0 && wohneinheitenHand !== null ? Number(wohneinheitenHand) : null;
  const wohneinheitenFest = hand ?? (werkstattTyp === "efh" || typologie === "efh" ? 1 : null);
  return {
    residentialNUF: hatModell ? Math.round(bgf * efficiency) : NUF_STANDARD_M2,
    maxFloors: hatModell ? storeys : MAX_GESCHOSSE_STANDARD,
    wohneinheitenFest,
    zielGeschosse: hatModell ? storeys : null,
    typologie: typologie || (werkstattTyp === "efh" || wohneinheitenFest === 1 ? "efh" : null),
  };
}

/** "1 Geschoss" / "2 Geschosse". */
const geschosseText = (n) => `${n} ${n === 1 ? "Geschoss" : "Geschosse"}`;

/**
 * Why a variant has another storey count than the project (run-B review, finding 2) — shown on the variant card.
 * @param {{floors: number, ziel: number|null, deckel: number, bgf: number, s: any}} q
 * @returns {string|null} null when the storeys match the project (or the project has none)
 */
function geschossBegruendung({ floors, ziel, deckel, bgf, s }) {
  if (ziel == null || floors === ziel) return null;
  const kopf = `${geschosseText(floors)} statt ${ziel} (Projekt)`;
  if (floors === deckel && floors < ziel) return `${kopf}: durch „Max. Gesch.“ = ${deckel} begrenzt`;
  const grz = s.grz == null ? "" : ` (GRZ-Ziel ${String(s.grz).replace(".", ",")})`;
  return floors < ziel
    ? `${kopf}: Fußabdruck der Strategie „${s.name}“${grz} trägt ${Math.round(bgf)} m² BGF oberirdisch schon auf ${geschosseText(floors)}`
    : `${kopf}: Fußabdruck der Strategie „${s.name}“${grz} reicht für ${Math.round(bgf)} m² BGF oberirdisch erst mit ${geschosseText(floors)}`;
}

/**
 * The variants. Storeys: houses (STRATEGIEN_EFH) take the storeys of the project (zielGeschosse, default 2 [ASSUMED]) and size the
 * footprint as BGF / storeys; the flat-block strategies keep footprint = GRZ target × plot. Both are capped at maxFloors — the
 * footprint grows instead (then the GRZ check shows it). A storey count other than the project's carries `begruendung`.
 * With a fixed number of dwellings the whole living NUF is split into exactly that many units.
 * @param {{siteArea: number, residentialNUF: number, efficiency: number, parkKey: number, gfzLimit: number,
 *   grzLimit: number|null, maxFloors: number, wohneinheitenFest?: number|null, zielGeschosse?: number|null, typologie?: string|null}} p
 *   areas in m², limits as ratios; zielGeschosse = storeys of the project (variantenRahmen); typologie selects the strategies
 * @returns {Array<any>} strategy fields plus footprint (m²), floors, bgf (m², above ground), units, avg (m²), mixRows, check,
 *   density (units/ha), begruendung (string|null)
 */
export function erzeugeVarianten({ siteArea, residentialNUF, efficiency, parkKey, gfzLimit, grzLimit, maxFloors, wohneinheitenFest = null, zielGeschosse = null, typologie = null }) {
  const deckel = Number.isFinite(Number(maxFloors)) && Number(maxFloors) >= 1 ? Math.floor(Number(maxFloors)) : Infinity;
  const fest = Number.isInteger(wohneinheitenFest) && wohneinheitenFest > 0 ? wohneinheitenFest : null;
  const ziel = Number.isFinite(Number(zielGeschosse)) && Number(zielGeschosse) >= 1 ? Math.round(Number(zielGeschosse)) : null;
  return strategienFuer(typologie).map((s) => {
    const mixR = fest
      ? { rows: [{ type: "fest", share: 100, area: residentialNUF / fest, count: fest, livingArea: residentialNUF }], units: fest, livingArea: residentialNUF, avg: residentialNUF / fest }
      : computeMix(residentialNUF, s.mix);
    const bgf = mixR.livingArea / Math.max(0.3, efficiency);
    let footprint, floors;
    if (s.haus) {
      floors = Math.min(ziel ?? 2, deckel);
      footprint = Math.max(1, Math.round(bgf / floors));
    } else {
      footprint = Math.max(50, Math.round(s.grz * siteArea));
      floors = Math.max(1, Math.ceil(bgf / footprint));
      if (floors > deckel) { floors = deckel; footprint = Math.ceil(bgf / deckel); }
      // a small programme (house) needs no more footprint than BGF / storeys
      if (fest && footprint > bgf / floors) footprint = Math.max(1, Math.round(bgf / floors));
    }
    const units = mixR.units;
    const parkingProvided = Math.ceil(units * parkKey);
    const check = checkCompliance({ siteArea, footprint, bgf, floors, units, parkingProvided, parkKey, gfzLimit, grzLimit, maxFloors: Number.isFinite(deckel) ? deckel : undefined, mixRows: fest ? [] : mixR.rows });
    const begruendung = geschossBegruendung({ floors, ziel, deckel, bgf, s });
    return { ...s, footprint, floors, bgf, units, avg: mixR.avg, mixRows: mixR.rows, check, density: siteArea ? units / (siteArea / 10000) : 0, begruendung };
  });
}

/**
 * Footprint polygon (metres, centred) of a variant for "Übernehmen": a rectangle with the strategy's width : depth (1.4 : 1 as
 * before when the strategy has none) or the L-shape (outer rectangle minus its north-east quarter). Area = v.footprint.
 * @param {{footprint: number, form?: string, seiten?: number}} v variant
 * @returns {Array<{x: number, z: number}>}
 */
export function grundrissFuerVariante(v) {
  const a = Math.max(1, Number(v?.footprint) || 0);
  const k = Number(v?.seiten) > 0 ? Number(v.seiten) : 1.4;
  if (v?.form === "l") {
    const d = Math.sqrt(a / (0.75 * k)), w = k * d, hw = w / 2, hd = d / 2;
    return [{ x: -hw, z: -hd }, { x: hw, z: -hd }, { x: hw, z: 0 }, { x: 0, z: 0 }, { x: 0, z: hd }, { x: -hw, z: hd }];
  }
  const d = Math.sqrt(a / k), w = k * d;
  return [{ x: -w / 2, z: -d / 2 }, { x: w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, { x: -w / 2, z: d / 2 }];
}

/**
 * Space programme fields a variant is taken over with ("Übernehmen"). A variant of the parameter grid keeps the efficiency its
 * footprint was sized with; the strategy cards have none of their own and use the one of the page.
 * @param {any} v variant (footprint m², units, avg m², efficiency?)
 * @param {{parkKey: number, siteArea: number, efficiency: number}} p inputs of the page
 * @returns {{footprint: number, site_area: number, efficiency: number, items: Array<{use: string, area: number, count: number}>}}
 */
export function raumprogrammAusVariante(v, { parkKey, siteArea, efficiency }) {
  return {
    footprint: v.footprint, site_area: siteArea, efficiency: v.efficiency ?? efficiency,
    items: [
      { use: "parken", area: 25, count: Math.ceil(v.units * parkKey) },
      { use: "wohnen", area: Math.round(v.avg) || 70, count: v.units },
    ],
  };
}

/** Which row or card "Übernommen" marks: a grid variant by its own id, a strategy card by its key. @param {any} v @returns {string} */
export const variantenId = (v) => v.id ?? v.key;
