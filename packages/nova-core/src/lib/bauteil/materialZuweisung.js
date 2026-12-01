// Material assignment of the building model (plan 115-06, W-1115-06): which catalogue material the roof covering, the facade, the
// plinth, the window frames and the dormers (front, cheeks, dormer roof) carry. ONE source for 3D, elevation, IFC, quantities and the
// exposé picture — the exposé layer values (`expose_layer.gaube_material`, `gaube_dach_material`) stay only as the fallback of old
// projects, and the dormer field `dach_material` ("ziegel" | "zink", 108-13d) keeps its meaning below a catalogue choice.
//
// Where the values live (no field renamed, everything additive):
//   - Fachlayer `material_layer` of the BimModel record (version 1, a draft field of the studio):
//       { dach, sockel, fenster_rahmen, gaube_front, gaube_wangen, gaube_dach }  — each a catalogue material key or absent
//   - the facade stays the existing studio value `huelle_erscheinung` (115-05a) — it already was the envelope surface;
//   - per dormer (gauben[]): optional `material_front`, `material_wangen`, `material_dach` (catalogue keys), before the layer defaults;
//   - per hull opening: the existing `rahmen` (catalogue key) wins over `material_layer.fenster_rahmen`.
// A value is the KEY of a material of the harness catalogue (`baustoffe.json`, e.g. "tondachziegel-anthrazit-matt-780") — the same
// key space as `huelle_erscheinung` and the opening fields `rahmen` / `glas` (bauteil/erscheinung.js). No second material list.
//
// This module holds no catalogue data (it sits in @core and may be imported by the entry chunk; the catalogue JSON stays in the
// designer chunks): functions that need a material record take it as an argument ({werkstoffklasse, farbe}), the lists come from
// erscheinung.js (materialWahl there).
//
// In:  material_layer blob, dormer record, opening record, a catalogue material record. Out: normalised layer, the key per role,
//      the exposé look key, the elevation fill/hatch, the IFC material category. Pure, no I/O.

/** Roles of the building model that carry one material. Order = order of the inspector rows. */
export const MATERIAL_ROLLEN = Object.freeze(["dach", "fassade", "sockel", "fenster_rahmen", "gaube_front", "gaube_wangen", "gaube_dach"]);

/** Roles stored in `material_layer` (the facade is `huelle_erscheinung`, see the file head). */
export const MATERIAL_LAYER_FELDER = Object.freeze(["dach", "sockel", "fenster_rahmen", "gaube_front", "gaube_wangen", "gaube_dach"]);

/** Empty layer (stable object for useFachlayer). */
export const MATERIAL_LEER = Object.freeze({});

/**
 * Material classes of the catalogue (`werkstoffklasse`) a role offers. [ASSUMED] grouping by what is built there on a usual house:
 * roof covering = tiles/concrete tiles/fibre cement/thatch, metal (standing seam, titanium zinc, copper), slate (natural stone);
 * facade = plaster, masonry (facing brick), timber cladding, concrete, natural stone, fibre-cement boards are "dachdeckung" in the
 * catalogue and therefore not offered on the facade; plinth = plaster, concrete, masonry, natural stone; window frame = metal, timber,
 * plastic (the frame classes of erscheinung.js); dormer front and cheeks = timber, metal, plaster, roof covering (slate-hung cheeks).
 * Way to a proven list: the office confirms or extends it (office library, W-1115-06 second part).
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
export const ROLLEN_KLASSEN = Object.freeze({
  dach: Object.freeze(["dachdeckung", "metall", "naturstein"]),
  fassade: Object.freeze(["putz", "mauerwerk", "holz", "holzwerkstoff", "stahlbeton", "beton", "naturstein"]),
  sockel: Object.freeze(["putz", "stahlbeton", "beton", "mauerwerk", "naturstein"]),
  fenster_rahmen: Object.freeze(["metall", "holz", "kunststoff"]),
  gaube_front: Object.freeze(["holz", "holzwerkstoff", "metall", "putz", "dachdeckung", "naturstein"]),
  gaube_wangen: Object.freeze(["holz", "holzwerkstoff", "metall", "putz", "dachdeckung", "naturstein"]),
  gaube_dach: Object.freeze(["dachdeckung", "metall", "naturstein", "abdichtung", "bitumen"]),
});

/** Keys of the materials the old exposé/dormer words stand for (fallback of projects before 115-06). */
const ALT_SCHLUESSEL = Object.freeze({ zink: "titanzink-760", blech: "titanzink-760", holz: "vollholz-350", putz: "kalkzementputz-370" });

