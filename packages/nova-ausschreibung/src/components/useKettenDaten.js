// useKettenDaten.js — the records of the document chain that only the cost control needs (cost stages, schedule), loaded in one place and
// loaded again together with everything else (plan 23.12.2026, part B4). Before, two cards loaded the cost stages for themselves, so a
// stage recorded in one was missing in the other's print, and changes from the script, the harness or a second tab needed a page reload.
//
// In:  project id, onNeuLaden (loads the page's own lists), reloadProjects(). Out: useKettenDaten() → lists, load errors, neuLaden();
//      kettenDatenLesen() → everything a document is made from, freshly read, or an error.
import { useCallback, useEffect, useRef, useState } from "react";
import { bitApi } from "@core/api/bitApi";
import { DATENQUELLE } from "@core/lib/umgebung";

/** Shortest time between two reloads when the window is shown again, ms. */
const RUECKKEHR_MS = 5000;
const fehlerText = (/** @type {unknown} */ e) => (e instanceof Error ? e.message : String(e));
const LEER = /** @type {any[]} */ ([]);

/**
 * @param {string|null} projektId
 * @param {{onNeuLaden?: () => Promise<any>|void, reloadProjects: () => Promise<any>}} e
 * @returns {{staende: any[], vorgaenge: any[], geladen: boolean, fehler: {staende: string|null, vorgaenge: string|null, projekt: string|null}, neuLaden: () => Promise<void>}}
 */
export function useKettenDaten(projektId, { onNeuLaden, reloadProjects }) {
  const [z, setZ] = useState(/** @type {{projektId: string|null, staende: any[], vorgaenge: any[], fehler: {staende: string|null, vorgaenge: string|null, projekt: string|null}}} */ (
    { projektId: null, staende: LEER, vorgaenge: LEER, fehler: { staende: null, vorgaenge: null, projekt: null } }));
  const aktuell = useRef(projektId);
  useEffect(() => { aktuell.current = projektId; }, [projektId]);

  const laden = useCallback(async (/** @type {string|null} */ projektFehler) => {
    if (!projektId) return;
    const hole = (/** @type {"KostenStand"|"ScheduleTask"} */ name) => bitApi.entities[name].filter({ project_id: projektId })
      .then((r) => ({ liste: Array.isArray(r) ? r : [], fehler: null }), (e) => ({ liste: null, fehler: fehlerText(e) }));
    const [s, v] = await Promise.all([hole("KostenStand"), hole("ScheduleTask")]);
    if (aktuell.current !== projektId) return;
    // a list that could not be read stays as it was, with the error beside it: "not readable" is not "none"
    setZ((alt) => { const da = alt.projektId === projektId; return { projektId, staende: s.liste ?? (da ? alt.staende : LEER), vorgaenge: v.liste ?? (da ? alt.vorgaenge : LEER),
      fehler: { staende: s.fehler, vorgaenge: v.fehler, projekt: projektFehler } }; });
  }, [projektId]);
  useEffect(() => { laden(null); }, [laden]);

  // the callers pass new functions on every render
  const rueckrufe = useRef({ onNeuLaden, reloadProjects });
  useEffect(() => { rueckrufe.current = { onNeuLaden, reloadProjects }; });
  const zuletzt = useRef(0);
  const neuLaden = useCallback(async () => {
    zuletzt.current = Date.now();
    const r = await Promise.allSettled([rueckrufe.current.onNeuLaden?.(), rueckrufe.current.reloadProjects()]);
    const fehler = r.find((x) => x.status === "rejected");
    await laden(fehler ? fehlerText(/** @type {PromiseRejectedResult} */ (fehler).reason) : null);
  }, [laden]);

  useEffect(() => {
    const zurueck = () => { if (document.visibilityState === "visible" && Date.now() - zuletzt.current > RUECKKEHR_MS) neuLaden(); };
    document.addEventListener("visibilitychange", zurueck);
    return () => document.removeEventListener("visibilitychange", zurueck);
  }, [neuLaden]);

  const da = z.projektId === projektId;
  return { staende: da ? z.staende : LEER, vorgaenge: da ? z.vorgaenge : LEER, geladen: da, fehler: da ? z.fehler : { staende: null, vorgaenge: null, projekt: null }, neuLaden };
}

/**
 * Everything a document is made from, read now — the same records the script reads (projektDaten() in scripts/dokumentkette.mjs). A record
 * that cannot be read is an error: a missing list would print a wrong total.
 * @param {string} projektId
 * @returns {Promise<import("@ava/lib/kette").KettenDaten>}
 */
export async function kettenDatenLesen(projektId) {
  const q = { project_id: projektId };
  const e = bitApi.entities;
  const kataloge = async () => {
    if (DATENQUELLE !== "express") return null; // no office catalogues there: the shipped index series applies and says so
    const r = await fetch("/api/catalogs");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const [projekt, positionen, staende, vorgaenge, schichten, ausschreibungen, k] = await Promise.all([
    e.Project.get(projektId), e.LVPosition.filter(q), e.KostenStand.filter(q), e.ScheduleTask.filter(q), e.PreisSchicht.filter(q), e.Tender.filter(q), kataloge()]);
  return { projekt, positionen, staende, vorgaenge, schichten, ausschreibungen, kataloge: k };
}
