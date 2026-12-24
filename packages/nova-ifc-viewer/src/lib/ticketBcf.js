// ticketBcf.js — tickets and BCF (Plan 2030 D1): a finding by gaze from an XR session becomes a ticket, and open tickets become BCF topics
// for the other planners' programs.
//
// Issue contract: ticketLink.js. New optional field `kamera` {pos, ziel} (m, model axes, y up) = where the person stood and looked; it is only
// written where the model axes are known (BIM studio), an IFC file moved to the origin by the reader has none.
//
// In: plain records. Out: blickTicket(), ticketsAlsBcfTopics(). Pure.
import { mitBauteilGuid } from "./ticketLink.js";
import { newTopicGuid } from "./bcf.js";

/** Issue.status → BCF TopicStatus (befundSpur.js STATUS). */
const STATUS = /** @type {Record<string, string>} */ ({ open: "Open", in_progress: "InProgress", resolved: "Resolved", closed: "Closed" });
/** Model axes (y up) → IFC axes of the studio export (ifcExport.js): X = x, Y = plan z, Z = height. @param {readonly number[]} p */
const nachIfc = (p) => [p[0], p[2], p[1]];
const rund = (/** @type {readonly number[]} */ p) => p.map((v) => Math.round(v * 1000) / 1000);

/**
 * The ticket of a finding by gaze.
 * @param {{guid: string|null, text: string, punkt: readonly number[], auge: readonly number[], gehoert?: string}} b  text = element in words; punkt/auge = seen point and eye, m
 * @param {{projektId: string, titel: string, achsenBekannt: boolean, geo?: {e: number, n: number, h: number|null}|null, lageHinweis?: string}} opt  titel = translated word "Befund"; achsenBekannt = the
 *   scene has the axes of the model (false: file moved to the origin) — without them neither a model point nor a camera is stored, the GUID links the element;
 *   lageHinweis = restriction of the grid coordinates, translated
 * @returns {Record<string, any>} Issue record to create
 */
export function blickTicket(b, { projektId, titel, achsenBekannt, geo = null, lageHinweis = "" }) {
  const [x, y, z] = rund(b.punkt);
  const lage = geo ? `E ${geo.e.toFixed(2)} · N ${geo.n.toFixed(2)}${geo.h == null ? "" : ` · ${geo.h.toFixed(2)} m ü. NHN`}${lageHinweis ? ` (${lageHinweis})` : ""}` : "";
  return mitBauteilGuid({
    project_id: projektId, title: `${titel}: ${b.gehoert?.trim() || b.text}`.slice(0, 200), description: [b.text, lage].filter(Boolean).join("\n"),
    status: "open", priority: "medium", quelle: "manuell", location: achsenBekannt ? { x, y, z } : null, bcf_topic_guid: newTopicGuid(),
    ...(achsenBekannt ? { kamera: { pos: rund(b.auge), ziel: [x, y, z] } } : {}),
  }, b.guid || "");
}

/**
 * Tickets as topics for buildBcfZip. A ticket keeps its topic GUID, so a second export updates the topic in the other program; tickets
 * without one get a GUID the caller has to store (`neu`).
 * @param {any[]} tickets Issue records
 * @returns {{topics: any[], neu: Array<{id: string, bcf_topic_guid: string}>}}
 */
export function ticketsAlsBcfTopics(tickets) {
  /** @type {Array<{id: string, bcf_topic_guid: string}>} */
  const neu = [];
  const topics = tickets.map((i) => {
    let guid = i.bcf_topic_guid;
    if (!guid) { guid = newTopicGuid(); neu.push({ id: i.id, bcf_topic_guid: guid }); }
    const element = i.element_guid || i.element_id;
    return { guid, titel: i.title || "", beschreibung: i.description || "", topicStatus: STATUS[i.status] || "Open",
      ifcGuids: [...new Set([element, ...(Array.isArray(i.bauteil_guids) ? i.bauteil_guids : [])])].filter((g) => /^[0-9A-Za-z_$]{22}$/.test(String(g || ""))), kamera: i.kamera ? { pos: nachIfc(i.kamera.pos), ziel: nachIfc(i.kamera.ziel) } : null, creationDate: i.created_date || "" };
  });
  return { topics, neu };
}