/** A catalogue key: a–z, 0–9 and "-" (the harness rule for `schluessel`). @param {unknown} v @returns {v is string} */
const istSchluessel = (v) => typeof v === "string" && /^[a-z0-9][a-z0-9-]*$/.test(v);

/**
 * The material layer as stored, cleaned: only the known fields, only well-formed keys (unknown keys stay — a material the
 * catalogue does not know yet is resolved to "none" by the reader, never deleted from the record).
 * @param {unknown} roh the record's `material_layer` (any shape)
 * @returns {Record<string, string>} new object; {} for anything that is no object
 */
export function normalisiereMaterialLayer(roh) {
  /** @type {Record<string, string>} */
  const out = {};
  if (!roh || typeof roh !== "object" || Array.isArray(roh)) return out;
  for (const f of MATERIAL_LAYER_FELDER) {
    const v = /** @type {Record<string, unknown>} */ (roh)[f];
    if (istSchluessel(v)) out[f] = v;
  }
  return out;
}

/**
 * The material key of a role of the building model.
 * @param {unknown} layer the record's `material_layer`
 * @param {string} rolle one of MATERIAL_ROLLEN
 * @param {{huelle_erscheinung?: string|null}} [studio] studio values; `huelle_erscheinung` is the facade
 * @returns {string|null} catalogue key, null = nothing assigned (the view keeps its default)
 */
export function huellMaterial(layer, rolle, studio = {}) {
  if (rolle === "fassade") return istSchluessel(studio?.huelle_erscheinung) ? studio.huelle_erscheinung : null;
  return normalisiereMaterialLayer(layer)[rolle] || null;
}

/**
 * The material key of one part of a dormer: the dormer's own field (`material_front` | `material_wangen` | `material_dach`), then
 * the model default (`material_layer.gaube_*`). For the roof, the dormer's older word `dach_material` (108-13d) comes before the
 * model default: "ziegel" = the main roof covering, "zink" = titanium zinc. A cross gable's roof is the main roof covering unless
 * the dormer names its own (it continues the main roof, 108-13c). The exposé layer (`gaube_material`, `gaube_dach_material`) is NOT
 * read here: it is the exposé picture's own fallback for old projects (exposeSzene.js), applied when this answers null.
 * @param {any} g dormer record (gauben.js Gaube)
 * @param {"front"|"wangen"|"dach"} teil part of the dormer
 * @param {unknown} layer the record's `material_layer`
 * @returns {string|null} catalogue key, null = nothing assigned (the view keeps its default)
 */
export function gaubeMaterial(g, teil, layer) {
  const eigen = g?.[`material_${teil}`];
  if (istSchluessel(eigen)) return eigen;
  const L = normalisiereMaterialLayer(layer);
  if (teil === "dach") {
    if (g?.typ === "zwerch" || g?.dach_material === "ziegel") return L.dach || null; // like the main roof (null: the main roof's default)
    if (g?.dach_material === "zink") return ALT_SCHLUESSEL.zink;
    return L.gaube_dach || null;
  }
  return (teil === "front" ? L.gaube_front : L.gaube_wangen) || null;
}

/**
 * The older exposé words (`expose_layer.gaube_material` "holz" | "blech" | "putz", 16ce9d6d) as catalogue keys — for a reader that
 * wants a material where the model has none. @param {unknown} wort @returns {string|null}
 */
export function altMaterialSchluessel(wort) {
  return typeof wort === "string" && Object.prototype.hasOwnProperty.call(ALT_SCHLUESSEL, wort) ? ALT_SCHLUESSEL[/** @type {keyof typeof ALT_SCHLUESSEL} */ (wort)] : null;
}

/**
 * The frame material of a hull opening: its own `rahmen`, else the model default `material_layer.fenster_rahmen`.
 * @param {any} o opening record (envOpenings / rule opening); rule openings carry no `rahmen`
 * @param {unknown} layer the record's `material_layer`
 * @returns {string|null} catalogue key or null
 */
