// planWunsch — the "plan wish": a link from outside (page "Pläne", 23.12.2026) that asks the BIM studio to show one sheet in its plan
// preview. The page cannot draw plans itself (they hang on the studio's live state), so it only says WHICH sheet in WHICH format; the
// studio sets storey / axis / side and opens the same preview as its own buttons. A link never writes a file by itself: the last click
// is always in the studio (the IFC export pins GUIDs into the model, a passed-on link must not trigger that).
//
// In:  URLSearchParams of /ComplexDesigner, or a PlanWunsch. Out: planWunschAusParam() (strict: anything invalid = null),
//      planWunschSuche() (query string), planWunschZiel() (what the studio has to set, or an error text). Pure, no React.

/**
 * @typedef {{art: "grundriss"|"schnitt"|"ansicht"|"ausschnitt"|"plansatz"|"paket"|"modell", format: "pdf"|"dxf"|"ifc"|"zip",
 *   level?: number, achse?: "x"|"z", richtung?: "sued"|"ost"|"nord"|"west", ausschnitt?: string, blatt?: "iso"|"expose"}} PlanWunsch
 *   level = storey level (integer, basements negative); achse "x" = section A-A, "z" = B-B; blatt = sheet that only exists in the plan set. By
 *   name, never by page number: the studio draws an open draft, whose storeys (and so pages) can differ from the stored model
 * @typedef {{view: "grundriss"|"schnitt"|"ansicht"|null, level: number|null, achse: "x"|"z"|null, richtung: "sued"|"ost"|"nord"|"west"|null,
 *   ausschnitt: any|null, vorschau: "pdf"|"dxf"|"plansatz"|"paket"|"ifc", blatt: "iso"|"expose"|null}} PlanWunschZiel
 */

/** Names of the query parameters a wish uses; the page removes exactly these once the wish is served. */
export const PLAN_PARAMETER = Object.freeze(["plan", "format", "geschoss", "achse", "richtung", "ausschnitt", "blatt"]);

/** Formats each kind of wish can ask for. */
const FORMATE = /** @type {Readonly<Record<string, ReadonlyArray<string>>>} */ (Object.freeze({
  grundriss: ["pdf", "dxf"], schnitt: ["pdf"], ansicht: ["pdf"], ausschnitt: ["pdf", "dxf"], plansatz: ["pdf"], paket: ["zip"], modell: ["ifc"],
}));
/** URL letter of the section ("a" = A-A) ↔ axis of the studio. */
const ACHSEN = /** @type {Readonly<Record<string, "x"|"z">>} */ (Object.freeze({ a: "x", b: "z" }));
const RICHTUNGEN = Object.freeze(["sued", "ost", "nord", "west"]);
/** Sheets of the plan set without an own view in the studio (keys of modellBlaetter.js and of the built set). */
const SATZ_BLAETTER = Object.freeze(["iso", "expose"]);

/** Integer from a URL value; null for anything else ("1.5", "", "1e3"). @param {string|null} s @returns {number|null} */
const ganzzahl = (s) => (s !== null && /^-?\d{1,4}$/.test(s) ? Number(s) : null);

/**
 * Reads a wish from the query string.
 * @param {URLSearchParams} params
 * @returns {PlanWunsch|null} null = no wish or an invalid one (never a guessed sheet)
 */
export function planWunschAusParam(params) {
  const art = params.get("plan");
  const format = params.get("format");
  if (!art || !format || !Object.prototype.hasOwnProperty.call(FORMATE, art) || !FORMATE[art].includes(format)) return null;
  const w = /** @type {PlanWunsch} */ ({ art, format });
  if (art === "grundriss") {
    const level = ganzzahl(params.get("geschoss"));
    if (level === null) return null;
    w.level = level;
  } else if (art === "schnitt") {
    const a = params.get("achse") ?? "";
    if (!Object.prototype.hasOwnProperty.call(ACHSEN, a)) return null;
    w.achse = ACHSEN[a];
  } else if (art === "ansicht") {
    const r = params.get("richtung") ?? "";
    if (!RICHTUNGEN.includes(r)) return null;
    w.richtung = /** @type {PlanWunsch["richtung"]} */ (r);
  } else if (art === "ausschnitt") {
    const id = params.get("ausschnitt");
    if (!id) return null;
    w.ausschnitt = id;
  } else if (art === "plansatz" && params.has("blatt")) {
    const blatt = params.get("blatt") ?? "";
    if (!SATZ_BLAETTER.includes(blatt)) return null;
    w.blatt = /** @type {PlanWunsch["blatt"]} */ (blatt);
  }
  return w;
}

/**
 * Query string (without "?") for /ComplexDesigner that carries the wish.
 * @param {PlanWunsch} wunsch
 * @returns {string} e.g. "tab=bim&plan=grundriss&geschoss=0&format=pdf"
 */
export function planWunschSuche(wunsch) {
  const p = new URLSearchParams({ tab: "bim", plan: wunsch.art });
  if (wunsch.art === "grundriss") p.set("geschoss", String(wunsch.level));
  if (wunsch.art === "schnitt") p.set("achse", wunsch.achse === "z" ? "b" : "a");
  if (wunsch.art === "ansicht") p.set("richtung", String(wunsch.richtung));
  if (wunsch.art === "ausschnitt") p.set("ausschnitt", String(wunsch.ausschnitt));
  if (wunsch.art === "plansatz" && wunsch.blatt) p.set("blatt", wunsch.blatt);
  p.set("format", wunsch.format);
  return p.toString();
}

/**
 * What the studio has to set for a wish, checked against the model it has loaded.
 * @param {PlanWunsch} wunsch
 * @param {{ebenen: number[], ausschnitte: any[]}} stand storey levels of the model, saved views
 * @returns {PlanWunschZiel | {fehler: string}} fehler = German i18n key; a storey that is gone is an error, never another storey
 */
export function planWunschZiel(wunsch, { ebenen, ausschnitte }) {
  /** @type {PlanWunschZiel} */
  const ziel = { view: null, level: null, achse: null, richtung: null, ausschnitt: null, vorschau: "pdf", blatt: null };
  switch (wunsch.art) {
    case "grundriss":
      if (!ebenen.includes(Number(wunsch.level))) return { fehler: "Dieses Geschoss gibt es im Modell nicht mehr." };
      return { ...ziel, view: "grundriss", level: Number(wunsch.level), vorschau: wunsch.format === "dxf" ? "dxf" : "pdf" };
    case "schnitt": return { ...ziel, view: "schnitt", achse: wunsch.achse ?? "x" };
    case "ansicht": return { ...ziel, view: "ansicht", richtung: wunsch.richtung ?? "sued" };
    case "ausschnitt": {
      const a = ausschnitte.find((v) => String(v?.id) === wunsch.ausschnitt);
      if (!a || a.type === "3d") return { fehler: "Diesen Ausschnitt gibt es nicht mehr." };
      if (wunsch.format === "dxf" && a.type !== "grundriss") return { fehler: "DXF gibt es nur für Ausschnitte eines Grundrisses." };
      return { ...ziel, ausschnitt: a, vorschau: wunsch.format === "dxf" ? "dxf" : "pdf" };
    }
    case "plansatz": return { ...ziel, vorschau: "plansatz", blatt: wunsch.blatt ?? null };
    case "paket": return { ...ziel, vorschau: "paket" };
    case "modell": return { ...ziel, vorschau: "ifc" };
    default: return { fehler: "Diesen Plan kennt das Studio nicht." };
  }
}
