// Plan 2030 B2 — handover to operation: the checked as-built IFC becomes a COBie 2.4 workbook (spaces, products, maintenance jobs,
// warranties) for the facility management.
//
// What the model does not carry (manufacturer, warranty, maintenance interval) a person enters per product type; it is stored as the
// BimModel field `betrieb_layer`:
//   { abnahme: 'YYYY-MM-DD'|null, gewaehrleistung_monate: number|null,
//     typen: { "<IfcClass>|<type name>": { hersteller, modell, gewaehrleistung_monate, wartung_monate, wartung } } }
// Values of the model win as prefill (Pset_ManufacturerTypeInformation, Pset_Warranty), entries of the person win over the model.
// Nothing is invented: missing values become "n/a" (COBie convention) and are listed as findings (hinweise), never as failure.
//
// In:  elements of ifcImport.js (guid, ifcType, name, typ, storey, psets, qty), layer, project, contact of the office.
// Out: types, findings, sheets as plain rows, workbook bytes. Pure (no React, no DOM).

import { createWorkbook, writeWorkbook } from "@core/lib/novaXlsx.js";

/** @typedef {{hersteller?: string, modell?: string, gewaehrleistung_monate?: number|null, wartung_monate?: number|null, wartung?: string}} TypAngaben months */
/** @typedef {{abnahme?: string|null, gewaehrleistung_monate?: number|null, typen?: Record<string, TypAngaben>}} BetriebLayer */
/** @typedef {{key: string, klasse: string, name: string, elemente: any[], angaben: Required<TypAngaben>}} BetriebTyp */

/** Classes without maintenance of their own: structure, spaces, pipes and ducts (COBie leaves them out as well). Lower case. */
const OHNE_BETRIEB = new Set(["ifcspace", "ifcwall", "ifcwallstandardcase", "ifcwallelementedcase", "ifcslab", "ifcslabstandardcase", "ifcslabelementedcase", "ifcbeam",
  "ifcbeamstandardcase", "ifccolumn", "ifccolumnstandardcase", "ifcfooting", "ifcpile", "ifcmember", "ifcmemberstandardcase", "ifcplate", "ifcplatestandardcase",
  "ifcopeningelement", "ifcopeningstandardcase", "ifcvirtualelement", "ifcgeographicelement", "ifcbuildingelementproxy", "ifcreinforcingbar", "ifcreinforcingmesh", "ifctendon",
  "ifcearthworkscut", "ifcearthworksfill", "ifcstairflight", "ifcrampflight", "ifcbuildingelementpart", "ifcmechanicalfastener", "ifcfastener", "ifcdiscreteaccessory",
  "ifcpipesegment", "ifcpipefitting", "ifcductsegment", "ifcductfitting", "ifccablesegment", "ifccablefitting", "ifccablecarriersegment", "ifccablecarrierfitting", "ifcflowsegment", "ifcflowfitting"]);

/**
 * Suggested inspection interval per class in months [ASSUMED: usual practice, not a norm value; manufacturer and operator duties
 * (e.g. fire doors, lifts, boilers) go first].
 */
export const WARTUNG_VORSCHLAG = Object.freeze(/** @type {Record<string, {monate: number, text: string}>} */ ({
  ifcdoor: { monate: 12, text: "Bänder, Schloss, Dichtungen und Schließmittel prüfen" },
  ifcwindow: { monate: 24, text: "Beschläge fetten, Dichtungen und Entwässerung prüfen" },
  ifcroof: { monate: 12, text: "Dachfläche, Anschlüsse und Rinnen prüfen und reinigen" },
  ifccurtainwall: { monate: 24, text: "Dichtungen und Befestigungen prüfen" },
  ifctransportelement: { monate: 12, text: "Wartung nach Herstellerangabe, wiederkehrende Prüfung veranlassen" },
  ifcboiler: { monate: 12, text: "Wartung nach Herstellerangabe" },
  ifcunitaryequipment: { monate: 12, text: "Wartung nach Herstellerangabe, Filter prüfen" },
  ifcfan: { monate: 12, text: "Lager, Riemen und Verschmutzung prüfen" },
  ifcfilter: { monate: 6, text: "Filter prüfen und wechseln" },
  ifcpump: { monate: 12, text: "Dichtheit und Laufgeräusch prüfen" },
  ifcdamper: { monate: 12, text: "Funktion prüfen" },
}));

