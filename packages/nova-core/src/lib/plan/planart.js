// D-115-42 (plan 115-10): the plan type (Planart) of a sheet and the title-block content it drives. One register for every writer:
// the vector PDF and the plan set (designer vektorPlan.js), the DXF (dxfPlaene.js), the preview dialog (PlanVorschauDialog.jsx)
// and the stand-alone title block on an existing PDF (nova-pdf plankopf.js). The building-permit plan needs other fields than a
// design drawing (signatures of client and design author, the authority's stamp area), a working drawing names index and change,
// a survey drawing names the survey; the specialist plans (fire protection, structure, building services, landscape) take the same
// plan types with their discipline in the title (D-115-42: "ebenso für Brandschutz- und alle anderen Fachpläne").
//
// Office and person data never come from this file (NDA, PLAN-06): the values of the fields are typed by the user per plan and
// stored with the project (fachlayer `ansicht_layer.plan_arten`, additive on version 1); the code only knows labels.
//
// In:  the stored entry per plan {planart, fachrichtung, felder}. Out: PLANARTEN, FACHRICHTUNGEN, planartNormalisieren(),
//      planartKopf() (title, rows, signature boxes, stamp area, note), planartHoehe_mm(), planSchluessel(), planartAusLayer(),
//      planartInLayer(). Pure, no I/O.

/**
 * @typedef {{key: string, label: string}} PlanartFeld
 * @typedef {{key: string, label: string, titel: string, untertitel: string, lph: string, felder: ReadonlyArray<PlanartFeld>,
 *   unterschriften: ReadonlyArray<string>, stempel: string|null, vermerk: string|null}} Planart
 * @typedef {{planart: string, fachrichtung: string, felder: Record<string, string>}} PlanartEintrag
 * @typedef {{planart: string, fachrichtung: string, titel: string, untertitel: string, lph: string, kuerzel: string,
 *   zeilen: Array<{key: string, label: string, wert: string}>, unterschriften: string[], stempel: string|null, vermerk: string|null, freigabe?: Record<string,string>}} PlanartKopf
 */

/** @param {string} key @param {string} label @returns {PlanartFeld} */
const feld = (key, label) => Object.freeze({ key, label });

/**
 * The five plan types of D-115-42 in the order of the planning process. lph = service phase after HOAI §34 Anlage 10 (printed in
 * the title block, the user may override it per plan through the field "lph").
 * - eingabe: Bauvorlagen are signed by the client and the design author [ASSUMED: Art. 64 Abs. 4 BayBO "Bauherr und
 *   Entwurfsverfasser haben die Bauvorlagen zu unterschreiben" and the Bavarian BauVorlV; other states have the same rule in
 *   their LBO — check per state]; the design author needs a building-submission authorisation (Art. 61 BayBO), so the field for
 *   the chamber number is offered. The boxes are empty frames: the signatures are made on paper or by the user's own tool.
 * - genehmigung: the approved set carries the authority's reference and stamp area [ASSUMED: the stamp is placed by the authority,
 *   the plan only keeps a free area of 30 mm height for it].
 * - werkplanung / bestand / entwurf: notes are office practice [ASSUMED], no legal wording.
 * @type {Readonly<Record<string, Readonly<Planart>>>}
 */
