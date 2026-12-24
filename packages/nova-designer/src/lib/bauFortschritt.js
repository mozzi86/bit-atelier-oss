// Plan 2030 D2 — reported progress per element against the 4D schedule (bauteil4d.js).
//
// A report says what somebody SAW on site: elements started, finished or not started, on a day, with its evidence (tick, photo, diary
// entry). It never comes from the schedule, and an element without report is "ungemeldet", never "late" — only a report can show a delay.
// Point clouds stay outside the browser (survey service / harness); their result enters as a report like any other.
//
// Entity `BauteilMeldung` (new, schemaless): {project_id, guids: string[] (keys of elementeAusPlan), stand, datum "YYYY-MM-DD",
//   quelle "haken"|"foto"|"tagebuch", dokument_id?, tagebuch_id?, von?, created_date}. Append only: a correction is a newer report.
//
// In:  plain records. Out: meldeStichtag, vergleichsZeit, meldung, istStand, fortschritt, fortschrittGruppen, tagebuchVorschlaege, fortschrittTicket. Pure.
import { artenVon, geschossPasst } from "./bauteil4d.js";

/** States a report can carry. @type {readonly ["offen", "laeuft", "fertig"]} */
export const MELDE_STAENDE = Object.freeze(["offen", "laeuft", "fertig"]);

/**
 * Time up to which reports count for a chosen date: at the end of the schedule the plan no longer changes, so everything reported until
 * now counts — otherwise a building finished late could never catch up with its schedule on screen.
 * @param {number} ms chosen date @param {number} ende last end of the schedule @param {number} jetzt now, all in ms
 * @returns {number} ms
 */
export function meldeStichtag(ms, ende, jetzt) {
  return ms >= ende - 24 * 3600 * 1000 ? Math.max(ms, jetzt) : ms;
}

/**
 * Time at which planned and reported states are compared: a later hour of today counts as now (the slider moves in half days, reports in
 * days), so the plan is never ahead of what can be reported. The result is after `jetzt` only for a day still to come.
 * @param {number} ms chosen date @param {number} jetzt now, both in ms
 * @returns {number} ms
 */
export function vergleichsZeit(ms, jetzt) {
  return ms > jetzt && new Date(ms).toDateString() === new Date(jetzt).toDateString() ? jetzt : ms;
}

/** @typedef {{guid: string, art: string, level: number}} El */
/** @typedef {"ok"|"verzug"|"voraus"|"ungemeldet"|"ohne"|"kuenftig"} Urteil  ohne = no task in the schedule, nothing to compare with;
 *   kuenftig = planned for a day still to come, a report cannot be there yet */

/**
 * A new report.
 * @param {{projektId: string, guids: string[], stand: string, datum: string, heute: string, dokumentId?: string|null, tagebuchId?: string|null, von?: string}} e datum/heute "YYYY-MM-DD"
 * @returns {Record<string, any>}
 * @throws {Error} no element, unknown state, invalid or future day
 */
export function meldung({ projektId, guids, stand, datum, heute, dokumentId = null, tagebuchId = null, von = "" }) {
  if (!guids.length) throw new Error("Kein Bauteil gewählt");
  if (!MELDE_STAENDE.includes(/** @type {any} */ (stand))) throw new Error("Unbekannter Stand");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || datum > heute) throw new Error("Meldedatum fehlt oder liegt in der Zukunft");
  return { project_id: projektId, guids: [...new Set(guids)], stand, datum, quelle: tagebuchId ? "tagebuch" : dokumentId ? "foto" : "haken", dokument_id: dokumentId, tagebuch_id: tagebuchId, von };
}

/**
 * Latest report per element up to a day (same day: the one created last).
 * @param {any[]} meldungen @param {string} tag "YYYY-MM-DD"
 * @returns {Map<string, any>} element key → report
 */
export function istStand(meldungen, tag) {
  const zeit = (/** @type {any} */ m) => `${m.datum}|${m.created_date || ""}`;
  /** @type {Map<string, any>} */
  const ist = new Map();
  for (const m of [...(meldungen || [])].filter((x) => x?.datum && x.datum <= tag && Array.isArray(x.guids)).sort((a, b) => (zeit(a) < zeit(b) ? -1 : 1))) {
    for (const g of m.guids) ist.set(g, m);
  }
  return ist;
}

const RANG = /** @type {Record<string, number>} */ ({ offen: 0, laeuft: 1, fertig: 2 });

/**
 * Planned against reported state per element.
 * @param {Array<El & {zustand: string, vorgang: string|null}>} soll bauteilStand(...).elemente
 * @param {Map<string, any>} ist istStand(...)
 * @param {boolean} [zukunft] the planned state is that of a day after today: nothing is late or missing yet
 * @returns {Array<El & {soll: string, ist: string|null, vorgang: string|null, urteil: Urteil}>}
 */