export function rahmenMaterial(o, layer) {
  if (istSchluessel(o?.rahmen)) return o.rahmen;
  return normalisiereMaterialLayer(layer).fenster_rahmen || null;
}

/**
 * The look key of the exposé picture (exposeBild.materialien: "ziegel" | "zink" | "rinne" | "holz" | "putz") for a catalogue material.
 * The picture keeps its own drawn looks (one tile texture, one zinc …); the model only decides WHICH look a part gets.
 * @param {{werkstoffklasse?: string, schluessel?: string}|null|undefined} stoff catalogue material record (erscheinung.baustoff)
 * @returns {"ziegel"|"zink"|"holz"|"putz"|null} null = no look for this class (the caller keeps its default)
 */
export function exposeStil(stoff) {
  const k = stoff?.werkstoffklasse;
  if (k === "dachdeckung" || k === "naturstein") return "ziegel";
  if (k === "metall" || k === "abdichtung" || k === "bitumen") return "zink";
  if (k === "holz" || k === "holzwerkstoff") return "holz";
  if (k === "putz" || k === "mauerwerk" || k === "beton" || k === "stahlbeton") return "putz";
  return null;
}

/**
 * Hatch direction of a material in ELEVATION (view, not section — DIN 1356-1 has no view hatch; the usual drawing convention):
 * roof tiles and slate show their courses (lines parallel to the eaves = horizontal in the view), metal standing seams and timber
 * cladding their vertical joints; plaster, masonry and concrete stay a plain tint. [ASSUMED] drawing convention of German permit
 * drawings, no norm table.
 * @param {{werkstoffklasse?: string}|null|undefined} stoff
 * @returns {"waagerecht"|"senkrecht"|null}
 */
export function ansichtSchraffur(stoff) {
  const k = stoff?.werkstoffklasse;
  if (k === "dachdeckung" || k === "naturstein") return "waagerecht";
  if (k === "metall" || k === "holz" || k === "holzwerkstoff") return "senkrecht";
  return null;
}

/**
 * Light tint of a material colour for an elevation fill: mixed with white so lines and openings stay readable on paper.
 * [ASSUMED] 55 % white: dark roof colours (anthracite #3b3e42) become a mid grey, plaster white stays white.
 * @param {string|null|undefined} farbe hex colour "#rrggbb"
 * @param {number} [weiss] share of white 0..1
 * @returns {string|null} "#rrggbb", null for no valid colour
 */
export function ansichtTon(farbe, weiss = 0.55) {
  if (typeof farbe !== "string" || !/^#[0-9a-f]{6}$/i.test(farbe)) return null;
  const n = parseInt(farbe.slice(1), 16);
  const mix = (/** @type {number} */ c) => Math.round(c + (255 - c) * weiss).toString(16).padStart(2, "0");
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

/**
 * Hatch lines of a CONVEX polygon in one direction (elevation: x along the view, z = −height), clipped to the polygon.
 * @param {Array<{x: number, z: number}>} pts convex polygon
 * @param {"waagerecht"|"senkrecht"} richtung horizontal (constant z) or vertical (constant x) lines
 * @param {number} abstand distance between the lines, same unit as the points (> 0)
 * @returns {Array<[{x: number, z: number}, {x: number, z: number}]>}
 */
export function parallelSchraffur(pts, richtung, abstand) {
  if (!Array.isArray(pts) || pts.length < 3 || !(abstand > 0)) return [];
  const achse = richtung === "senkrecht" ? "x" : "z";
  const werte = pts.map((p) => p[achse]);
  /** @type {Array<[{x: number, z: number}, {x: number, z: number}]>} */
  const out = [];
  const lo = Math.min(...werte), hi = Math.max(...werte);
  // at most 400 lines: a far-zoomed sheet must not freeze on a dense hatch
  if ((hi - lo) / abstand > 400) return out;
  for (let k = Math.ceil(lo / abstand) * abstand; k <= hi; k += abstand) {
    const treffer = [];
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const fa = a[achse] - k, fb = b[achse] - k;
      if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) {
        const t = fa / (fa - fb);
        treffer.push({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) });
      }
    }
    if (treffer.length >= 2) out.push([treffer[0], treffer[1]]);
  }
  return out;
}