export const PLANARTEN = Object.freeze({
  entwurf: Object.freeze({ key: "entwurf", label: "Entwurf", titel: "Entwurfsplanung", untertitel: "", lph: "3",
    felder: Object.freeze([feld("bauherr", "Bauherr"), feld("planverfasser", "Planverfasser"), feld("index", "Index")]),
    unterschriften: Object.freeze([]), stempel: null, vermerk: "Vorabzug – nicht zur Ausführung" }),
  eingabe: Object.freeze({ key: "eingabe", label: "Eingabe (Bauantrag)", titel: "Eingabeplanung", untertitel: "Bauvorlage nach BayBO / BauVorlV", lph: "4",
    felder: Object.freeze([feld("bauherr", "Bauherr"), feld("entwurfsverfasser", "Entwurfsverfasser"), feld("bauvorlageberechtigung", "Bauvorlageberechtigung / Kammer-Nr."), feld("grundstueck", "Gemarkung / Fl.-Nr.")]),
    unterschriften: Object.freeze(["Bauherr (Datum, Unterschrift)", "Entwurfsverfasser (Datum, Unterschrift)"]), stempel: null, vermerk: null }),
  genehmigung: Object.freeze({ key: "genehmigung", label: "Genehmigung", titel: "Genehmigungsplanung", untertitel: "genehmigte Fassung", lph: "4",
    felder: Object.freeze([feld("aktenzeichen", "Aktenzeichen Bauaufsicht"), feld("genehmigtAm", "Genehmigt am"), feld("bauherr", "Bauherr"), feld("entwurfsverfasser", "Entwurfsverfasser")]),
    unterschriften: Object.freeze([]), stempel: "Genehmigungsvermerk der Bauaufsichtsbehörde", vermerk: null }),
  werkplanung: Object.freeze({ key: "werkplanung", label: "Werkplanung", titel: "Werkplanung", untertitel: "Ausführungsplanung", lph: "5",
    felder: Object.freeze([feld("index", "Index"), feld("aenderung", "Änderung"), feld("gezeichnet", "Gezeichnet"), feld("geprueft", "Geprüft")]),
    unterschriften: Object.freeze([]), stempel: null, vermerk: "Alle Maße am Bau prüfen" }),
  bestand: Object.freeze({ key: "bestand", label: "Bestand", titel: "Bestandsplan", untertitel: "", lph: "",
    felder: Object.freeze([feld("aufmassVom", "Aufmaß vom"), feld("aufmassDurch", "Aufmaß durch"), feld("grundlage", "Grundlage")]),
    unterschriften: Object.freeze([]), stempel: null, vermerk: "Bestand nach Aufmaß/Unterlagen – ohne Gewähr" }),
});

/** Keys of the plan types in display order. */
export const PLANART_SCHLUESSEL = Object.freeze(Object.keys(PLANARTEN));

/**
 * Disciplines (Fachrichtung) of a sheet; kuerzel = trade code of the plan number scheme (plankopf.js plannummer, skill
 * bit-plan-erstellung reference/blatt-plankopf.md: AR, TW, BS, … [ASSUMED, D-SK-01]). A specialist plan adds the field "Fachplaner"
 * and, as a permit drawing, a signature box for it [ASSUMED: the author of the specialist proof signs it, e.g. Art. 62 BayBO].
 * @type {Readonly<Record<string, Readonly<{key: string, label: string, kuerzel: string}>>>}
 */
export const FACHRICHTUNGEN = Object.freeze({
  architektur: Object.freeze({ key: "architektur", label: "Architektur", kuerzel: "AR" }),
  tragwerk: Object.freeze({ key: "tragwerk", label: "Tragwerksplanung", kuerzel: "TW" }),
  brandschutz: Object.freeze({ key: "brandschutz", label: "Brandschutz", kuerzel: "BS" }),
  tga: Object.freeze({ key: "tga", label: "Technische Gebäudeausrüstung", kuerzel: "TGA" }),
  freianlagen: Object.freeze({ key: "freianlagen", label: "Freianlagen", kuerzel: "FA" }),
});

/** Default plan type of a sheet without a stored entry (a design drawing promises the least) [ASSUMED]. */
export const PLANART_VORGABE = "entwurf";
/** Longest stored field value, characters (the title block cuts longer values anyway; keeps the blob small). */
const FELD_MAX = 160;

/**
 * A stored entry made safe: unknown plan type / discipline → defaults, field values trimmed strings (only known keys of any plan
 * type plus "lph" and "fachplaner"; never other keys, so a broken blob cannot inject rows).
 * @param {any} e stored entry or anything
 * @returns {PlanartEintrag}
 */
export function planartNormalisieren(e) {
  const o = e && typeof e === "object" ? e : {};
  const planart = Object.prototype.hasOwnProperty.call(PLANARTEN, o.planart) ? String(o.planart) : PLANART_VORGABE;
  const fachrichtung = Object.prototype.hasOwnProperty.call(FACHRICHTUNGEN, o.fachrichtung) ? String(o.fachrichtung) : "architektur";
  const erlaubt = new Set(["lph", "fachplaner", ...PLANART_SCHLUESSEL.flatMap((k) => PLANARTEN[k].felder.map((f) => f.key))]);
  /** @type {Record<string, string>} */
  const felder = {};
  const roh = o.felder && typeof o.felder === "object" ? o.felder : {};
  for (const [k, v] of Object.entries(roh)) {
    if (!erlaubt.has(k) || v === null || v === undefined) continue;
    const s = String(v).trim().slice(0, FELD_MAX);
    if (s) felder[k] = s;
  }
  return { planart, fachrichtung, felder };
}

/**
 * Title-block content of a plan type: title (discipline · plan type for specialist plans), subtitle, service phase, rows with the
 * typed values (empty rows are kept — a title block shows its empty fields), signature boxes, stamp area and note.
 * @param {any} eintrag stored entry (normalised here)
 * @returns {PlanartKopf}
 */