const klein = (/** @type {any} */ v) => String(v || "").toLowerCase();
const text = (/** @type {any} */ v) => (v === null || v === undefined ? "" : String(typeof v === "object" ? v.value ?? "" : v)).trim();
/** Site of the project: free text of the project form, or {address, city} of other sources; "" when unknown. @param {any} ort @returns {string} */
const standort = (ort) => {
  if (!ort || typeof ort !== "object") return text(ort);
  const adresse = text(ort.address), stadt = text(ort.city);
  return adresse && stadt && !adresse.includes(stadt) ? `${adresse}, ${stadt}` : adresse || stadt || text(ort);
};
/** @param {unknown} v @returns {number|null} positive number or null */
const monate = (v) => (v !== null && v !== "" && Number(v) > 0 && Number.isFinite(Number(v)) ? Number(v) : null);
/** ISO day or null. @param {any} v */
const tag = (v) => (/^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : null);

/** Whole months between two ISO days, null unless positive. @param {string|null} von @param {string|null} bis */
function monateZwischen(von, bis) {
  if (!von || !bis) return null;
  const n = (Number(bis.slice(0, 4)) - Number(von.slice(0, 4))) * 12 + Number(bis.slice(5, 7)) - Number(von.slice(5, 7)) - (bis.slice(8) < von.slice(8) ? 1 : 0);
  return n > 0 ? n : null;
}

