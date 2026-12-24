// useKettenEntwuerfe.js — the unsaved input of the document chain's four forms in one place (plan 23.12.2026, part B1). The cards of the
// cost control used to keep their drafts to themselves: with new rates typed in one card, the next card still showed the old total. Here
// CostControl holds them; every card calculates with projektMitEntwurf, documents are made from stored data only.
//
// In:  the stored project, reloadProjects() of the project context, nachSzenario (called when a stored scenario changed). Out: the four drafts
//      {entwurf, setEntwurf, offen, fremdGeaendert, verwerfen}, projektMitEntwurf, offen (names of open forms),
//      wirksam (those that change totals or documents), speichern(). Writes Project.
import { useMemo } from "react";
import { bitApi } from "@core/api/bitApi";
import { useEntwurf } from "@core/lib/useEntwurf";
import { szenarioVon } from "@core/lib/baupreisindex";
import {
  planAlsForm, planPatch, saetzeAlsForm, saetzePatch, steigerungAlsForm, steigerungPatch, unterlagenAlsForm, unterlagenPatch,
} from "@ava/lib/kettenFormulare";

/** @typedef {'saetze'|'plan'|'steigerung'|'unterlagen'} FormName */

/**
 * @param {any} projekt stored project or null
 * @param {{reloadProjects: () => Promise<any[]>, nachSzenario?: (szenario: string) => Promise<any>|void}} e
 */
export function useKettenEntwuerfe(projekt, { reloadProjects, nachSzenario }) {
  const id = projekt?.id || null;
  const saetze = useEntwurf(useMemo(() => saetzeAlsForm(projekt), [projekt]), id);
  const plan = useEntwurf(useMemo(() => planAlsForm(projekt), [projekt]), id);
  const steigerung = useEntwurf(useMemo(() => steigerungAlsForm(projekt), [projekt]), id);
  const unterlagen = useEntwurf(useMemo(() => unterlagenAlsForm(projekt), [projekt]), id);

  const projektMitEntwurf = useMemo(() => {
    if (!projekt) return projekt;
    // an invalid field keeps the stored values in the totals; its form shows the message when saving
    const teil = (/** @type {boolean} */ offen, /** @type {() => any} */ patch) => { if (!offen) return {}; try { return patch(); } catch { return {}; } };
    const ps = teil(steigerung.offen, () => steigerungPatch(steigerung.entwurf, projekt));
    // until "Einrechnen" is saved, the escalation is a preview in its own card and changes no total elsewhere
    if (ps.preissteigerung && projekt.preissteigerung?.aktiv !== true) ps.preissteigerung.aktiv = false;
    return { ...projekt, ...teil(saetze.offen, () => saetzePatch(saetze.entwurf, projekt)), ...teil(plan.offen, () => ({ sparpakete: plan.entwurf })), ...ps };
  }, [projekt, saetze.offen, saetze.entwurf, plan.offen, plan.entwurf, steigerung.offen, steigerung.entwurf]);

  const formen = { saetze, plan, steigerung, unterlagen };
  const offen = /** @type {FormName[]} */ (Object.keys(formen)).filter((n) => formen[n].offen);
  // the preview of an escalation that is not counted in concerns no other card and no document: printing must not switch it on
  const wirksam = offen.filter((n) => n !== "steigerung" || projekt?.preissteigerung?.aktiv === true);

  /**
   * Stores forms (all named ones, changed or not: "Sätze speichern" also confirms assumed rates) and loads the project again.
   * @param {FormName[]} namen
   * @returns {Promise<any>} the project as stored; throws an Error with a German sentence (i18n key) for invalid input
   */
  const speichern = async (namen) => {
    if (!projekt || !namen.length) return projekt;
    const patch = {
      ...(namen.includes("saetze") ? saetzePatch(saetze.entwurf, projekt) : {}), ...(namen.includes("plan") ? planPatch(plan.entwurf) : {}),
      ...(namen.includes("steigerung") ? steigerungPatch(steigerung.entwurf, projekt) : {}), ...(namen.includes("unterlagen") ? unterlagenPatch(unterlagen.entwurf) : {}),
    };
    const gespeichert = await bitApi.entities.Project.update(projekt.id, patch);
    const liste = await reloadProjects();
    if (namen.includes("saetze")) saetze.verwerfen(saetze.entwurf);
    if (namen.includes("plan")) plan.verwerfen(plan.entwurf);
    if (namen.includes("steigerung")) steigerung.verwerfen(steigerung.entwurf);
    if (namen.includes("unterlagen")) unterlagen.verwerfen(unterlagen.entwurf);
    const neu = szenarioVon(patch.preissteigerung?.szenario);
    if (namen.includes("steigerung") && neu !== szenarioVon(projekt.preissteigerung?.szenario)) await nachSzenario?.(neu);
    return (Array.isArray(liste) && liste.find((p) => p.id === projekt.id)) || gespeichert;
  };

  return { saetze, plan, steigerung, unterlagen, projektMitEntwurf, offen, wirksam, speichern };
}