export function planartKopf(eintrag) {
  const e = planartNormalisieren(eintrag);
  const art = PLANARTEN[e.planart];
  const fach = FACHRICHTUNGEN[e.fachrichtung];
  const fachplan = e.fachrichtung !== "architektur";
  const zeilen = art.felder.map((f) => ({ key: f.key, label: f.label, wert: e.felder[f.key] || "" }));
  if (fachplan) zeilen.push({ key: "fachplaner", label: "Fachplaner", wert: e.felder.fachplaner || "" });
  const unterschriften = [...art.unterschriften];
  if (fachplan && e.planart === "eingabe") unterschriften.push("Fachplaner (Datum, Unterschrift)");
  return {
    planart: e.planart, fachrichtung: e.fachrichtung,
    titel: fachplan ? `${fach.label} · ${art.titel}` : art.titel,
    untertitel: art.untertitel, lph: e.felder.lph ?? art.lph, kuerzel: fach.kuerzel,
    zeilen, unterschriften, stempel: art.stempel, vermerk: art.vermerk,
  };
}

/**
 * Height of the plan-type block above the title block, mm on paper: header 9 mm (title + subtitle/phase), note row 5 mm, rows in two
 * columns at 5 mm, signature boxes 16 mm, stamp area 30 mm [ASSUMED: a signature needs about 15 mm, a round stamp 30–35 mm].
 * @param {PlanartKopf|null|undefined} kopf
 * @returns {number} mm, 0 without a plan type
 */
export function planartHoehe_mm(kopf) {
  if (!kopf) return 0;
  return signaturZusatz(kopf) + 9 + (kopf.vermerk ? 5 : 0) + Math.ceil(kopf.zeilen.length / 2) * 5 + (kopf.unterschriften.length ? 16 : 0) + (kopf.stempel ? 30 : 0);
}

/**
 * Key of a plan in `ansicht_layer.plan_arten`: the plan type is stored PER PLAN (D-115-42), a plan being one sheet the studio
 * prints — floor plan of a level, section per axis, elevation per side, or the whole plan set.
 * @param {{art: "grundriss"|"schnitt"|"ansicht"|"plansatz", level?: number, achse?: string, richtung?: string}} p
 *   level = storey level index (grundriss), achse "x" (A-A) / "z" (B-B) (schnitt), richtung = side key (ansicht)
 * @returns {string} e.g. "grundriss:0", "schnitt:A-A", "ansicht:nord", "plansatz"
 */
export function planSchluessel({ art, level = 0, achse = "x", richtung = "" }) {
  if (art === "plansatz") return "plansatz";
  if (art === "schnitt") return `schnitt:${achse === "z" ? "B-B" : "A-A"}`;
  if (art === "ansicht") return `ansicht:${String(richtung || "")}`;
  return `grundriss:${Number.isFinite(Number(level)) ? Number(level) : 0}`;
}

/**
 * Stored entry of a plan, normalised; null when the plan has none yet (the dialog then starts from PLANART_VORGABE and outputs
 * without the dialog keep the sheet as before).
 * @param {any} layer the fachlayer ansicht_layer (any shape; an old blob without `plan_arten` → null)
 * @param {string} schluessel planSchluessel()
 * @returns {PlanartEintrag|null}
 */
export function planartAusLayer(layer, schluessel) {
  const tab = layer && typeof layer === "object" && layer.plan_arten && typeof layer.plan_arten === "object" ? layer.plan_arten : null;
  const e = tab && Object.prototype.hasOwnProperty.call(tab, schluessel) ? tab[schluessel] : null;
  return e ? planartNormalisieren(e) : null;
}

/**
 * New ansicht_layer with the entry of one plan set (additive field `plan_arten`; every other field kept as it is).
 * @param {any} layer current ansicht_layer
 * @param {string} schluessel planSchluessel()
 * @param {any} eintrag entry to store (normalised here)
 * @returns {Record<string, any>}
 */
export function planartInLayer(layer, schluessel, eintrag) {
  const alt = layer && typeof layer === "object" ? layer : {};
  const tab = alt.plan_arten && typeof alt.plan_arten === "object" ? alt.plan_arten : {};
  return { ...alt, plan_arten: { ...tab, [schluessel]: planartNormalisieren(eintrag) } };
}

/** @param {PlanartKopf} kopf */
export function signaturZusatz(kopf) {
  return kopf.planart === "eingabe" && (kopf.freigabe?.stempel || kopf.freigabe?.signatur) ? 24 : 0;
}