export function fortschritt(soll, ist, zukunft = false) {
  return soll.map((e) => {
    const stand = ist.get(e.guid)?.stand ?? null;
    const d = stand === null || e.zustand === "ohne" ? null : RANG[stand] - RANG[e.zustand];
    /** @type {Urteil} */
    const heute = e.zustand === "ohne" ? "ohne" : d === null ? (e.zustand === "offen" ? "ok" : "ungemeldet") : d < 0 ? "verzug" : d > 0 ? "voraus" : "ok";
    /** @type {Urteil} */
    const urteil = zukunft && (heute === "verzug" || heute === "ungemeldet") ? "kuenftig" : heute;
    return { guid: e.guid, art: e.art, level: e.level, soll: e.zustand, ist: stand, vorgang: e.vorgang, urteil };
  });
}

/**
 * The same per kind and storey, the unit people report in.
 * @param {ReturnType<typeof fortschritt>} zeilen
 * @returns {Array<{schluessel: string, art: string, level: number, zeilen: ReturnType<typeof fortschritt>, sollFertig: number, istFertig: number, istLaeuft: number, verzug: number, voraus: number, ungemeldet: number}>}
 */
export function fortschrittGruppen(zeilen) {
  /** @type {Map<string, any>} */
  const g = new Map();
  for (const z of zeilen) {
    const schluessel = `${z.art}|${z.level}`;
    const e = g.get(schluessel) ?? { schluessel, art: z.art, level: z.level, zeilen: [], sollFertig: 0, istFertig: 0, istLaeuft: 0, verzug: 0, voraus: 0, ungemeldet: 0 };
    e.zeilen.push(z);
    if (z.soll === "fertig") e.sollFertig += 1;
    if (z.ist === "fertig") e.istFertig += 1;
    if (z.ist === "laeuft") e.istLaeuft += 1;
    if (z.urteil === "verzug" || z.urteil === "voraus" || z.urteil === "ungemeldet") e[z.urteil] += 1;
    g.set(schluessel, e);
  }
  return [...g.values()].sort((a, b) => a.level - b.level || (a.art < b.art ? -1 : 1));
}

/**
 * What the site diary suggests: works that name an element kind (and storey) say those elements were started — for confirmation only,
 * "finished" is never read out of a sentence. Elements that already have a report of that day or later stay out.
 * @param {any[]} eintraege BautagebuchEintrag rows @param {El[]} elemente @param {any[]} meldungen
 * @returns {Array<{tagebuchId: string, datum: string, text: string, guids: string[]}>} newest first
 */
export function tagebuchVorschlaege(eintraege, elemente, meldungen) {
  const waende = elemente.filter((e) => e.art === "wand").map((e) => e.level), decken = elemente.filter((e) => e.art === "decke").map((e) => e.level);
  const grenzen = { oben: waende.length ? Math.max(...waende) : 0, unten: decken.length ? Math.min(...decken) : 0 };
  const ist = istStand(meldungen, "9999-12-31");
  const out = [];
  for (const e of [...(eintraege || [])].filter((x) => x?.id && x.datum).sort((a, b) => (a.datum < b.datum ? 1 : -1))) {
    for (const text of (e.firmen || []).flatMap((/** @type {any} */ f) => String(f?.arbeiten || "").split(/[;,\n]/)).map((/** @type {string} */ s) => s.trim()).filter(Boolean)) {
      const arten = artenVon({ name: text });
      const guids = elemente.filter((el) => arten.includes(el.art) && geschossPasst({ name: text }, el, grenzen) && !(ist.get(el.guid)?.stand === "fertig" || ist.get(el.guid)?.datum >= e.datum)).map((el) => el.guid);
      if (guids.length) out.push({ tagebuchId: e.id, datum: e.datum, text, guids });
    }
  }
  return out;
}

/**
 * One finding (Issue) per group with a reported delay; the key keeps a second run from creating the same ticket again.
 * @param {ReturnType<typeof fortschrittGruppen>[number]} g @param {{projektId: string, name: string, tag: string, t: (s: string) => string}} opt name = "Wände EG"
 * @returns {Record<string, any>}
 */
export function fortschrittTicket(g, { projektId, name, tag, t }) {
  const spaet = g.zeilen.filter((z) => z.urteil === "verzug");
  const vorgaenge = [...new Set(spaet.map((z) => z.vorgang).filter(Boolean))];
  const guid = spaet.length === 1 ? spaet[0].guid : "";
  return {
    project_id: projektId, title: `${t("Verzug")}: ${name} (${spaet.length} ${t("von")} ${g.zeilen.length})`,
    description: [`${t("Stichtag")}: ${tag}`, vorgaenge.length ? `${t("Vorgang")}: ${vorgaenge.join(", ")}` : ""].filter(Boolean).join("\n"),
    status: "open", priority: "high", quelle: "manuell", location: null, element_guid: guid, element_id: guid,
    bauteil_guids: spaet.map((z) => z.guid), fortschritt_schluessel: g.schluessel,
  };
}