/** Type name of an element: the type of the model, else the name without trailing running or room numbers ("Tür 12", "Tisch 1.04-2"); sizes such as "90/120" stay. @param {any} el */
const typName = (el) => text(el.typ) || text(el.name).replace(/(?:[\s_:#-]+\d+(?:\.\d+)*)+$/, "") || String(el.ifcType || "?").replace(/^ifc/i, "");

/**
 * Product types that matter in operation, with the entries of the person, else of the model.
 * @param {any[]} elemente @param {BetriebLayer|null|undefined} layer
 * @returns {BetriebTyp[]} sorted by class and name
 */
export function betriebsTypen(elemente, layer) {
  /** @type {Map<string, {klasse: string, name: string, elemente: any[]}>} */
  const m = new Map();
  for (const el of elemente || []) {
    if (!el?.ifcType || OHNE_BETRIEB.has(klein(el.ifcType))) continue;
    const name = typName(el), key = `${el.ifcType}|${name}`;
    const da = m.get(key);
    if (da) da.elemente.push(el); else m.set(key, { klasse: el.ifcType, name, elemente: [el] });
  }
  return [...m].map(([key, t]) => {
    const e = layer?.typen?.[key] || {};
    const pset = (/** @type {string} */ p, /** @type {string} */ k) => { for (const el of t.elemente) { const v = text(el.psets?.[p]?.[k]); if (v) return v; } return ""; };
    const H = "Pset_ManufacturerTypeInformation";
    return { key, ...t, angaben: {
      hersteller: e.hersteller ?? pset(H, "Manufacturer"), modell: e.modell ?? (pset(H, "ModelReference") || pset(H, "ModelLabel")),
      gewaehrleistung_monate: monate(e.gewaehrleistung_monate) ?? monateZwischen(tag(pset("Pset_Warranty", "WarrantyStartDate")), tag(pset("Pset_Warranty", "WarrantyEndDate"))),
      wartung_monate: monate(e.wartung_monate), wartung: e.wartung ?? "" } };
  }).sort((a, b) => a.klasse.localeCompare(b.klasse) || a.name.localeCompare(b.name, "de", { numeric: true }));
}

/**
 * Suggested intervals for types without one; existing entries stay.
 * @param {BetriebTyp[]} typen @param {BetriebLayer} layer @returns {BetriebLayer}
 */
export function wartungVorschlagen(typen, layer) {
  const neu = { ...(layer.typen || {}) };
  for (const t of typen) {
    const v = WARTUNG_VORSCHLAG[klein(t.klasse)];
    if (v && t.angaben.wartung_monate === null) neu[t.key] = { ...neu[t.key], wartung_monate: v.monate, wartung: t.angaben.wartung || v.text };
  }
  return { ...layer, typen: neu };
}

/**
 * Findings before the handover.
 * @param {{typen: BetriebTyp[], elemente: any[], layer: BetriebLayer|null|undefined, lieferungen?: any[], email?: string}} e
 * @returns {Array<{text: string, n?: number}>} text = i18n key with {n}
 */
export function betriebHinweise({ typen, elemente, layer, lieferungen = [], email = "" }) {
  const h = [];
  const ohne = (/** @type {(t: BetriebTyp) => boolean} */ f) => typen.filter(f).length;
  const push = (/** @type {number} */ n, /** @type {string} */ t) => { if (n) h.push({ text: t, n }); };
  if (!lieferungen.some((l) => Number(l?.log) === 500 && ["geprueft", "freigegeben"].includes(l?.status))) h.push({ text: "Der Modelllieferplan enthält noch kein geprüftes As-Built-Modell (LoG 500)." });
  if (!layer?.abnahme) h.push({ text: "Ohne Abnahmedatum fehlt der Beginn der Gewährleistung." });
  push(ohne((t) => !t.angaben.hersteller), "{n} Typen ohne Hersteller.");
  push(ohne((t) => !(t.angaben.gewaehrleistung_monate ?? monate(layer?.gewaehrleistung_monate))), "{n} Typen ohne Gewährleistungsdauer.");
  push(ohne((t) => t.angaben.wartung_monate === null), "{n} Typen ohne Wartungsintervall.");
  push(typen.flatMap((t) => t.elemente).filter((e) => !e.storey).length, "{n} Bauteile ohne Geschoss.");
  if (!(elemente || []).some((e) => klein(e.ifcType) === "ifcspace")) h.push({ text: "Das Modell enthält keine Räume – das Blatt Space bleibt leer." });
  if (ohne((t) => !!t.angaben.hersteller && !t.angaben.hersteller.includes("@"))) h.push({ text: "COBie verweist auf Hersteller über deren E-Mail-Adresse; eingetragene Namen sind lesbar, werden von Prüfprogrammen aber gemeldet." });
  if (!email) h.push({ text: "Im Büroprofil fehlt die E-Mail-Adresse – COBie nutzt sie als Kennung des Erstellers." });
  return h;
}

/** First e-mail address in the free-text lines of the letterhead, "" when there is none. @param {{address?: string, contact?: string}|null|undefined} bk */
export const emailAus = (bk) => `${bk?.contact || ""} ${bk?.address || ""}`.match(/[^\s@|,;<>]+@[^\s@|,;<>]+\.[a-z]{2,}/i)?.[0] || "";

/** Column names of COBie 2.4 per sheet, in the order of the standard workbook. */
export const COBIE_SPALTEN = Object.freeze({
  Contact: ["Email", "CreatedBy", "CreatedOn", "Category", "Company", "Phone", "ExternalSystem", "ExternalObject", "ExternalIdentifier", "Department", "OrganizationCode", "GivenName", "FamilyName", "Street", "PostalBox", "Town", "StateRegion", "PostalCode", "Country"],
  Facility: ["Name", "CreatedBy", "CreatedOn", "Category", "ProjectName", "SiteName", "LinearUnits", "AreaUnits", "VolumeUnits", "CurrencyUnit", "AreaMeasurement", "ExternalSystem", "ExternalProjectObject", "ExternalProjectIdentifier", "ExternalSiteObject", "ExternalSiteIdentifier", "ExternalFacilityObject", "ExternalFacilityIdentifier", "Description", "ProjectDescription", "SiteDescription", "Phase"],
  Floor: ["Name", "CreatedBy", "CreatedOn", "Category", "ExtSystem", "ExtObject", "ExtIdentifier", "Description", "Elevation", "Height"],
  Space: ["Name", "CreatedBy", "CreatedOn", "Category", "FloorName", "Description", "ExtSystem", "ExtObject", "ExtIdentifier", "RoomTag", "UsableHeight", "GrossArea", "NetArea"],
  Type: ["Name", "CreatedBy", "CreatedOn", "Category", "Description", "AssetType", "Manufacturer", "ModelNumber", "WarrantyGuarantorParts", "WarrantyDurationParts", "WarrantyGuarantorLabor", "WarrantyDurationLabor", "WarrantyDurationUnit", "ExtSystem", "ExtObject", "ExtIdentifier", "ReplacementCost", "ExpectedLife", "DurationUnit", "WarrantyDescription", "NominalLength", "NominalWidth", "NominalHeight", "ModelReference", "Shape", "Size", "Color", "Finish", "Grade", "Material", "Constituents", "Features", "AccessibilityPerformance", "CodePerformance", "SustainabilityPerformance"],
  Component: ["Name", "CreatedBy", "CreatedOn", "TypeName", "Space", "Description", "ExtSystem", "ExtObject", "ExtIdentifier", "SerialNumber", "InstallationDate", "WarrantyStartDate", "TagNumber", "BarCode", "AssetIdentifier"],
  Job: ["Name", "CreatedBy", "CreatedOn", "Category", "Status", "TypeName", "Description", "Duration", "DurationUnit", "Start", "TaskStartUnit", "Frequency", "FrequencyUnit", "ExtSystem", "ExtObject", "ExtIdentifier", "Priors", "ResourceNames"],
});

/**
 * COBie sheets as records per row (missing cells are written as "n/a").
 * @param {{elemente: any[], geschosse?: string[], layer?: BetriebLayer|null, projekt?: any, kontakt?: {office?: string, address?: string, contact?: string}, jetzt?: Date}} e
 * @returns {Record<keyof typeof COBIE_SPALTEN, Array<Record<string, string|number>>>}
 */
export function cobieBlaetter({ elemente, geschosse = [], layer = null, projekt = {}, kontakt = {}, jetzt = new Date() }) {
  const typen = betriebsTypen(elemente, layer), email = emailAus(kontakt) || "n/a";
  const basis = { CreatedBy: email, CreatedOn: jetzt.toISOString().slice(0, 19) };
  // names are the keys of COBie: a second one with the same name gets a number
  const eindeutig = () => { const da = new Set(); return (/** @type {string} */ n) => { let x = n || "n/a", i = 2; while (da.has(x.toLowerCase())) x = `${n || "n/a"} (${i++})`; da.add(x.toLowerCase()); return x; }; };
  const ext = (/** @type {any} */ el) => ({ ExtSystem: "BIT-Atelier", ExtObject: String(el.ifcType || ""), ExtIdentifier: text(el.guid) });
  const raeume = (elemente || []).filter((e) => klein(e.ifcType) === "ifcspace");
  const stockwerke = [...new Set([...geschosse, ...raeume.map((r) => r.storey), ...typen.flatMap((t) => t.elemente.map((e) => e.storey))].map(text).filter(Boolean))];
  const nSpace = eindeutig(), nTyp = eindeutig(), nKomp = eindeutig(), nJob = eindeutig();
  /** @type {Array<Record<string, string|number>>} */ const Type = [];
  /** @type {Array<Record<string, string|number>>} */ const Component = [];
  /** @type {Array<Record<string, string|number>>} */ const Job = [];
  for (const t of typen) {
    const a = t.angaben, Name = nTyp(t.name), dauer = a.gewaehrleistung_monate ?? monate(layer?.gewaehrleistung_monate);
    Type.push({ ...basis, Name, Category: t.klasse, Description: t.name, AssetType: "Fixed", Manufacturer: a.hersteller, ModelNumber: a.modell, ModelReference: a.modell,
      ...(dauer ? { WarrantyDurationParts: dauer, WarrantyDurationLabor: dauer, WarrantyDurationUnit: "month" } : {}), ExtSystem: "BIT-Atelier", ExtObject: t.klasse, Material: text(t.elemente[0].material) });
    for (const el of t.elemente) Component.push({ ...basis, Name: nKomp(text(el.name) || Name), TypeName: Name, Description: [text(el.name) || Name, text(el.storey)].filter(Boolean).join(", "), ...ext(el), ...(layer?.abnahme ? { WarrantyStartDate: layer.abnahme } : {}) });
    if (a.wartung_monate) Job.push({ ...basis, Name: nJob(`Wartung ${Name}`), Category: "Preventive Maintenance", Status: "Not Yet Started", TypeName: Name, Description: a.wartung || `Wartung ${Name}`,
      ...(layer?.abnahme ? { Start: layer.abnahme, TaskStartUnit: "date" } : {}), Frequency: a.wartung_monate, FrequencyUnit: "month", ExtSystem: "BIT-Atelier" });
  }
  const flaeche = (/** @type {any} */ r) => { const v = Number(r.mengen?.area); return v > 0 ? Math.round(v * 100) / 100 : ""; };
  return {
    Contact: [{ ...basis, Email: email, Category: "Architect", Company: text(kontakt.office) }],
    Facility: [{ ...basis, Name: text(projekt?.name) || "n/a", ProjectName: text(projekt?.name), SiteName: standort(projekt?.location), LinearUnits: "meters", AreaUnits: "squaremeters", VolumeUnits: "cubicmeters", CurrencyUnit: "Euros", AreaMeasurement: "DIN 277", ExternalSystem: "BIT-Atelier", Phase: "As-Built" }],
    Floor: stockwerke.map((Name) => ({ ...basis, Name, Category: "Floor", ExtSystem: "BIT-Atelier", ExtObject: "IfcBuildingStorey" })),
    Space: raeume.map((r) => ({ ...basis, Name: nSpace(text(r.name)), Category: text(r.typ), FloorName: text(r.storey), Description: text(r.name), ...ext(r), NetArea: flaeche(r) })),
    Type, Component, Job,
  };
}

/**
 * COBie workbook. Texts come from a foreign file: a leading "=" would become a formula in the spreadsheet, so it is written as text.
 * @param {ReturnType<typeof cobieBlaetter>} blaetter
 * @returns {Uint8Array} xlsx bytes
 */
export function cobieXlsx(blaetter) {
  const wb = createWorkbook();
  const zelle = (/** @type {any} */ v) => (v === undefined || v === null || v === "" ? "n/a" : typeof v === "string" && /^[=+@-]/.test(v) ? ` ${v}` : v);
  for (const [name, spalten] of Object.entries(COBIE_SPALTEN)) {
    const ws = wb.addSheet(name);
    ws.zeile(1, [...spalten]);
    blaetter[/** @type {keyof typeof COBIE_SPALTEN} */ (name)].forEach((z, i) => ws.zeile(i + 2, spalten.map((s) => zelle(z[s]))));
  }
  return writeWorkbook(wb);
}
