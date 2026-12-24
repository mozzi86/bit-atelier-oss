// planUebersicht — the rows of the page "Pläne" (/Plaene, 23.12.2026): every plan of the active project from its three places.
//
// In:  the stored BimModel and BuildingComplex records, the Plan records of the plan list and the current model state (undefined while it
//      loads), whether an unsaved draft exists. Out: planUebersicht() → groups with rows. Nothing is written, no plan is created.
// A model sheet names the plan-list entry that clearly belongs to it (passenderPlan: exactly one match or none), but takes over its
// status and index only while the filed PDF still shows the current model: released is the filed file, not what the model draws today.
// Pure: no React, no API. Texts are German i18n keys or data (names from the model and the plan list).
import { hatModell, modellBlaetter, ausschnittBlaetter } from "@designer/lib/modellBlaetter.js";
import { passenderPlan } from "@designer/lib/planAblage.js";
import { planStandVergleich } from "@core/lib/zeigen/planStand.js";
import { planNummer, planStatusLabel } from "@/lib/werkplanung/plaene";

/**
 * One row. `status` = German label (i18n key) or "" ; `modellstand` = key of STAND_DARSTELLUNG for the filed PDF (of the row, or of the entry of a model sheet), null without a file;
 * `wunschTyp` = kind of a saved view ("grundriss" | "schnitt"); `blatt` = the model sheet.
 * @typedef {{schluessel: string, titel: string, art: string, nummer: string, index: string, status: string, modellstand: string|null,
 *   dateiRef: string|null, planId: string|null, ausschnittId: string|null, wunschTyp: string|null, blatt: import("@designer/lib/modellBlaetter.js").ModellBlatt|null}} PlanZeile
 * @typedef {{id: "modell"|"ausschnitte"|"bauteile"|"planliste", titel: string, zeilen: PlanZeile[]}} PlanGruppe
 */

/** Label of the kind of a sheet (i18n keys). */
const ART_LABEL = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({ grundriss: "Grundriss", schnitt: "Gebäudeschnitt", ansicht: "Fassadenansicht", iso: "Isometrie", expose: "Exposé" }));
/** Status of a sheet that has no entry in the plan list (i18n key). */
export const STATUS_MODELL = "aus dem Modell";
/** Status of a sheet whose filed PDF shows an older model (i18n key). */
export const STATUS_GEAENDERT = "Modell seit der Ablage geändert";
/** Status while the person has an unsaved draft: the studio draws the draft, not the filed or stored state (i18n key). */
export const STATUS_ENTWURF = "ungespeicherter Entwurf";

/**
 * Model state of the filed PDF of a plan-list entry, as in the plan list: it belongs to the file, a plan without a file has none.
 * @param {any} p @param {any} aktuell current state, undefined = still loading @returns {string|null} key of STAND_DARSTELLUNG
 */
function standVon(p, aktuell) {
  if (!p.datei_ref) return null;
  const stand = p.modellstand || null;
  return aktuell === undefined && stand ? "laedt" : planStandVergleich(stand, aktuell).status;
}

/**
 * What a model sheet shows of its plan-list entry.
 * @param {any|null} p @param {any} aktuell @param {boolean} entwurf @returns {Partial<PlanZeile>}
 */
function ausPlanliste(p, aktuell, entwurf) {
  const ohne = entwurf ? STATUS_ENTWURF : STATUS_MODELL;
  if (!p) return { status: ohne };
  const nr = planNummer(p), modellstand = standVon(p, aktuell);
  if (modellstand === "aktuell" && !entwurf) return { planId: p.id, modellstand, nummer: nr.voll, index: p.index || "", status: planStatusLabel(p.status) };
  return { planId: p.id, modellstand, nummer: nr.basis, status: entwurf ? ohne : modellstand === "veraltet" ? STATUS_GEAENDERT : modellstand === "laedt" ? "" : ohne };
}

/** @param {Partial<PlanZeile> & {schluessel: string, titel: string, art: string}} z @returns {PlanZeile} */
const zeile = (z) => ({ nummer: "", index: "", status: "", modellstand: null, dateiRef: null, planId: null, ausschnittId: null, wunschTyp: null, blatt: null, ...z });

/**
 * @param {{modell: any|null, komplex: any|null, plaene: any[], aktuell?: import("@core/lib/zeigen/planStand.js").ModellStand, entwurf?: boolean}} q
 *   entwurf = the person has unsaved changes of this project in the browser
 * @returns {{hatModell: boolean, gruppen: PlanGruppe[]}} order: model, saved views (only with entries), component sheets, plan list
 */
export function planUebersicht({ modell, komplex, plaene, aktuell, entwurf = false }) {
  const liste = Array.isArray(plaene) ? plaene : [];
  /** @type {PlanGruppe[]} */
  const gruppen = [{ id: "modell", titel: "Aus dem Modell", zeilen: modellBlaetter(modell, komplex).map((b) => zeile({ schluessel: b.schluessel, titel: b.titel, art: ART_LABEL[b.art], blatt: b,
    ...ausPlanliste(passenderPlan(/** @type {any[]} */ (liste), b.titel), aktuell, entwurf) })) }];

  const ausschnitte = ausschnittBlaetter(modell);
  if (ausschnitte.length) {
    gruppen.push({ id: "ausschnitte", titel: "Gespeicherte Ausschnitte", zeilen: ausschnitte.map((a) => zeile({ schluessel: a.schluessel, titel: a.titel, art: ART_LABEL[a.typ] ?? a.typ,
      status: entwurf ? STATUS_ENTWURF : STATUS_MODELL, ausschnittId: a.id, wunschTyp: a.typ })) });
  }

  const blaetter = Array.isArray(modell?.bauteilblatt_layer?.blaetter) ? modell.bauteilblatt_layer.blaetter : [];
  gruppen.push({ id: "bauteile", titel: "Bauteilzeichnungen", zeilen: blaetter.map((/** @type {any} */ b, /** @type {number} */ i) => zeile({ schluessel: `bauteil:${b?.id ?? i}`, titel: String(b?.titel || b?.art || i + 1), art: "Bauteilzeichnungen" })) });

  gruppen.push({ id: "planliste", titel: "Planliste", zeilen: [...liste]
    .sort((a, b) => planNummer(a).basis.localeCompare(planNummer(b).basis, "de"))
    .map((p) => {
      const nr = planNummer(p);
      return zeile({ schluessel: `plan:${p.id}`, titel: String(p.titel || nr.voll || "—"), art: "Planliste", nummer: nr.voll, index: p.index || "", status: planStatusLabel(p.status),
        modellstand: standVon(p, aktuell), dateiRef: p.datei_ref || null, planId: p.id });
    }) });
  return { hatModell: hatModell(modell, komplex), gruppen };
}
